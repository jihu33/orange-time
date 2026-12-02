package coordinator

import (
	"encoding/json"
	"fmt"
	"log"
	"sync"
	"time"

	"github.com/google/uuid"
	"github.com/gorilla/websocket"

	"orange-time/server/internal/storage"
	"orange-time/shared/model"
	"orange-time/shared/protocol"
)

type ClientConn struct {
	DeviceID string
	Conn     *websocket.Conn
	sendMu   sync.Mutex
}

func (c *ClientConn) Send(msg protocol.WSMessage) error {
	c.sendMu.Lock()
	defer c.sendMu.Unlock()
	_ = c.Conn.SetWriteDeadline(time.Now().Add(5 * time.Second))
	return c.Conn.WriteJSON(msg)
}

func (c *ClientConn) Ping() error {
	c.sendMu.Lock()
	defer c.sendMu.Unlock()
	_ = c.Conn.SetWriteDeadline(time.Now().Add(5 * time.Second))
	return c.Conn.WriteMessage(websocket.PingMessage, nil)
}

type Coordinator struct {
	mu            sync.Mutex
	store         *storage.Store
	clients       map[string]*ClientConn // deviceID -> conn
	lastHeartbeat time.Time
	nowFn         func() time.Time
}

func New(store *storage.Store) *Coordinator {
	return &Coordinator{
		store:   store,
		clients: make(map[string]*ClientConn),
		nowFn:   func() time.Time { return time.Now() },
	}
}

func (c *Coordinator) SetNowFunc(fn func() time.Time) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.nowFn = fn
}

func (c *Coordinator) now() time.Time {
	return c.nowFn().UTC()
}

func (c *Coordinator) AttachClient(deviceID string, conn *websocket.Conn) *ClientConn {
	c.mu.Lock()
	defer c.mu.Unlock()
	cc := &ClientConn{DeviceID: deviceID, Conn: conn}
	if deviceID != "" {
		c.clients[deviceID] = cc
	}
	return cc
}

func (c *Coordinator) DetachClient(cc *ClientConn) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if cc.DeviceID != "" {
		if existing, ok := c.clients[cc.DeviceID]; ok && existing == cc {
			delete(c.clients, cc.DeviceID)
		}
	}
}

func (c *Coordinator) RegisterDevice(cc *ClientConn, dev model.Device) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	if dev.ID == "" {
		return fmt.Errorf("device id required")
	}
	dev.LastSeenAt = c.now()
	if err := c.store.UpsertDevice(dev); err != nil {
		return err
	}
	if cc != nil {
		if cc.DeviceID != "" && cc.DeviceID != dev.ID {
			delete(c.clients, cc.DeviceID)
		}
		cc.DeviceID = dev.ID
		c.clients[dev.ID] = cc
	}
	return c.sendSnapshotLocked(cc)
}

// StartEvent creates a new Event and starts timing its first segment.
// If there is already an open event, it is closed/settled with CloseNextEvent first.
// If another device currently holds the active segment, it is preempted.
func (c *Coordinator) StartEvent(p protocol.StartEventPayload) error {
	c.mu.Lock()
	defer c.mu.Unlock()

	if p.DeviceID == "" {
		return fmt.Errorf("device_id is required")
	}
	if p.Phase != model.PhaseStudy && p.Phase != model.PhaseGame {
		return fmt.Errorf("invalid phase: %s", p.Phase)
	}

	now := c.now()
	cfg, err := c.store.GetSettings()
	if err != nil {
		return err
	}
	dayDate := model.LogicalDayDate(now, cfg.CutoffHour, cfg.CutoffMinute, c.store.Location())

	// Close any existing open event first
	var preemptedDeviceID string
	var preemptedEventID string
	if openEv, err := c.store.GetOpenEvent(); err != nil {
		return err
	} else if openEv != nil {
		preemptedDeviceID, err = c.closeEventLocked(openEv, now, model.CloseNextEvent, model.StopPreempted)
		if err != nil {
			return err
		}
		preemptedEventID = openEv.ID
	}

	// Ensure device exists
	dev, _ := c.store.GetDevice(p.DeviceID)
	devName := p.DeviceID
	if dev != nil {
		devName = dev.Name
	}

	ev := model.Event{
		ID:         uuid.NewString(),
		DayDate:    dayDate,
		GameTitle:  p.GameTitle,
		StudyTitle: p.StudyTitle,
		Status:     model.StatusRunning,
		CreatedAt:  now,
	}
	if err := c.store.CreateEvent(ev, cfg); err != nil {
		return err
	}

	seg := model.EventSegment{
		ID:       uuid.NewString(),
		EventID:  ev.ID,
		DeviceID: p.DeviceID,
		Phase:    p.Phase,
		StartAt:  now,
		Synced:   true,
	}
	if err := c.store.CreateSegment(seg); err != nil {
		return err
	}
	c.lastHeartbeat = now

	if preemptedDeviceID != "" && preemptedDeviceID != p.DeviceID {
		c.notifyPreemptedLocked(preemptedDeviceID, p.DeviceID, devName, preemptedEventID)
	}
	c.broadcastSnapshotLocked()
	return nil
}

// RelayEvent continues or switches phases (GAME <-> STUDY) on the SAME open Event,
// either on the same PC or by manually preempting from another PC.
func (c *Coordinator) RelayEvent(p protocol.RelayEventPayload) error {
	c.mu.Lock()
	defer c.mu.Unlock()

	if p.DeviceID == "" {
		return fmt.Errorf("device_id is required")
	}
	if p.Phase != model.PhaseStudy && p.Phase != model.PhaseGame {
		return fmt.Errorf("invalid phase: %s", p.Phase)
	}

	now := c.now()
	var ev *model.Event
	var err error
	if p.EventID != "" {
		ev, err = c.store.GetEvent(p.EventID)
	} else {
		ev, err = c.store.GetOpenEvent()
	}
	if err != nil {
		return err
	}
	if ev == nil || (ev.Status != model.StatusRunning && ev.Status != model.StatusPausedRelay) {
		return fmt.Errorf("no active or paused event to relay")
	}

	var preemptedDeviceID string
	if openSeg, err := c.store.GetOpenSegment(); err != nil {
		return err
	} else if openSeg != nil {
		stopReason := model.StopRelaySwitch
		if openSeg.DeviceID != p.DeviceID {
			stopReason = model.StopPreempted
			preemptedDeviceID = openSeg.DeviceID
		}
		dur := int64(now.Sub(openSeg.StartAt).Seconds())
		if dur < 0 {
			dur = 0
		}
		if err := c.store.CloseSegment(openSeg.ID, now, dur, stopReason); err != nil {
			return err
		}
	}

	// Update titles if supplied
	if p.GameTitle != "" {
		ev.GameTitle = p.GameTitle
	}
	if p.StudyTitle != "" {
		ev.StudyTitle = p.StudyTitle
	}

	gameSec, studySec, err := c.store.RecalculateEventTotals(ev.ID)
	if err != nil {
		return err
	}
	ev.TotalGameSec = gameSec
	ev.TotalStudySec = studySec
	ev.Status = model.StatusRunning
	if err := c.store.UpdateEvent(*ev); err != nil {
		return err
	}

	newSeg := model.EventSegment{
		ID:       uuid.NewString(),
		EventID:  ev.ID,
		DeviceID: p.DeviceID,
		Phase:    p.Phase,
		StartAt:  now,
		Synced:   true,
	}
	if err := c.store.CreateSegment(newSeg); err != nil {
		return err
	}
	c.lastHeartbeat = now

	if preemptedDeviceID != "" {
		dev, _ := c.store.GetDevice(p.DeviceID)
		devName := p.DeviceID
		if dev != nil {
			devName = dev.Name
		}
		c.notifyPreemptedLocked(preemptedDeviceID, p.DeviceID, devName, ev.ID)
	}
	c.broadcastSnapshotLocked()
	return nil
}

// PauseEvent pauses the active running segment and leaves the Event in PAUSED_RELAY state
// so the user can later resume or relay to the other phase/PC.
func (c *Coordinator) PauseEvent(p protocol.PauseEventPayload) error {
	c.mu.Lock()
	defer c.mu.Unlock()

	now := c.now()
	endAt := now
	if p.EffectiveEndAt != nil && !p.EffectiveEndAt.IsZero() && !p.EffectiveEndAt.After(now) {
		endAt = p.EffectiveEndAt.UTC()
	}

	openSeg, err := c.store.GetOpenSegment()
	if err != nil {
		return err
	}
	if openSeg == nil {
		return nil
	}
	if p.EventID != "" && openSeg.EventID != p.EventID {
		return fmt.Errorf("segment does not match event %s", p.EventID)
	}

	if endAt.Before(openSeg.StartAt) {
		endAt = openSeg.StartAt
	}
	reason := p.Reason
	if reason == "" {
		reason = model.StopManualPause
	}
	dur := int64(endAt.Sub(openSeg.StartAt).Seconds())
	if err := c.store.CloseSegment(openSeg.ID, endAt, dur, reason); err != nil {
		return err
	}

	ev, err := c.store.GetEvent(openSeg.EventID)
	if err != nil || ev == nil {
		return err
	}
	gameSec, studySec, err := c.store.RecalculateEventTotals(ev.ID)
	if err != nil {
		return err
	}
	ev.TotalGameSec = gameSec
	ev.TotalStudySec = studySec
	ev.Status = model.StatusPausedRelay
	if err := c.store.UpdateEvent(*ev); err != nil {
		return err
	}

	c.broadcastSnapshotLocked()
	return nil
}

// FinishEvent closes the active event and stamps it as SUCCESS or FAILED.
func (c *Coordinator) FinishEvent(p protocol.FinishEventPayload) error {
	c.mu.Lock()
	defer c.mu.Unlock()

	now := c.now()
	var ev *model.Event
	var err error
	if p.EventID != "" {
		ev, err = c.store.GetEvent(p.EventID)
	} else {
		ev, err = c.store.GetOpenEvent()
	}
	if err != nil {
		return err
	}
	if ev == nil || (ev.Status != model.StatusRunning && ev.Status != model.StatusPausedRelay) {
		return nil
	}

	if _, err := c.closeEventLocked(ev, now, model.CloseUserFinish, model.StopUserFinish); err != nil {
		return err
	}
	c.broadcastSnapshotLocked()
	return nil
}

// HardCutoff enforces the strict daily cutoff at cutoffTime:
// any running segment is truncated at cutoffTime, all open events belonging to previous logical days
// are forcefully settled (SUCCESS if study >= game, else FAILED), and clients reset to standby.
func (c *Coordinator) HardCutoff(cutoffTime time.Time) error {
	c.mu.Lock()
	defer c.mu.Unlock()

	ct := cutoffTime.UTC()
	cfg, err := c.store.GetSettings()
	if err != nil {
		return err
	}
	newDay := model.LogicalDayDate(ct, cfg.CutoffHour, cfg.CutoffMinute, c.store.Location())
	settledDay := model.LogicalDayDate(ct.Add(-time.Second), cfg.CutoffHour, cfg.CutoffMinute, c.store.Location())

	if _, err := c.store.EnsureLogicalDay(settledDay, cfg); err != nil {
		return err
	}
	if _, err := c.store.EnsureLogicalDay(newDay, cfg); err != nil {
		return err
	}

	openEvents, err := c.store.ListOpenEventsBefore(newDay)
	if err != nil {
		return err
	}

	var lastSettled *model.Event
	for i := range openEvents {
		ev := openEvents[i]
		if _, err := c.closeEventLocked(&ev, ct, model.CloseHardCutoff, model.StopHardCutoff); err != nil {
			return err
		}
		evCopy := ev
		lastSettled = &evCopy
	}

	if err := c.store.MarkDaySettled(settledDay); err != nil {
		return err
	}

	if msg, err := protocol.NewWSMessage(protocol.MsgDayCutoffReset, protocol.DayCutoffResetPayload{
		SettledDay:   settledDay,
		NewDay:       newDay,
		SettledEvent: lastSettled,
	}); err == nil {
		c.broadcastLocked(msg)
	}
	c.broadcastSnapshotLocked()
	return nil
}

func (c *Coordinator) RecordHeartbeat(p protocol.HeartbeatPayload) {
	c.mu.Lock()
	defer c.mu.Unlock()
	now := c.now()
	if dev, err := c.store.GetDevice(p.DeviceID); err == nil && dev != nil {
		dev.LastSeenAt = now
		_ = c.store.UpsertDevice(*dev)
	}
	if openSeg, err := c.store.GetOpenSegment(); err == nil && openSeg != nil && openSeg.DeviceID == p.DeviceID {
		c.lastHeartbeat = now
	}
}

// CheckHeartbeatTimeout auto-pauses a running segment if its owning PC stopped sending heartbeats (e.g. power loss/crash).
func (c *Coordinator) CheckHeartbeatTimeout(timeout time.Duration) {
	c.mu.Lock()
	defer c.mu.Unlock()

	openSeg, err := c.store.GetOpenSegment()
	if err != nil || openSeg == nil {
		return
	}
	now := c.now()
	if c.lastHeartbeat.IsZero() {
		c.lastHeartbeat = openSeg.StartAt
	}
	if now.Sub(c.lastHeartbeat) < timeout {
		return
	}

	endAt := c.lastHeartbeat
	if endAt.Before(openSeg.StartAt) {
		endAt = openSeg.StartAt
	}
	dur := int64(endAt.Sub(openSeg.StartAt).Seconds())
	if err := c.store.CloseSegment(openSeg.ID, endAt, dur, model.StopHeartbeatTimeout); err != nil {
		log.Printf("heartbeat timeout close segment err: %v", err)
		return
	}
	if ev, err := c.store.GetEvent(openSeg.EventID); err == nil && ev != nil {
		gameSec, studySec, _ := c.store.RecalculateEventTotals(ev.ID)
		ev.TotalGameSec = gameSec
		ev.TotalStudySec = studySec
		ev.Status = model.StatusPausedRelay
		_ = c.store.UpdateEvent(*ev)
	}
	c.broadcastSnapshotLocked()
}

func (c *Coordinator) Snapshot() (protocol.StateSnapshotPayload, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.buildSnapshotLocked()
}

func (c *Coordinator) BroadcastSnapshot() {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.broadcastSnapshotLocked()
}

func (c *Coordinator) closeEventLocked(ev *model.Event, closeAt time.Time, trigger model.CloseTrigger, segReason model.StopReason) (string, error) {
	var runningDeviceID string
	if openSeg, err := c.store.GetOpenSegment(); err != nil {
		return "", err
	} else if openSeg != nil && openSeg.EventID == ev.ID {
		runningDeviceID = openSeg.DeviceID
		endAt := closeAt
		if endAt.Before(openSeg.StartAt) {
			endAt = openSeg.StartAt
		}
		dur := int64(endAt.Sub(openSeg.StartAt).Seconds())
		if err := c.store.CloseSegment(openSeg.ID, endAt, dur, segReason); err != nil {
			return "", err
		}
	}

	gameSec, studySec, err := c.store.RecalculateEventTotals(ev.ID)
	if err != nil {
		return "", err
	}
	ev.TotalGameSec = gameSec
	ev.TotalStudySec = studySec
	ev.Status = model.EvaluateEventOutcome(gameSec, studySec)
	ev.CloseTrigger = trigger
	ev.ClosedAt = &closeAt

	if err := c.store.UpdateEvent(*ev); err != nil {
		return "", err
	}
	return runningDeviceID, nil
}

func (c *Coordinator) buildSnapshotLocked() (protocol.StateSnapshotPayload, error) {
	now := c.now()
	cfg, err := c.store.GetSettings()
	if err != nil {
		return protocol.StateSnapshotPayload{}, err
	}
	todayDate := model.LogicalDayDate(now, cfg.CutoffHour, cfg.CutoffMinute, c.store.Location())
	_, _ = c.store.EnsureLogicalDay(todayDate, cfg)

	openEv, _ := c.store.GetOpenEvent()
	openSeg, _ := c.store.GetOpenSegment()
	todayEvents, _ := c.store.ListEventsByDay(todayDate)
	devices, _ := c.store.ListDevices()
	recentGames, _ := c.store.ListRecentTitles(model.PhaseGame, 8)
	recentStudies, _ := c.store.ListRecentTitles(model.PhaseStudy, 8)

	var activeDeviceID string
	if openSeg != nil {
		activeDeviceID = openSeg.DeviceID
	}

	return protocol.StateSnapshotPayload{
		ServerTime:     now,
		TodayDate:      todayDate,
		Settings:       cfg,
		ActiveEvent:    openEv,
		ActiveSegment:  openSeg,
		ActiveDeviceID: activeDeviceID,
		TodayEvents:    todayEvents,
		Devices:        devices,
		RecentGames:    recentGames,
		RecentStudies:  recentStudies,
	}, nil
}

func (c *Coordinator) sendSnapshotLocked(cc *ClientConn) error {
	if cc == nil {
		return nil
	}
	snap, err := c.buildSnapshotLocked()
	if err != nil {
		return err
	}
	msg, err := protocol.NewWSMessage(protocol.MsgStateSnapshot, snap)
	if err != nil {
		return err
	}
	return cc.Send(msg)
}

func (c *Coordinator) broadcastSnapshotLocked() {
	snap, err := c.buildSnapshotLocked()
	if err != nil {
		return
	}
	msg, err := protocol.NewWSMessage(protocol.MsgStateSnapshot, snap)
	if err != nil {
		return
	}
	c.broadcastLocked(msg)
}

func (c *Coordinator) notifyPreemptedLocked(targetDeviceID, byDeviceID, byDeviceName, eventID string) {
	cc, ok := c.clients[targetDeviceID]
	if !ok {
		return
	}
	msg, err := protocol.NewWSMessage(protocol.MsgPreempted, protocol.PreemptedPayload{
		ByDeviceID:   byDeviceID,
		ByDeviceName: byDeviceName,
		EventID:      eventID,
	})
	if err == nil {
		_ = cc.Send(msg)
	}
}

func (c *Coordinator) broadcastLocked(msg protocol.WSMessage) {
	for id, cc := range c.clients {
		if err := cc.Send(msg); err != nil {
			log.Printf("ws send to %s failed: %v", id, err)
		}
	}
}

// HandleWSMessage dispatches an incoming WebSocket command from a client connection.
func (c *Coordinator) HandleWSMessage(cc *ClientConn, raw []byte) {
	var msg protocol.WSMessage
	if err := json.Unmarshal(raw, &msg); err != nil {
		c.sendError(cc, "bad_json", err.Error())
		return
	}

	var err error
	switch msg.Type {
	case protocol.MsgRegisterDevice:
		var p protocol.RegisterDevicePayload
		if err = json.Unmarshal(msg.Payload, &p); err == nil {
			err = c.RegisterDevice(cc, p.Device)
		}
	case protocol.MsgStartEvent:
		var p protocol.StartEventPayload
		if err = json.Unmarshal(msg.Payload, &p); err == nil {
			err = c.StartEvent(p)
		}
	case protocol.MsgRelayEvent:
		var p protocol.RelayEventPayload
		if err = json.Unmarshal(msg.Payload, &p); err == nil {
			err = c.RelayEvent(p)
		}
	case protocol.MsgPauseEvent:
		var p protocol.PauseEventPayload
		if err = json.Unmarshal(msg.Payload, &p); err == nil {
			err = c.PauseEvent(p)
		}
	case protocol.MsgFinishEvent:
		var p protocol.FinishEventPayload
		if err = json.Unmarshal(msg.Payload, &p); err == nil {
			err = c.FinishEvent(p)
		}
	case protocol.MsgHeartbeat:
		var p protocol.HeartbeatPayload
		if err = json.Unmarshal(msg.Payload, &p); err == nil {
			c.RecordHeartbeat(p)
		}
	default:
		c.sendError(cc, "unknown_type", fmt.Sprintf("unknown message type: %s", msg.Type))
		return
	}

	if err != nil {
		c.sendError(cc, "command_failed", err.Error())
	}
}

func (c *Coordinator) sendError(cc *ClientConn, code, message string) {
	if cc == nil {
		return
	}
	if msg, err := protocol.NewWSMessage(protocol.MsgError, protocol.ErrorPayload{Code: code, Message: message}); err == nil {
		_ = cc.Send(msg)
	}
}
