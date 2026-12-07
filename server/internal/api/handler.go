package api

import (
	"encoding/json"
	"io/fs"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/gorilla/websocket"

	"orange-time/server/internal/coordinator"
	"orange-time/server/internal/cutoff"
	"orange-time/server/internal/iosparse"
	"orange-time/server/internal/storage"
	"orange-time/shared/model"
	"orange-time/shared/protocol"
)

const (
	maxJSONBodyBytes = 1 << 20 // 1 MiB
	wsReadLimitBytes = 64 << 10
	wsPongWait       = 75 * time.Second
	wsPingPeriod     = 30 * time.Second
)

type Server struct {
	store     *storage.Store
	coord     *coordinator.Coordinator
	scheduler *cutoff.Scheduler
	apiToken  string
	webFS     fs.FS
	upgrader  websocket.Upgrader
}

func NewServer(store *storage.Store, coord *coordinator.Coordinator, sched *cutoff.Scheduler, apiToken string, webFS fs.FS) *Server {
	return &Server{
		store:     store,
		coord:     coord,
		scheduler: sched,
		apiToken:  apiToken,
		webFS:     webFS,
		upgrader: websocket.Upgrader{
			CheckOrigin: func(r *http.Request) bool { return true },
		},
	}
}

func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/v1/health", s.handleHealth)
	mux.HandleFunc("GET /api/v1/state", s.handleState)
	mux.HandleFunc("GET /api/v1/settings", s.handleGetSettings)
	mux.HandleFunc("PUT /api/v1/settings", s.handleSaveSettings)
	mux.HandleFunc("POST /api/v1/settings", s.handleSaveSettings)
	mux.HandleFunc("GET /api/v1/days", s.handleListDays)
	mux.HandleFunc("GET /api/v1/days/{date}", s.handleGetDay)
	mux.HandleFunc("POST /api/v1/usage/bg", s.handleBGUsage)
	mux.HandleFunc("POST /api/v1/sync/offline", s.handleOfflineSync)
	mux.HandleFunc("POST /api/v1/iphone/screentime", s.handleIPhoneScreenTime)
	mux.HandleFunc("GET /ws", s.handleWS)

	if s.webFS != nil {
		fileServer := http.FileServer(http.FS(s.webFS))
		mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
			if strings.HasPrefix(r.URL.Path, "/api/") || r.URL.Path == "/ws" {
				http.NotFound(w, r)
				return
			}
			cleanPath := strings.TrimPrefix(r.URL.Path, "/")
			if cleanPath == "" {
				cleanPath = "index.html"
			}
			if _, err := fs.Stat(s.webFS, cleanPath); err != nil {
				r2 := r.Clone(r.Context())
				r2.URL.Path = "/"
				fileServer.ServeHTTP(w, r2)
				return
			}
			fileServer.ServeHTTP(w, r)
		})
	}

	return s.corsMiddleware(s.authMiddleware(mux))
}

func (s *Server) corsMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (s *Server) authMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if s.apiToken == "" || !strings.HasPrefix(r.URL.Path, "/api/") || r.URL.Path == "/api/v1/health" {
			next.ServeHTTP(w, r)
			return
		}
		auth := r.Header.Get("Authorization")
		if auth != "Bearer "+s.apiToken && r.URL.Query().Get("token") != s.apiToken {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "unauthorized"})
			return
		}
		next.ServeHTTP(w, r)
	})
}

func decodeJSON(w http.ResponseWriter, r *http.Request, dst any) error {
	r.Body = http.MaxBytesReader(w, r.Body, maxJSONBodyBytes)
	return json.NewDecoder(r.Body).Decode(dst)
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(v); err != nil {
		slog.Warn("write json response failed", "err", err)
	}
}

func (s *Server) handleHealth(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{
		"status": "ok",
		"time":   time.Now().UTC().Format(time.RFC3339),
	})
}

func (s *Server) handleState(w http.ResponseWriter, r *http.Request) {
	snap, err := s.coord.Snapshot()
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, snap)
}

func (s *Server) handleGetSettings(w http.ResponseWriter, r *http.Request) {
	cfg, err := s.store.GetSettings()
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, cfg)
}

func (s *Server) handleSaveSettings(w http.ResponseWriter, r *http.Request) {
	var cfg model.AppSettings
	if err := decodeJSON(w, r, &cfg); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	if err := s.store.SaveSettings(cfg); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	if s.scheduler != nil {
		s.scheduler.Reload()
	}
	s.coord.BroadcastSnapshot()
	writeJSON(w, http.StatusOK, cfg)
}

func (s *Server) handleListDays(w http.ResponseWriter, r *http.Request) {
	limit := 30
	if q := r.URL.Query().Get("limit"); q != "" {
		if n, err := strconv.Atoi(q); err == nil && n > 0 && n <= 365 {
			limit = n
		}
	}
	cfg, err := s.store.GetSettings()
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	today := model.LogicalDayDate(time.Now(), cfg.CutoffHour, cfg.CutoffMinute, s.store.Location())
	if _, err := s.store.EnsureLogicalDay(today, cfg); err != nil {
		slog.Warn("ensure today logical day failed", "day", today, "err", err)
	}

	rows, err := s.store.ListCalendarDays(limit)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	out := make([]protocol.CalendarDaySummary, 0, len(rows))
	for _, row := range rows {
		out = append(out, protocol.CalendarDaySummary{
			DayDate:           row.DayDate,
			SuccessEventCount: row.SuccessEventCount,
			FailedEventCount:  row.FailedEventCount,
			TotalStudySec:     row.TotalStudySec,
			TotalGameSec:      row.TotalGameSec,
			TotalDeviceSec:    row.TotalDeviceSec,
		})
	}
	writeJSON(w, http.StatusOK, out)
}

func (s *Server) handleGetDay(w http.ResponseWriter, r *http.Request) {
	dayDate := r.PathValue("date")
	cfg, err := s.store.GetSettings()
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	if dayDate == "" || dayDate == "today" {
		dayDate = model.LogicalDayDate(time.Now(), cfg.CutoffHour, cfg.CutoffMinute, s.store.Location())
	}
	day, err := s.store.EnsureLogicalDay(dayDate, cfg)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	usages, err := s.store.ListDailyUsages(dayDate)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	events, err := s.store.ListEventsByDay(dayDate)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	evWithSegs := make([]protocol.EventWithSegments, 0, len(events))
	for _, ev := range events {
		segs, err := s.store.ListSegmentsByEvent(ev.ID)
		if err != nil {
			slog.Warn("list segments for event failed", "event_id", ev.ID, "err", err)
		}
		evWithSegs = append(evWithSegs, protocol.EventWithSegments{
			Event:    ev,
			Segments: segs,
		})
	}
	writeJSON(w, http.StatusOK, protocol.DailyReportResponse{
		Day:      day,
		Usages:   usages,
		Events:   evWithSegs,
		Settings: cfg,
	})
}

func (s *Server) handleBGUsage(w http.ResponseWriter, r *http.Request) {
	var req protocol.BGUsageReportRequest
	if err := decodeJSON(w, r, &req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	if req.DeviceID == "" {
		req.DeviceID = req.Device.ID
	}
	if req.DeviceID == "" || req.DayDate == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "device_id and day_date are required"})
		return
	}
	if req.Device.ID != "" {
		req.Device.LastSeenAt = time.Now().UTC()
		if err := s.store.UpsertDevice(req.Device); err != nil {
			slog.Warn("upsert device in bg usage failed", "device_id", req.Device.ID, "err", err)
		}
	}
	cfg, err := s.store.GetSettings()
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	err = s.store.UpsertDeviceDailyUsage(model.DeviceDailyUsage{
		DayDate:   req.DayDate,
		DeviceID:  req.DeviceID,
		ActiveSec: req.ActiveSec,
		Source:    model.SourceDesktopBGProbe,
		UpdatedAt: time.Now().UTC(),
	}, cfg)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

func (s *Server) handleOfflineSync(w http.ResponseWriter, r *http.Request) {
	var req protocol.OfflineSyncRequest
	if err := decodeJSON(w, r, &req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	if req.Device.ID == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "device.id is required"})
		return
	}
	req.Device.LastSeenAt = time.Now().UTC()
	if err := s.store.UpsertDevice(req.Device); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}

	cfg, err := s.store.GetSettings()
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	syncedEvents := 0
	discardedEvents := make(map[string]bool)
	for _, ev := range req.Events {
		if !model.ShouldRecordEvent(ev.TotalGameSec, ev.TotalStudySec) {
			discardedEvents[ev.ID] = true
			syncedEvents++
			continue
		}
		ev.CreatedOffline = true
		if ev.Status == "" || ev.Status == model.StatusRunning || ev.Status == model.StatusPausedRelay {
			ev.Status = model.EvaluateEventOutcome(ev.TotalGameSec, ev.TotalStudySec)
		}
		if ev.CloseTrigger == "" {
			ev.CloseTrigger = model.CloseOfflineStudyFinish
		}
		if err := s.store.CreateEvent(ev, cfg); err != nil {
			slog.Warn("offline sync event failed", "event_id", ev.ID, "err", err)
			continue
		}
		syncedEvents++
	}

	syncedSegs := 0
	for _, seg := range req.Segments {
		if discardedEvents[seg.EventID] {
			syncedSegs++
			continue
		}
		seg.Synced = true
		if err := s.store.CreateSegment(seg); err != nil {
			slog.Warn("offline sync segment failed", "segment_id", seg.ID, "err", err)
			continue
		}
		syncedSegs++
	}

	syncedUsages := 0
	for _, u := range req.DailyUsages {
		if u.DeviceID == "" {
			u.DeviceID = req.Device.ID
		}
		if u.Source == "" {
			u.Source = model.SourceDesktopBGProbe
		}
		if err := s.store.UpsertDeviceDailyUsage(u, cfg); err != nil {
			slog.Warn("offline sync usage failed", "day", u.DayDate, "err", err)
			continue
		}
		syncedUsages++
	}

	s.coord.BroadcastSnapshot()
	writeJSON(w, http.StatusOK, protocol.OfflineSyncResponse{
		SyncedEvents:   syncedEvents,
		SyncedSegments: syncedSegs,
		SyncedUsages:   syncedUsages,
	})
}

func (s *Server) handleIPhoneScreenTime(w http.ResponseWriter, r *http.Request) {
	var req protocol.IPhoneScreenTimeRequest
	if err := decodeJSON(w, r, &req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}

	parsed, err := iosparse.ParseScreenTimeText(req.Text, time.Now(), s.store.Location(), req.DayDateOverride)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}

	devName := req.DeviceName
	if devName == "" {
		devName = "iPhone"
	}
	iphoneDev := model.Device{
		ID:           "ios-iphone",
		Name:         devName,
		OSType:       model.OSIOS,
		DefaultPhase: model.PhaseStudy,
		LastSeenAt:   time.Now().UTC(),
	}
	if err := s.store.UpsertDevice(iphoneDev); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}

	cfg, err := s.store.GetSettings()
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	err = s.store.UpsertDeviceDailyUsage(model.DeviceDailyUsage{
		DayDate:    parsed.DayDate,
		DeviceID:   iphoneDev.ID,
		ActiveSec:  parsed.ActiveSec,
		Source:     model.SourceIOSShortcut,
		RawPayload: req.Text,
		UpdatedAt:  time.Now().UTC(),
	}, cfg)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}

	writeJSON(w, http.StatusOK, protocol.IPhoneScreenTimeResponse{
		DayDate:     parsed.DayDate,
		ActiveSec:   parsed.ActiveSec,
		ParsedLabel: parsed.ParsedLabel,
	})
}

func (s *Server) handleWS(w http.ResponseWriter, r *http.Request) {
	if s.apiToken != "" && r.URL.Query().Get("token") != s.apiToken && r.Header.Get("Authorization") != "Bearer "+s.apiToken {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
		return
	}
	conn, err := s.upgrader.Upgrade(w, r, nil)
	if err != nil {
		slog.Warn("ws upgrade failed", "err", err)
		return
	}
	conn.SetReadLimit(wsReadLimitBytes)
	_ = conn.SetReadDeadline(time.Now().Add(wsPongWait))
	conn.SetPongHandler(func(string) error {
		return conn.SetReadDeadline(time.Now().Add(wsPongWait))
	})

	deviceID := r.URL.Query().Get("device_id")
	cc := s.coord.AttachClient(deviceID, conn)
	done := make(chan struct{})
	defer func() {
		close(done)
		s.coord.DetachClient(cc)
		_ = conn.Close()
	}()

	// Periodic ping to detect dead TCP half-open connections
	go func() {
		ticker := time.NewTicker(wsPingPeriod)
		defer ticker.Stop()
		for {
			select {
			case <-done:
				return
			case <-ticker.C:
				if err := cc.Ping(); err != nil {
					_ = conn.Close()
					return
				}
			}
		}
	}()

	if snap, err := s.coord.Snapshot(); err == nil {
		if msg, err := protocol.NewWSMessage(protocol.MsgStateSnapshot, snap); err == nil {
			_ = cc.Send(msg)
		}
	}

	for {
		_, data, err := conn.ReadMessage()
		if err != nil {
			break
		}
		_ = conn.SetReadDeadline(time.Now().Add(wsPongWait))
		s.coord.HandleWSMessage(cc, data)
	}
}
