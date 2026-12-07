package coordinator

import (
	"testing"
	"time"

	"orange-time/server/internal/storage"
	"orange-time/shared/model"
	"orange-time/shared/protocol"
)

func setupTestCoordinator(t *testing.T, start time.Time) (*Coordinator, *storage.Store, *time.Time) {
	t.Helper()
	loc := time.FixedZone("CST", 8*3600)
	st, err := storage.Open(":memory:", loc)
	if err != nil {
		t.Fatalf("open sqlite: %v", err)
	}
	t.Cleanup(func() { _ = st.Close() })

	cur := start
	c := New(st)
	c.SetNowFunc(func() time.Time { return cur })

	_ = st.UpsertDevice(model.Device{ID: "pc-game", Name: "游戏机", OSType: model.OSWindows, DefaultPhase: model.PhaseGame})
	_ = st.UpsertDevice(model.Device{ID: "pc-study", Name: "学习机", OSType: model.OSWindows, DefaultPhase: model.PhaseStudy})
	return c, st, &cur
}

func TestCrossPCRelayGameThenStudySuccess(t *testing.T) {
	loc := time.FixedZone("CST", 8*3600)
	c, _, cur := setupTestCoordinator(t, time.Date(2026, 12, 2, 20, 0, 0, 0, loc))

	// 1. Start Game on pc-game
	if err := c.StartEvent(protocol.StartEventPayload{
		DeviceID:  "pc-game",
		Phase:     model.PhaseGame,
		GameTitle: "CS2",
	}); err != nil {
		t.Fatalf("StartEvent: %v", err)
	}

	// Play 45 minutes
	*cur = cur.Add(45 * time.Minute)

	// 2. Relay on pc-study (preempting pc-game automatically on manual click)
	snap, _ := c.Snapshot()
	if err := c.RelayEvent(protocol.RelayEventPayload{
		DeviceID:   "pc-study",
		EventID:    snap.ActiveEvent.ID,
		Phase:      model.PhaseStudy,
		StudyTitle: "Go 并发编程",
	}); err != nil {
		t.Fatalf("RelayEvent: %v", err)
	}

	// Study 46 minutes
	*cur = cur.Add(46 * time.Minute)

	// 3. Finish event
	if err := c.FinishEvent(protocol.FinishEventPayload{
		DeviceID: "pc-study",
		EventID:  snap.ActiveEvent.ID,
	}); err != nil {
		t.Fatalf("FinishEvent: %v", err)
	}

	snap, _ = c.Snapshot()
	if snap.ActiveEvent != nil {
		t.Fatalf("expected no active event after finish")
	}
	if len(snap.TodayEvents) != 1 {
		t.Fatalf("expected 1 today event, got %d", len(snap.TodayEvents))
	}
	ev := snap.TodayEvents[0]
	if ev.Status != model.StatusSuccess {
		t.Fatalf("expected SUCCESS, got %s (game=%d, study=%d)", ev.Status, ev.TotalGameSec, ev.TotalStudySec)
	}
	if ev.GameTitle != "CS2" || ev.StudyTitle != "Go 并发编程" {
		t.Fatalf("unexpected titles: game=%q study=%q", ev.GameTitle, ev.StudyTitle)
	}
}

func TestStrictHardCutoffFailsIncompleteGameEvent(t *testing.T) {
	loc := time.FixedZone("CST", 8*3600)
	c, st, cur := setupTestCoordinator(t, time.Date(2026, 12, 2, 22, 0, 0, 0, loc))

	// Play 60m from 22:00 to 23:00 (belongs to logical day 2026-12-02 with default 00:00 cutoff)
	_ = c.StartEvent(protocol.StartEventPayload{DeviceID: "pc-game", Phase: model.PhaseGame, GameTitle: "黑神话"})
	*cur = cur.Add(60 * time.Minute) // 23:00

	snap, _ := c.Snapshot()
	evID := snap.ActiveEvent.ID

	// Start studying at 23:05, so at 00:00 only 55m studied (< 60m!)
	_ = c.PauseEvent(protocol.PauseEventPayload{DeviceID: "pc-game", EventID: evID, Reason: model.StopManualPause})
	*cur = cur.Add(5 * time.Minute) // 23:05
	_ = c.RelayEvent(protocol.RelayEventPayload{DeviceID: "pc-study", EventID: evID, Phase: model.PhaseStudy, StudyTitle: "高数"})

	// Hard cutoff fires strictly at 00:00:00
	cutoffTime := time.Date(2026, 12, 3, 0, 0, 0, 0, loc)
	*cur = cutoffTime
	if err := c.HardCutoff(cutoffTime); err != nil {
		t.Fatalf("HardCutoff: %v", err)
	}

	ev, err := st.GetEvent(evID)
	if err != nil || ev == nil {
		t.Fatalf("GetEvent: %v", err)
	}
	if ev.Status != model.StatusFailed {
		t.Fatalf("expected FAILED at hard cutoff, got %s (game=%d, study=%d)", ev.Status, ev.TotalGameSec, ev.TotalStudySec)
	}
	if ev.CloseTrigger != model.CloseHardCutoff {
		t.Fatalf("expected CloseHardCutoff, got %s", ev.CloseTrigger)
	}
	if ev.TotalStudySec != 55*60 {
		t.Fatalf("expected 55m study sec, got %d", ev.TotalStudySec)
	}
}

func TestIdlePauseRollback(t *testing.T) {
	loc := time.FixedZone("CST", 8*3600)
	c, st, cur := setupTestCoordinator(t, time.Date(2026, 12, 2, 14, 0, 0, 0, loc))

	_ = c.StartEvent(protocol.StartEventPayload{DeviceID: "pc-study", Phase: model.PhaseStudy, StudyTitle: "论文阅读"})
	// User studies 30m, then walks away for 15m; auto-pause triggers at +45m with rollback to +30m
	effectiveEnd := cur.Add(30 * time.Minute)
	*cur = cur.Add(45 * time.Minute)

	snap, _ := c.Snapshot()
	_ = c.PauseEvent(protocol.PauseEventPayload{
		DeviceID:       "pc-study",
		EventID:        snap.ActiveEvent.ID,
		Reason:         model.StopIdleTimeout,
		EffectiveEndAt: &effectiveEnd,
	})
	_ = c.FinishEvent(protocol.FinishEventPayload{DeviceID: "pc-study", EventID: snap.ActiveEvent.ID})

	ev, _ := st.GetEvent(snap.ActiveEvent.ID)
	if ev.TotalStudySec != 30*60 {
		t.Fatalf("expected rolled-back 1800s, got %d", ev.TotalStudySec)
	}
	if ev.Status != model.StatusSuccess {
		t.Fatalf("expected standalone study SUCCESS, got %s", ev.Status)
	}
}
