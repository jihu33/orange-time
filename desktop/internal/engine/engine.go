package engine

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
	"github.com/gorilla/websocket"

	"orange-time/desktop/internal/localserver"
	"orange-time/desktop/internal/localstore"
	"orange-time/desktop/internal/osprobe"
	"orange-time/shared/model"
	"orange-time/shared/protocol"
)

type ViewState struct {
	Connected          bool                    `json:"connected"`
	OfflineStudyOnly   bool                    `json:"offline_study_only"`
	ServerTimeOffsetMs int64                   `json:"server_time_offset_ms"`
	Config             localstore.ClientConfig `json:"config"`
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

type ServerStatusResult struct {
	OK        bool   `json:"ok"`
	Reachable bool   `json:"reachable"`
	AuthOK    bool   `json:"auth_ok"`
	LatencyMs int64  `json:"latency_ms"`
	Message   string `json:"message"`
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
	nowFn        func() time.Time

	serverSnap     *protocol.StateSnapshotPayload
	serverOffsetMs int64

	offlineEvent   *model.Event
	offlineSeg     *model.EventSegment
	offlineSegList []model.EventSegment
	offlineHistory []model.Event

	todayBGSec int64
	lastNotice string

	onChange func(ViewState)
	notifyCh chan ViewState
}

func New(store *localstore.LocalStore, probe osprobe.Probe) (*Engine, error) {
	cfg, err := store.LoadConfig()
	if err != nil {
		return nil, err
	}
	today := model.LogicalDayDate(time.Now(), cfg.CutoffHour, cfg.CutoffMinute, time.Local)
	bgSec, err := store.GetBGUsage(today)
	if err != nil {
		slog.Warn("load today background usage failed", "day", today, "err", err)
	}

	return &Engine{
		store:      store,
		probe:      probe,
		cfg:        cfg,
		httpClient: &http.Client{Timeout: 8 * time.Second},
		nowFn:      time.Now,
		todayBGSec: bgSec,
		notifyCh:   make(chan ViewState, 1),
	}, nil
}

func (e *Engine) SetNowFunc(fn func() time.Time) {
	e.mu.Lock()
	defer e.mu.Unlock()
	e.nowFn = fn
}

func (e *Engine) now() time.Time {
	return e.nowFn()
}

func (e *Engine) SetOnChange(fn func(ViewState)) {
	e.mu.Lock()
	defer e.mu.Unlock()
	e.onChange = fn
}

func (e *Engine) Start(ctx context.Context) {
	if exe, err := os.Executable(); err == nil {
		if err := e.probe.SetAutoStart("OrangeTime", exe, e.cfg.AutoStart); err != nil {
			slog.Warn("apply auto-start setting failed", "err", err)
		}
	}
	e.mu.Lock()
	serverURL := e.cfg.ServerURL
	e.mu.Unlock()
	go localserver.EnsureRunning(serverURL)
	go e.dispatchLoop(ctx)
	go e.bgTrackerLoop(ctx)
	go e.wsLoop(ctx)
	go e.watchdogLoop(ctx)
}

func (e *Engine) dispatchLoop(ctx context.Context) {
	for {
		select {
		case <-ctx.Done():
			return
		case vs := <-e.notifyCh:
			e.mu.Lock()
			cb := e.onChange
			e.mu.Unlock()
			if cb != nil {
				cb(vs)
			}
		}
	}
}

func (e *Engine) ViewState() ViewState {
	e.mu.Lock()
	defer e.mu.Unlock()
	return e.buildViewStateLocked()
}

func (e *Engine) buildViewStateLocked() ViewState {
	today := model.LogicalDayDate(e.now(), e.cfg.CutoffHour, e.cfg.CutoffMinute, time.Local)
	vs := ViewState{
		Connected:          e.connected,
		OfflineStudyOnly:   !e.connected,
		ServerTimeOffsetMs: 0,
		Config:             e.cfg,
		TodayDate:          today,
		TodayBGActiveSec:   e.todayBGSec,
		PendingSyncCount:   e.store.PendingSyncCount(),
		ClickThrough:       e.clickThrough,
		Notice:             e.lastNotice,
	}

	if e.connected && e.serverSnap != nil {
		vs.ServerTimeOffsetMs = e.serverOffsetMs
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

// notifyLocked enqueues the latest ViewState into a 1-slot coalescing channel so UI updates stay strictly in-order.
func (e *Engine) notifyLocked() {
	if e.onChange == nil {
		return
	}
	vs := e.buildViewStateLocked()
	select {
	case e.notifyCh <- vs:
	default:
		select {
		case <-e.notifyCh:
		default:
		}
		e.notifyCh <- vs
	}
}

func (e *Engine) SetClickThroughState(enabled bool) {
	e.mu.Lock()
	e.clickThrough = enabled
	e.notifyLocked()
	e.mu.Unlock()
}

func (e *Engine) ClearNotice() {
	e.mu.Lock()
	e.lastNotice = ""
	e.notifyLocked()
	e.mu.Unlock()
}

func (e *Engine) UpdateConfig(cfg localstore.ClientConfig) error {
	e.mu.Lock()
	defer e.mu.Unlock()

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
			if autoErr := e.probe.SetAutoStart("OrangeTime", exe, cfg.AutoStart); autoErr != nil {
				slog.Warn("update auto-start failed", "err", autoErr)
			}
		}
		if localserver.IsLocalServerURL(cfg.ServerURL) {
			if srvAutoErr := localserver.ConfigureServerAutoStart(cfg.AutoStart); srvAutoErr != nil {
				slog.Warn("update local server auto-start failed", "err", srvAutoErr)
			}
		}
	}
	if oldURL != cfg.ServerURL && e.wsConn != nil {
		_ = e.wsConn.Close()
	}
	e.notifyLocked()
	return err
}

// CompleteOnboarding writes local server defaults (00:00 cutoff, localhost/LAN bind),
// configures desktop + server auto-start, ensures the local server is running,
// and marks onboarding completed.
func (e *Engine) CompleteOnboarding(autoStart bool, allowLAN bool, port string) error {
	serverURL, apiToken, err := localserver.WriteLocalServerConfig(port, allowLAN)
	if err != nil {
		return err
	}

	e.mu.Lock()
	cfg := e.cfg
	cfg.ServerURL = serverURL
	cfg.APIToken = apiToken
	cfg.AutoStart = autoStart
	cfg.CutoffHour = 0
	cfg.CutoffMinute = 0
	cfg.OnboardingCompleted = true
	e.cfg = cfg
	saveErr := e.store.SaveConfig(cfg)
	if e.wsConn != nil {
		_ = e.wsConn.Close()
	}
	e.notifyLocked()
	e.mu.Unlock()

	if exe, exErr := os.Executable(); exErr == nil {
		if autoErr := e.probe.SetAutoStart("OrangeTime", exe, autoStart); autoErr != nil {
			slog.Warn("apply desktop auto-start failed", "err", autoErr)
		}
	}
	if srvAutoErr := localserver.ConfigureServerAutoStart(autoStart); srvAutoErr != nil {
		slog.Warn("apply local server auto-start failed", "err", srvAutoErr)
	}
	go localserver.EnsureRunning(serverURL)
	return saveErr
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

	if phase != model.PhaseStudy {
		return fmt.Errorf("外出离线模式仅支持记录学习事件")
	}
	now := e.now().UTC()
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

	if phase != model.PhaseStudy {
		return fmt.Errorf("外出离线模式仅支持学习")
	}
	if e.offlineEvent == nil {
		return fmt.Errorf("当前没有待继续的离线学习事件")
	}
	if e.offlineSeg != nil {
		return nil
	}
	now := e.now().UTC()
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
	endAt := e.now().UTC()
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
		var estimatedTotal int64
		if e.serverSnap != nil && e.serverSnap.ActiveEvent != nil {
			eventID = e.serverSnap.ActiveEvent.ID
			estimatedTotal = e.serverSnap.ActiveEvent.TotalGameSec + e.serverSnap.ActiveEvent.TotalStudySec
			if seg := e.serverSnap.ActiveSegment; seg != nil && seg.EndAt == nil {
				syncedNow := e.now().Add(time.Duration(e.serverOffsetMs) * time.Millisecond)
				if delta := int64(syncedNow.Sub(seg.StartAt).Seconds()); delta > 0 {
					estimatedTotal += delta
				}
			}
		}
		err := e.sendWSLocked(protocol.MsgFinishEvent, protocol.FinishEventPayload{
			DeviceID: e.cfg.DeviceID,
			EventID:  eventID,
		})
		if err == nil && eventID != "" && !model.ShouldRecordEvent(0, estimatedTotal) {
			e.lastNotice = "事件不足 15 分钟，未记录"
			e.notifyLocked()
		}
		return err
	}

	if e.offlineEvent == nil {
		return nil
	}
	e.finishOfflineEventLocked(e.now().UTC(), model.CloseOfflineStudyFinish, model.StopUserFinish)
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
	if !model.ShouldRecordEvent(0, e.offlineEvent.TotalStudySec) {
		e.lastNotice = "事件不足 15 分钟，未记录"
		e.offlineEvent = nil
		e.offlineSegList = nil
		return
	}
	e.offlineEvent.Status = model.EvaluateEventOutcome(0, e.offlineEvent.TotalStudySec)
	e.offlineEvent.CloseTrigger = trigger
	e.offlineEvent.ClosedAt = &endAt
	if err := e.store.SaveOfflineStudyEvent(*e.offlineEvent, e.offlineSegList); err != nil {
		slog.Error("save offline study event failed", "event_id", e.offlineEvent.ID, "err", err)
	}
	e.offlineHistory = append([]model.Event{*e.offlineEvent}, e.offlineHistory...)
	e.offlineEvent = nil
	e.offlineSegList = nil
}
