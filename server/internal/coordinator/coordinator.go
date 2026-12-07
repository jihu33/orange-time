package coordinator

import (
	"encoding/json"
	"fmt"
	"log/slog"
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
	clients       map[string]*ClientConn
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

// StartEvent atomically closes any previous open event and starts a new Event + Segment.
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
	var preemptedDeviceID, preemptedEventID, devName string

	err := c.store.WithTx(func(tx *storage.Store) error {
		cfg, err := tx.GetSettings()
		if err != nil {
			return err
		}
		dayDate := model.LogicalDayDate(now, cfg.CutoffHour, cfg.CutoffMinute, tx.Location())

		if openEv, err := tx.GetOpenEvent(); err != nil {
			return err
		} else if openEv != nil {
			preemptedDeviceID, _, err = closeEventTx(tx, openEv, now, model.CloseNextEvent, model.StopPreempted)
			if err != nil {
				return err
			}
			preemptedEventID = openEv.ID
		}

		devName = p.DeviceID
		if dev, err := tx.GetDevice(p.DeviceID); err == nil && dev != nil {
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
		if err := tx.CreateEvent(ev, cfg); err != nil {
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
		return tx.CreateSegment(seg)
	})
	if err != nil {
		return err
	}

	c.lastHeartbeat = now
	if preemptedDeviceID != "" && preemptedDeviceID != p.DeviceID {
		c.notifyPreemptedLocked(preemptedDeviceID, p.DeviceID, devName, preemptedEventID)
	}
	c.broadcastSnapshotLocked()
	return nil
}

// RelayEvent atomically switches phases or preempts from another PC on the SAME open Event.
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
	var preemptedDeviceID, relayedEventID, devName string

	err := c.store.WithTx(func(tx *storage.Store) error {
		var ev *model.Event
		var err error
		if p.EventID != "" {
			ev, err = tx.GetEvent(p.EventID)
		} else {
			ev, err = tx.GetOpenEvent()
		}
		if err != nil {
			return err
		}
		if ev == nil || (ev.Status != model.StatusRunning && ev.Status != model.StatusPausedRelay) {
			return fmt.Errorf("no active or paused event to relay")
		}
		relayedEventID = ev.ID

		if openSeg, err := tx.GetOpenSegment(); err != nil {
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
			if err := tx.CloseSegment(openSeg.ID, now, dur, stopReason); err != nil {
				return err
			}
		}

		if p.GameTitle != "" {
			ev.GameTitle = p.GameTitle
		}
		if p.StudyTitle != "" {
			ev.StudyTitle = p.StudyTitle
		}

		gameSec, studySec, err := tx.RecalculateEventTotals(ev.ID)
		if err != nil {
			return err
		}
		ev.TotalGameSec = gameSec
		ev.TotalStudySec = studySec
		ev.Status = model.StatusRunning
		if err := tx.UpdateEvent(*ev); err != nil {
			return err
		}

		devName = p.DeviceID
		if dev, err := tx.GetDevice(p.DeviceID); err == nil && dev != nil {
			devName = dev.Name
		}

		return tx.CreateSegment(model.EventSegment{
			ID:       uuid.NewString(),
			EventID:  ev.ID,
			DeviceID: p.DeviceID,
			Phase:    p.Phase,
			StartAt:  now,
			Synced:   true,
		})
	})
	if err != nil {
		return err
	}

	c.lastHeartbeat = now
	if preemptedDeviceID != "" {
		c.notifyPreemptedLocked(preemptedDeviceID, p.DeviceID, devName, relayedEventID)
	}
	c.broadcastSnapshotLocked()
	return nil
}

// PauseEvent atomically closes the running segment and leaves the Event in PAUSED_RELAY state.
func (c *Coordinator) PauseEvent(p protocol.PauseEventPayload) error {
	c.mu.Lock()
	defer c.mu.Unlock()

	now := c.now()
	endAt := now
	if p.EffectiveEndAt != nil && !p.EffectiveEndAt.IsZero() && !p.EffectiveEndAt.After(now) {
		endAt = p.EffectiveEndAt.UTC()
	}

	changed := false
	err := c.store.WithTx(func(tx *storage.Store) error {
		openSeg, err := tx.GetOpenSegment()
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
		if err := tx.CloseSegment(openSeg.ID, endAt, dur, reason); err != nil {
			return err
		}

		ev, err := tx.GetEvent(openSeg.EventID)
		if err != nil || ev == nil {
			return err
		}
		gameSec, studySec, err := tx.RecalculateEventTotals(ev.ID)
		if err != nil {
			return err
		}
		ev.TotalGameSec = gameSec
		ev.TotalStudySec = studySec
		ev.Status = model.StatusPausedRelay
		if err := tx.UpdateEvent(*ev); err != nil {
			return err
		}
		changed = true
		return nil
	})
	if err != nil {
		return err
	}
	if changed {
		c.broadcastSnapshotLocked()
	}
	return nil
}

// FinishEvent atomically closes the active event and stamps SUCCESS or FAILED.
func (c *Coordinator) FinishEvent(p protocol.FinishEventPayload) error {
	c.mu.Lock()
	defer c.mu.Unlock()

	now := c.now()
	changed := false
	err := c.store.WithTx(func(tx *storage.Store) error {
		var ev *model.Event
		var err error
		if p.EventID != "" {
			ev, err = tx.GetEvent(p.EventID)
		} else {
			ev, err = tx.GetOpenEvent()
		}
		if err != nil {
			return err
		}
		if ev == nil || (ev.Status != model.StatusRunning && ev.Status != model.StatusPausedRelay) {
			return nil
		}
		if _, _, err := closeEventTx(tx, ev, now, model.CloseUserFinish, model.StopUserFinish); err != nil {
			return err
		}
		changed = true
		return nil
	})
	if err != nil {
		return err
	}
	if changed {
		c.broadcastSnapshotLocked()
	}
	return nil
}

// HardCutoff atomically enforces the strict daily cutoff at cutoffTime.
func (c *Coordinator) HardCutoff(cutoffTime time.Time) error {
	c.mu.Lock()
	defer c.mu.Unlock()

	ct := cutoffTime.UTC()
	var settledDay, newDay string
	var lastSettled *model.Event

	err := c.store.WithTx(func(tx *storage.Store) error {
		cfg, err := tx.GetSettings()
		if err != nil {
			return err
		}
		newDay = model.LogicalDayDate(ct, cfg.CutoffHour, cfg.CutoffMinute, tx.Location())
		settledDay = model.LogicalDayDate(ct.Add(-time.Second), cfg.CutoffHour, cfg.CutoffMinute, tx.Location())

		if _, err := tx.EnsureLogicalDay(settledDay, cfg); err != nil {
			return err
		}
		if _, err := tx.EnsureLogicalDay(newDay, cfg); err != nil {
			return err
		}

		openEvents, err := tx.ListOpenEventsBefore(newDay)
		if err != nil {
			return err
		}

		for i := range openEvents {
			ev := openEvents[i]
			_, discarded, err := closeEventTx(tx, &ev, ct, model.CloseHardCutoff, model.StopHardCutoff)
			if err != nil {
				return err
			}
			if !discarded {
				evCopy := ev
				lastSettled = &evCopy
			}
		}

		return tx.MarkDaySettled(settledDay)
	})
	if err != nil {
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
		if err := c.store.UpsertDevice(*dev); err != nil {
			slog.Warn("heartbeat device upsert failed", "device_id", p.DeviceID, "err", err)
		}
	}
	if openSeg, err := c.store.GetOpenSegment(); err == nil && openSeg != nil && openSeg.DeviceID == p.DeviceID {
		c.lastHeartbeat = now
	}
}

func (c *Coordinator) CheckHeartbeatTimeout(timeout time.Duration) {
	c.mu.Lock()
	defer c.mu.Unlock()

	now := c.now()
	paused := false
	err := c.store.WithTx(func(tx *storage.Store) error {
		openSeg, err := tx.GetOpenSegment()
		if err != nil || openSeg == nil {
			return err
		}
		if c.lastHeartbeat.IsZero() {
			c.lastHeartbeat = openSeg.StartAt
		}
		if now.Sub(c.lastHeartbeat) < timeout {
			return nil
		}

		endAt := c.lastHeartbeat
		if endAt.Before(openSeg.StartAt) {
			endAt = openSeg.StartAt
		}
		dur := int64(endAt.Sub(openSeg.StartAt).Seconds())
		if err := tx.CloseSegment(openSeg.ID, endAt, dur, model.StopHeartbeatTimeout); err != nil {
			return err
		}
		ev, err := tx.GetEvent(openSeg.EventID)
		if err != nil || ev == nil {
			return err
		}
		gameSec, studySec, err := tx.RecalculateEventTotals(ev.ID)
		if err != nil {
			return err
		}
		ev.TotalGameSec = gameSec
		ev.TotalStudySec = studySec
		ev.Status = model.StatusPausedRelay
		if err := tx.UpdateEvent(*ev); err != nil {
			return err
		}
		paused = true
		return nil
	})
	if err != nil {
		slog.Warn("heartbeat timeout check failed", "err", err)
		return
	}
	if paused {
		c.broadcastSnapshotLocked()
	}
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

func closeEventTx(tx *storage.Store, ev *model.Event, closeAt time.Time, trigger model.CloseTrigger, segReason model.StopReason) (string, bool, error) {
	var runningDeviceID string
	if openSeg, err := tx.GetOpenSegment(); err != nil {
		return "", false, err
	} else if openSeg != nil && openSeg.EventID == ev.ID {
		runningDeviceID = openSeg.DeviceID
		endAt := closeAt
		if endAt.Before(openSeg.StartAt) {
			endAt = openSeg.StartAt
		}
		dur := int64(endAt.Sub(openSeg.StartAt).Seconds())
		if err := tx.CloseSegment(openSeg.ID, endAt, dur, segReason); err != nil {
			return "", false, err
		}
	}

	gameSec, studySec, err := tx.RecalculateEventTotals(ev.ID)
	if err != nil {
		return "", false, err
	}
	if !model.ShouldRecordEvent(gameSec, studySec) {
		if err := tx.DeleteEvent(ev.ID, ev.DayDate); err != nil {
			return "", false, err
		}
		return runningDeviceID, true, nil
	}

	ev.TotalGameSec = gameSec
	ev.TotalStudySec = studySec
	ev.Status = model.EvaluateEventOutcome(gameSec, studySec)
	ev.CloseTrigger = trigger
	ev.ClosedAt = &closeAt

	if err := tx.UpdateEvent(*ev); err != nil {
		return "", false, err
	}
	return runningDeviceID, false, nil
}

func (c *Coordinator) buildSnapshotLocked() (protocol.StateSnapshotPayload, error) {
	now := c.now()
	cfg, err := c.store.GetSettings()
	if err != nil {
		return protocol.StateSnapshotPayload{}, err
	}
	todayDate := model.LogicalDayDate(now, cfg.CutoffHour, cfg.CutoffMinute, c.store.Location())
	if _, err := c.store.EnsureLogicalDay(todayDate, cfg); err != nil {
		return protocol.StateSnapshotPayload{}, err
	}

	openEv, err := c.store.GetOpenEvent()
	if err != nil {
		return protocol.StateSnapshotPayload{}, err
	}
	openSeg, err := c.store.GetOpenSegment()
	if err != nil {
		return protocol.StateSnapshotPayload{}, err
	}
	todayEvents, err := c.store.ListEventsByDay(todayDate)
	if err != nil {
		return protocol.StateSnapshotPayload{}, err
	}
	devices, err := c.store.ListDevices()
	if err != nil {
		return protocol.StateSnapshotPayload{}, err
	}
	recentGames, err := c.store.ListRecentTitles(model.PhaseGame, 8)
	if err != nil {
		return protocol.StateSnapshotPayload{}, err
	}
	recentStudies, err := c.store.ListRecentTitles(model.PhaseStudy, 8)
	if err != nil {
		return protocol.StateSnapshotPayload{}, err
	}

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
		slog.Warn("build state snapshot failed", "err", err)
		return
	}
	msg, err := protocol.NewWSMessage(protocol.MsgStateSnapshot, snap)
	if err != nil {
		slog.Warn("marshal state snapshot failed", "err", err)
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
		if err := cc.Send(msg); err != nil {
			slog.Warn("send preempted notice failed", "device_id", targetDeviceID, "err", err)
		}
	}
}

func (c *Coordinator) broadcastLocked(msg protocol.WSMessage) {
	for id, cc := range c.clients {
		if err := cc.Send(msg); err != nil {
			slog.Warn("ws broadcast failed", "device_id", id, "err", err)
		}
	}
}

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
