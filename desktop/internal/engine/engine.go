package engine

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"net/url"
	"os"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
	"github.com/gorilla/websocket"

	"orange-time/desktop/internal/localstore"
	"orange-time/desktop/internal/osprobe"
	"orange-time/shared/model"
	"orange-time/shared/protocol"
)

type ViewState struct {
	Connected        bool                    `json:"connected"`
	OfflineStudyOnly bool                    `json:"offline_study_only"`
	Config           localstore.ClientConfig `json:"config"`
	TodayDate        string                  `json:"today_date"`
	TodayBGActiveSec int64                   `json:"today_bg_active_sec"`
	PendingSyncCount int                     `json:"pending_sync_count"`
	ClickThrough     bool                    `json:"click_through"`
	ActiveEvent      *model.Event            `json:"active_event"`
	ActiveSegment    *model.EventSegment     `json:"active_segment"`
	ActiveDeviceID   string                  `json:"active_device_id"`
	IsOwnedByMe      bool                    `json:"is_owned_by_me"`
	TodayEvents      []model.Event           `json:"today_events"`
	Devices          []model.Device          `json:"devices"`
	RecentGames      []string                `json:"recent_games"`
	RecentStudies    []string                `json:"recent_studies"`
	Notice           string                  `json:"notice,omitempty"`
}

type Engine struct {
	mu           sync.Mutex
	store        *localstore.LocalStore
	probe        osprobe.Probe
	cfg          localstore.ClientConfig
	httpClient   *http.Client
	wsConn       *websocket.Conn
	wsSendMu     sync.Mutex
	connected    bool
	clickThrough bool

	// Online state from server
	serverSnap *protocol.StateSnapshotPayload

	// Offline study-only active state
	offlineEvent   *model.Event
	offlineSeg     *model.EventSegment
	offlineSegList []model.EventSegment
	offlineHistory []model.Event

	todayBGSec int64
	lastNotice string
	onChange   func(ViewState)
}

func New(store *localstore.LocalStore, probe osprobe.Probe) (*Engine, error) {
	cfg, err := store.LoadConfig()
	if err != nil {
		return nil, err
	}
	today := model.LogicalDayDate(time.Now(), cfg.CutoffHour, cfg.CutoffMinute, time.Local)
	bgSec, _ := store.GetBGUsage(today)

	return &Engine{
		store:      store,
		probe:      probe,
		cfg:        cfg,
		httpClient: &http.Client{Timeout: 8 * time.Second},
		todayBGSec: bgSec,
	}, nil
}

func (e *Engine) SetOnChange(fn func(ViewState)) {
	e.mu.Lock()
	defer e.mu.Unlock()
	e.onChange = fn
}

func (e *Engine) Start(ctx context.Context) {
	// Apply login auto-start setting on boot
	if exe, err := os.Executable(); err == nil {
		_ = e.probe.SetAutoStart("OrangeTime", exe, e.cfg.AutoStart)
	}
	go e.bgTrackerLoop(ctx)
	go e.wsLoop(ctx)
	go e.watchdogLoop(ctx)
}

func (e *Engine) ViewState() ViewState {
	e.mu.Lock()
	defer e.mu.Unlock()
	return e.buildViewStateLocked()
}

func (e *Engine) buildViewStateLocked() ViewState {
	today := model.LogicalDayDate(time.Now(), e.cfg.CutoffHour, e.cfg.CutoffMinute, time.Local)
	vs := ViewState{
		Connected:        e.connected,
		OfflineStudyOnly: !e.connected,
		Config:           e.cfg,
		TodayDate:        today,
		TodayBGActiveSec: e.todayBGSec,
		PendingSyncCount: e.store.PendingSyncCount(),
		ClickThrough:     e.clickThrough,
		Notice:           e.lastNotice,
	}

	if e.connected && e.serverSnap != nil {
		vs.TodayDate = e.serverSnap.TodayDate
		vs.ActiveEvent = e.serverSnap.ActiveEvent
		vs.ActiveSegment = e.serverSnap.ActiveSegment
		vs.ActiveDeviceID = e.serverSnap.ActiveDeviceID
		vs.IsOwnedByMe = e.serverSnap.ActiveSegment != nil && e.serverSnap.ActiveDeviceID == e.cfg.DeviceID
		vs.TodayEvents = e.serverSnap.TodayEvents
		vs.Devices = e.serverSnap.Devices
		vs.RecentGames = e.serverSnap.RecentGames
		vs.RecentStudies = e.serverSnap.RecentStudies
	} else {
		vs.ActiveEvent = e.offlineEvent
		vs.ActiveSegment = e.offlineSeg
		if e.offlineSeg != nil {
			vs.ActiveDeviceID = e.cfg.DeviceID
			vs.IsOwnedByMe = true
		}
		vs.TodayEvents = e.offlineHistory
	}
	return vs
}

func (e *Engine) notifyLocked() {
	if e.onChange != nil {
		vs := e.buildViewStateLocked()
		go e.onChange(vs)
	}
}

func (e *Engine) SetClickThroughState(enabled bool) {
	e.mu.Lock()
	e.clickThrough = enabled
	e.notifyLocked()
	e.mu.Unlock()
}

type ServerStatusResult struct {
	OK        bool   `json:"ok"`
	Reachable bool   `json:"reachable"`
	AuthOK    bool   `json:"auth_ok"`
	LatencyMs int64  `json:"latency_ms"`
	Message   string `json:"message"`
}

func (e *Engine) CheckServerStatus(serverURL, apiToken string) ServerStatusResult {
	base := strings.TrimRight(strings.TrimSpace(serverURL), "/")
	if base == "" {
		return ServerStatusResult{Message: "请先输入服务器地址"}
	}
	if !strings.HasPrefix(base, "http://") && !strings.HasPrefix(base, "https://") {
		base = "http://" + base
	}

	client := &http.Client{Timeout: 5 * time.Second}
	start := time.Now()
	healthResp, err := client.Get(base + "/api/v1/health")
	if err != nil {
		return ServerStatusResult{
			Message: fmt.Sprintf("无法连接服务器：%v", err),
		}
	}
	_ = healthResp.Body.Close()
	latency := time.Since(start).Milliseconds()
	if healthResp.StatusCode != http.StatusOK {
		return ServerStatusResult{
			Reachable: true,
			LatencyMs: latency,
			Message:   fmt.Sprintf("服务器返回异常状态码 (%d)", healthResp.StatusCode),
		}
	}

	req, err := http.NewRequest(http.MethodGet, base+"/api/v1/state", nil)
	if err != nil {
		return ServerStatusResult{Reachable: true, LatencyMs: latency, Message: err.Error()}
	}
	if strings.TrimSpace(apiToken) != "" {
		req.Header.Set("Authorization", "Bearer "+strings.TrimSpace(apiToken))
	}
	stateResp, err := client.Do(req)
	if err != nil {
		return ServerStatusResult{Reachable: true, LatencyMs: latency, Message: fmt.Sprintf("认证探测失败：%v", err)}
	}
	_ = stateResp.Body.Close()

	if stateResp.StatusCode == http.StatusUnauthorized {
		return ServerStatusResult{
			Reachable: true,
			AuthOK:    false,
			LatencyMs: latency,
			Message:   fmt.Sprintf("服务器在线 (%dms)，但 API Token 校验失败", latency),
		}
	}
	if stateResp.StatusCode != http.StatusOK {
		return ServerStatusResult{
			Reachable: true,
			LatencyMs: latency,
			Message:   fmt.Sprintf("接口返回异常 (%d)", stateResp.StatusCode),
		}
	}
	return ServerStatusResult{
		OK:        true,
		Reachable: true,
		AuthOK:    true,
		LatencyMs: latency,
		Message:   fmt.Sprintf("连接正常 · 认证通过 (%dms)", latency),
	}
}

func (e *Engine) ClearNotice() {
	e.mu.Lock()
	e.lastNotice = ""
	e.notifyLocked()
	e.mu.Unlock()
}

func (e *Engine) UpdateConfig(cfg localstore.ClientConfig) error {
	e.mu.Lock()
	if cfg.DeviceID == "" {
		cfg.DeviceID = e.cfg.DeviceID
	}
	if cfg.IdleTimeoutMinutes <= 0 {
		cfg.IdleTimeoutMinutes = 15
	}
	oldURL := e.cfg.ServerURL
	oldAuto := e.cfg.AutoStart
	e.cfg = cfg
	err := e.store.SaveConfig(cfg)
	if oldAuto != cfg.AutoStart {
		if exe, exErr := os.Executable(); exErr == nil {
			_ = e.probe.SetAutoStart("OrangeTime", exe, cfg.AutoStart)
		}
	}
	if oldURL != cfg.ServerURL && e.wsConn != nil {
		_ = e.wsConn.Close()
	}
	e.notifyLocked()
	e.mu.Unlock()
	return err
}

func (e *Engine) StartEvent(phase model.Phase, gameTitle, studyTitle string) error {
	e.mu.Lock()
	defer e.mu.Unlock()

	if e.connected {
		return e.sendWSLocked(protocol.MsgStartEvent, protocol.StartEventPayload{
			DeviceID:   e.cfg.DeviceID,
			Phase:      phase,
			GameTitle:  strings.TrimSpace(gameTitle),
			StudyTitle: strings.TrimSpace(studyTitle),
		})
	}

	// Offline laptop mode: study-only standalone events (always SUCCESS when finished)
	if phase != model.PhaseStudy {
		return fmt.Errorf("外出离线模式仅支持记录学习事件")
	}
	now := time.Now().UTC()
	if e.offlineEvent != nil {
		e.finishOfflineEventLocked(now, model.CloseOfflineStudyFinish, model.StopUserFinish)
	}
	today := model.LogicalDayDate(now, e.cfg.CutoffHour, e.cfg.CutoffMinute, time.Local)
	title := strings.TrimSpace(studyTitle)
	if title == "" {
		title = "外出学习"
	}
	ev := &model.Event{
		ID:             uuid.NewString(),
		DayDate:        today,
		StudyTitle:     title,
		Status:         model.StatusRunning,
		CreatedOffline: true,
		CreatedAt:      now,
	}
	seg := &model.EventSegment{
		ID:       uuid.NewString(),
		EventID:  ev.ID,
		DeviceID: e.cfg.DeviceID,
		Phase:    model.PhaseStudy,
		StartAt:  now,
		Synced:   false,
	}
	e.offlineEvent = ev
	e.offlineSeg = seg
	e.offlineSegList = nil
	e.lastNotice = ""
	e.notifyLocked()
	return nil
}

func (e *Engine) RelayEvent(eventID string, phase model.Phase, gameTitle, studyTitle string) error {
	e.mu.Lock()
	defer e.mu.Unlock()

	if e.connected {
		return e.sendWSLocked(protocol.MsgRelayEvent, protocol.RelayEventPayload{
			DeviceID:   e.cfg.DeviceID,
			EventID:    eventID,
			Phase:      phase,
			GameTitle:  strings.TrimSpace(gameTitle),
			StudyTitle: strings.TrimSpace(studyTitle),
		})
	}

	// Offline resume study
	if phase != model.PhaseStudy {
		return fmt.Errorf("外出离线模式仅支持学习")
	}
	if e.offlineEvent == nil {
		return fmt.Errorf("当前没有待继续的离线学习事件")
	}
	if e.offlineSeg != nil {
		return nil
	}
	now := time.Now().UTC()
	if strings.TrimSpace(studyTitle) != "" {
		e.offlineEvent.StudyTitle = strings.TrimSpace(studyTitle)
	}
	e.offlineEvent.Status = model.StatusRunning
	e.offlineSeg = &model.EventSegment{
		ID:       uuid.NewString(),
		EventID:  e.offlineEvent.ID,
		DeviceID: e.cfg.DeviceID,
		Phase:    model.PhaseStudy,
		StartAt:  now,
		Synced:   false,
	}
	e.notifyLocked()
	return nil
}

func (e *Engine) PauseEvent(reason model.StopReason, effectiveEndAt *time.Time) error {
	e.mu.Lock()
	defer e.mu.Unlock()

	if e.connected {
		var eventID string
		if e.serverSnap != nil && e.serverSnap.ActiveEvent != nil {
			eventID = e.serverSnap.ActiveEvent.ID
		}
		return e.sendWSLocked(protocol.MsgPauseEvent, protocol.PauseEventPayload{
			DeviceID:       e.cfg.DeviceID,
			EventID:        eventID,
			Reason:         reason,
			EffectiveEndAt: effectiveEndAt,
		})
	}

	if e.offlineEvent == nil || e.offlineSeg == nil {
		return nil
	}
	endAt := time.Now().UTC()
	if effectiveEndAt != nil && !effectiveEndAt.IsZero() && !effectiveEndAt.After(endAt) {
		endAt = effectiveEndAt.UTC()
	}
	if endAt.Before(e.offlineSeg.StartAt) {
		endAt = e.offlineSeg.StartAt
	}
	dur := int64(endAt.Sub(e.offlineSeg.StartAt).Seconds())
	e.offlineSeg.EndAt = &endAt
	e.offlineSeg.DurationSec = dur
	e.offlineSeg.StopReason = reason
	e.offlineSegList = append(e.offlineSegList, *e.offlineSeg)
	e.offlineEvent.TotalStudySec += dur
	e.offlineEvent.Status = model.StatusPausedRelay
	e.offlineSeg = nil
	e.notifyLocked()
	return nil
}

func (e *Engine) FinishEvent() error {
	e.mu.Lock()
	defer e.mu.Unlock()

	if e.connected {
		var eventID string
		if e.serverSnap != nil && e.serverSnap.ActiveEvent != nil {
			eventID = e.serverSnap.ActiveEvent.ID
		}
		return e.sendWSLocked(protocol.MsgFinishEvent, protocol.FinishEventPayload{
			DeviceID: e.cfg.DeviceID,
			EventID:  eventID,
		})
	}

	if e.offlineEvent == nil {
		return nil
	}
	e.finishOfflineEventLocked(time.Now().UTC(), model.CloseOfflineStudyFinish, model.StopUserFinish)
	e.notifyLocked()
	return nil
}

func (e *Engine) finishOfflineEventLocked(endAt time.Time, trigger model.CloseTrigger, reason model.StopReason) {
	if e.offlineEvent == nil {
		return
	}
	if e.offlineSeg != nil {
		if endAt.Before(e.offlineSeg.StartAt) {
			endAt = e.offlineSeg.StartAt
		}
		dur := int64(endAt.Sub(e.offlineSeg.StartAt).Seconds())
		e.offlineSeg.EndAt = &endAt
		e.offlineSeg.DurationSec = dur
		e.offlineSeg.StopReason = reason
		e.offlineSegList = append(e.offlineSegList, *e.offlineSeg)
		e.offlineEvent.TotalStudySec += dur
		e.offlineSeg = nil
	}
	// Standalone study event -> SUCCESS
	e.offlineEvent.Status = model.EvaluateEventOutcome(0, e.offlineEvent.TotalStudySec)
	e.offlineEvent.CloseTrigger = trigger
	e.offlineEvent.ClosedAt = &endAt
	_ = e.store.SaveOfflineStudyEvent(*e.offlineEvent, e.offlineSegList)
	e.offlineHistory = append([]model.Event{*e.offlineEvent}, e.offlineHistory...)
	e.offlineEvent = nil
	e.offlineSegList = nil
}

// Track A: Background passive active device time tracker (ticks every 10s, reports every 60s)
func (e *Engine) bgTrackerLoop(ctx context.Context) {
	tick := time.NewTicker(10 * time.Second)
	defer tick.Stop()
	reportCounter := 0

	for {
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
			locked := e.probe.IsSessionLocked()
			idle := e.probe.IdleDuration()
			media := e.probe.IsMediaActive()

			e.mu.Lock()
			today := model.LogicalDayDate(time.Now(), e.cfg.CutoffHour, e.cfg.CutoffMinute, time.Local)
			if !locked && (idle < 5*time.Minute || media) {
				if sec, err := e.store.AddBGUsage(today, 10); err == nil {
					e.todayBGSec = sec
				}
			} else {
				if sec, err := e.store.GetBGUsage(today); err == nil {
					e.todayBGSec = sec
				}
			}
			connected := e.connected
			secNow := e.todayBGSec
			cfg := e.cfg
			e.mu.Unlock()

			reportCounter++
			if reportCounter >= 6 { // every 60 seconds
				reportCounter = 0
				if connected {
					go e.reportBGUsage(cfg, today, secNow)
				}
			}
		}
	}
}

func (e *Engine) reportBGUsage(cfg localstore.ClientConfig, dayDate string, activeSec int64) {
	reqBody := protocol.BGUsageReportRequest{
		DeviceID:  cfg.DeviceID,
		Device:    cfg.ToModelDevice(),
		DayDate:   dayDate,
		ActiveSec: activeSec,
	}
	b, _ := json.Marshal(reqBody)
	endpoint := strings.TrimRight(cfg.ServerURL, "/") + "/api/v1/usage/bg"
	req, err := http.NewRequest(http.MethodPost, endpoint, bytes.NewReader(b))
	if err != nil {
		return
	}
	req.Header.Set("Content-Type", "application/json")
	if cfg.APIToken != "" {
		req.Header.Set("Authorization", "Bearer "+cfg.APIToken)
	}
	resp, err := e.httpClient.Do(req)
	if err == nil {
		_ = resp.Body.Close()
		if resp.StatusCode == http.StatusOK {
			_ = e.store.MarkOfflineSynced(nil, nil, []string{dayDate})
		}
	}
}

// Watchdog loop: sends heartbeats when online, enforces 15~20m idle auto-pause, and enforces offline daily cutoff.
func (e *Engine) watchdogLoop(ctx context.Context) {
	tick := time.NewTicker(5 * time.Second)
	defer tick.Stop()
	hbTicks := 0

	for {
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
			hbTicks++
			e.mu.Lock()
			idleLimit := time.Duration(e.cfg.IdleTimeoutMinutes) * time.Minute
			if idleLimit < time.Minute {
				idleLimit = 15 * time.Minute
			}

			// 1. Heartbeat every 15s when online
			if hbTicks >= 3 && e.connected {
				hbTicks = 0
				var segID string
				if e.serverSnap != nil && e.serverSnap.ActiveSegment != nil && e.serverSnap.ActiveDeviceID == e.cfg.DeviceID {
					segID = e.serverSnap.ActiveSegment.ID
				}
				_ = e.sendWSLocked(protocol.MsgHeartbeat, protocol.HeartbeatPayload{
					DeviceID:        e.cfg.DeviceID,
					ActiveSegmentID: segID,
					Timestamp:       time.Now().UTC(),
				})
			}

			// 2. Check if THIS device owns a running segment
			isRunningHere := false
			if e.connected && e.serverSnap != nil && e.serverSnap.ActiveSegment != nil && e.serverSnap.ActiveDeviceID == e.cfg.DeviceID {
				isRunningHere = true
			} else if !e.connected && e.offlineSeg != nil {
				isRunningHere = true
			}

			// 3. Enforce strict daily cutoff for offline study events
			if !e.connected && e.offlineEvent != nil {
				now := time.Now()
				curDay := model.LogicalDayDate(now, e.cfg.CutoffHour, e.cfg.CutoffMinute, time.Local)
				if curDay != e.offlineEvent.DayDate {
					_, cutoffEnd, err := model.LogicalDayBounds(e.offlineEvent.DayDate, e.cfg.CutoffHour, e.cfg.CutoffMinute, time.Local)
					if err == nil {
						e.finishOfflineEventLocked(cutoffEnd.UTC(), model.CloseHardCutoff, model.StopHardCutoff)
						e.lastNotice = "已到达作息分界点，昨日离线学习事件已自动完结归档"
						e.notifyLocked()
					}
				}
			}
			e.mu.Unlock()

			// 4. Idle auto-pause check (15~20 min no keyboard/mouse/gamepad AND no audio/video)
			if isRunningHere {
				idle := e.probe.IdleDuration()
				media := e.probe.IsMediaActive()
				if idle >= idleLimit && !media {
					effectiveEnd := time.Now().UTC().Add(-idle)
					log.Printf("[watchdog] idle %s >= %s with no media; auto-pausing (rollback to %s)", idle.Round(time.Second), idleLimit, effectiveEnd.Format(time.RFC3339))
					_ = e.PauseEvent(model.StopIdleTimeout, &effectiveEnd)
					e.mu.Lock()
					e.lastNotice = fmt.Sprintf("检测到连续 %d 分钟无操作且无音视频播放，已自动暂停并扣除挂机时长", int(idleLimit.Minutes()))
					e.notifyLocked()
					e.mu.Unlock()
				}
			}
		}
	}
}

func (e *Engine) wsLoop(ctx context.Context) {
	for {
		select {
		case <-ctx.Done():
			return
		default:
		}

		e.mu.Lock()
		cfg := e.cfg
		e.mu.Unlock()

		wsURL, err := buildWSURL(cfg.ServerURL, cfg.DeviceID, cfg.APIToken)
		if err != nil {
			time.Sleep(5 * time.Second)
			continue
		}

		dialer := websocket.Dialer{HandshakeTimeout: 5 * time.Second}
		conn, _, err := dialer.DialContext(ctx, wsURL, nil)
		if err != nil {
			e.mu.Lock()
			wasConnected := e.connected
			e.connected = false
			e.wsConn = nil
			if wasConnected {
				e.notifyLocked()
			}
			e.mu.Unlock()
			select {
			case <-ctx.Done():
				return
			case <-time.After(5 * time.Second):
				continue
			}
		}

		e.mu.Lock()
		e.wsConn = conn
		e.connected = true
		_ = e.sendWSLocked(protocol.MsgRegisterDevice, protocol.RegisterDevicePayload{
			Device: cfg.ToModelDevice(),
		})
		e.notifyLocked()
		e.mu.Unlock()

		// Auto-sync any queued offline study events and background usages on reconnect!
		go e.SyncOfflineNow()

		// Read loop
		for {
			_, data, err := conn.ReadMessage()
			if err != nil {
				break
			}
			e.handleServerMessage(data)
		}

		_ = conn.Close()
		e.mu.Lock()
		e.connected = false
		e.wsConn = nil
		e.notifyLocked()
		e.mu.Unlock()

		select {
		case <-ctx.Done():
			return
		case <-time.After(3 * time.Second):
		}
	}
}

func (e *Engine) handleServerMessage(raw []byte) {
	var msg protocol.WSMessage
	if err := json.Unmarshal(raw, &msg); err != nil {
		return
	}
	e.mu.Lock()
	defer e.mu.Unlock()

	switch msg.Type {
	case protocol.MsgStateSnapshot:
		var snap protocol.StateSnapshotPayload
		if err := json.Unmarshal(msg.Payload, &snap); err == nil {
			e.serverSnap = &snap
			// Sync server settings (cutoff & idle timeout) to local config for offline alignment
			if snap.Settings.IdleTimeoutMinutes > 0 {
				e.cfg.CutoffHour = snap.Settings.CutoffHour
				e.cfg.CutoffMinute = snap.Settings.CutoffMinute
				e.cfg.IdleTimeoutMinutes = snap.Settings.IdleTimeoutMinutes
				_ = e.store.SaveConfig(e.cfg)
			}
			e.notifyLocked()
		}
	case protocol.MsgPreempted:
		var p protocol.PreemptedPayload
		if err := json.Unmarshal(msg.Payload, &p); err == nil {
			e.lastNotice = fmt.Sprintf("计时已被「%s」手动接管", p.ByDeviceName)
			e.notifyLocked()
		}
	case protocol.MsgDayCutoffReset:
		var p protocol.DayCutoffResetPayload
		if err := json.Unmarshal(msg.Payload, &p); err == nil {
			e.lastNotice = fmt.Sprintf("已到达作息分界点，%s 已严格结算，开启 %s", p.SettledDay, p.NewDay)
			e.notifyLocked()
		}
	case protocol.MsgError:
		var p protocol.ErrorPayload
		if err := json.Unmarshal(msg.Payload, &p); err == nil {
			e.lastNotice = "提示：" + p.Message
			e.notifyLocked()
		}
	}
}

func (e *Engine) SyncOfflineNow() (protocol.OfflineSyncResponse, error) {
	e.mu.Lock()
	cfg := e.cfg
	e.mu.Unlock()

	events, segs, usages, err := e.store.ListUnsyncedOfflineData(cfg.DeviceID)
	if err != nil {
		return protocol.OfflineSyncResponse{}, err
	}
	if len(events) == 0 && len(segs) == 0 && len(usages) == 0 {
		return protocol.OfflineSyncResponse{}, nil
	}

	payload := protocol.OfflineSyncRequest{
		Device:      cfg.ToModelDevice(),
		Events:      events,
		Segments:    segs,
		DailyUsages: usages,
	}
	b, _ := json.Marshal(payload)
	endpoint := strings.TrimRight(cfg.ServerURL, "/") + "/api/v1/sync/offline"
	req, err := http.NewRequest(http.MethodPost, endpoint, bytes.NewReader(b))
	if err != nil {
		return protocol.OfflineSyncResponse{}, err
	}
	req.Header.Set("Content-Type", "application/json")
	if cfg.APIToken != "" {
		req.Header.Set("Authorization", "Bearer "+cfg.APIToken)
	}
	resp, err := e.httpClient.Do(req)
	if err != nil {
		return protocol.OfflineSyncResponse{}, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return protocol.OfflineSyncResponse{}, fmt.Errorf("sync http status %d", resp.StatusCode)
	}
	var out protocol.OfflineSyncResponse
	_ = json.NewDecoder(resp.Body).Decode(&out)

	evIDs := make([]string, 0, len(events))
	for _, ev := range events {
		evIDs = append(evIDs, ev.ID)
	}
	segIDs := make([]string, 0, len(segs))
	for _, s := range segs {
		segIDs = append(segIDs, s.ID)
	}
	uDays := make([]string, 0, len(usages))
	for _, u := range usages {
		uDays = append(uDays, u.DayDate)
	}
	_ = e.store.MarkOfflineSynced(evIDs, segIDs, uDays)

	if out.SyncedEvents > 0 {
		e.mu.Lock()
		e.lastNotice = fmt.Sprintf("已自动同步 %d 条外出学习记录到家庭服务器", out.SyncedEvents)
		e.notifyLocked()
		e.mu.Unlock()
	}
	return out, nil
}

func (e *Engine) sendWSLocked(msgType string, payload any) error {
	if e.wsConn == nil {
		return fmt.Errorf("not connected to server")
	}
	msg, err := protocol.NewWSMessage(msgType, payload)
	if err != nil {
		return err
	}
	e.wsSendMu.Lock()
	defer e.wsSendMu.Unlock()
	_ = e.wsConn.SetWriteDeadline(time.Now().Add(5 * time.Second))
	return e.wsConn.WriteJSON(msg)
}

func buildWSURL(serverURL, deviceID, token string) (string, error) {
	u, err := url.Parse(strings.TrimSpace(serverURL))
	if err != nil {
		return "", err
	}
	switch u.Scheme {
	case "https":
		u.Scheme = "wss"
	case "http", "":
		u.Scheme = "ws"
	}
	u.Path = strings.TrimRight(u.Path, "/") + "/ws"
	q := u.Query()
	q.Set("device_id", deviceID)
	if token != "" {
		q.Set("token", token)
	}
	u.RawQuery = q.Encode()
	return u.String(), nil
}
