package engine

import (
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"

	"orange-time/desktop/internal/localstore"
	"orange-time/shared/model"
	"orange-time/shared/protocol"
)

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

type mockProbe struct {
	idle   time.Duration
	media  bool
	locked bool
}

func (m *mockProbe) IdleDuration() time.Duration             { return m.idle }
func (m *mockProbe) IsMediaActive() bool                     { return m.media }
func (m *mockProbe) IsSessionLocked() bool                   { return m.locked }
func (m *mockProbe) SetClickThrough(uintptr, bool) error     { return nil }
func (m *mockProbe) SetAutoStart(string, string, bool) error { return nil }

func setupTestEngine(t *testing.T, start time.Time) (*Engine, *time.Time) {
	t.Helper()
	ls, err := localstore.Open(":memory:")
	if err != nil {
		t.Fatalf("open localstore: %v", err)
	}
	t.Cleanup(func() { _ = ls.Close() })

	eng, err := New(ls, &mockProbe{})
	if err != nil {
		t.Fatalf("new engine: %v", err)
	}
	cur := start
	eng.SetNowFunc(func() time.Time { return cur })
	return eng, &cur
}

func TestOfflineStudyOnlyAndSuccess(t *testing.T) {
	eng, cur := setupTestEngine(t, time.Date(2026, 12, 2, 10, 0, 0, 0, time.Local))

	if err := eng.StartEvent(model.PhaseGame, "CS2", ""); err == nil {
		t.Fatalf("expected error starting GAME while offline")
	}

	if err := eng.StartEvent(model.PhaseStudy, "", "读论文"); err != nil {
		t.Fatalf("StartEvent study: %v", err)
	}
	*cur = cur.Add(25 * time.Minute)
	if err := eng.FinishEvent(); err != nil {
		t.Fatalf("FinishEvent: %v", err)
	}

	vs := eng.ViewState()
	if vs.ActiveEvent != nil {
		t.Fatalf("expected no active event after finish")
	}
	if len(vs.TodayEvents) != 1 || vs.TodayEvents[0].Status != model.StatusSuccess {
		t.Fatalf("expected 1 SUCCESS offline study event, got %+v", vs.TodayEvents)
	}
	if vs.TodayEvents[0].TotalStudySec != 25*60 {
		t.Fatalf("expected 1500s study duration, got %d", vs.TodayEvents[0].TotalStudySec)
	}
}

func TestOfflineIdlePauseRollback(t *testing.T) {
	eng, cur := setupTestEngine(t, time.Date(2026, 12, 2, 14, 0, 0, 0, time.Local))

	if err := eng.StartEvent(model.PhaseStudy, "", "算法刷题"); err != nil {
		t.Fatalf("StartEvent: %v", err)
	}
	effectiveEnd := cur.Add(20 * time.Minute)
	*cur = cur.Add(35 * time.Minute)
	if err := eng.PauseEvent(model.StopIdleTimeout, &effectiveEnd); err != nil {
		t.Fatalf("PauseEvent: %v", err)
	}
	if err := eng.FinishEvent(); err != nil {
		t.Fatalf("FinishEvent: %v", err)
	}

	vs := eng.ViewState()
	if len(vs.TodayEvents) != 1 || vs.TodayEvents[0].TotalStudySec != 20*60 {
		t.Fatalf("expected rolled-back 1200s, got %+v", vs.TodayEvents)
	}
}

func TestCheckServerStatus(t *testing.T) {
	const validToken = "secret-123"
	eng, _ := setupTestEngine(t, time.Now())
	eng.httpClient = &http.Client{
		Transport: roundTripFunc(func(r *http.Request) (*http.Response, error) {
			status := http.StatusNotFound
			switch r.URL.Path {
			case "/api/v1/health":
				status = http.StatusOK
			case "/api/v1/state":
				if r.Header.Get("Authorization") == "Bearer "+validToken {
					status = http.StatusOK
				} else {
					status = http.StatusUnauthorized
				}
			}
			return &http.Response{
				StatusCode: status,
				Body:       io.NopCloser(strings.NewReader("{}")),
				Header:     make(http.Header),
			}, nil
		}),
	}

	okRes := eng.CheckServerStatus("http://mock-server:9003", validToken)
	if !okRes.OK || !okRes.Reachable || !okRes.AuthOK {
		t.Fatalf("expected OK status, got %+v", okRes)
	}

	badAuth := eng.CheckServerStatus("http://mock-server:9003", "wrong")
	if badAuth.OK || !badAuth.Reachable || badAuth.AuthOK {
		t.Fatalf("expected reachable + auth failure, got %+v", badAuth)
	}
}

func TestServerClockSkewOffset(t *testing.T) {
	localTime := time.Date(2026, 12, 3, 0, 45, 0, 0, time.UTC)
	serverTime := localTime.Add(16 * time.Second) // Server is 16s ahead of this PC

	eng, _ := setupTestEngine(t, localTime)
	eng.mu.Lock()
	eng.connected = true
	eng.mu.Unlock()

	msg, err := protocol.NewWSMessage(protocol.MsgStateSnapshot, protocol.StateSnapshotPayload{
		ServerTime: serverTime,
		TodayDate:  "2026-12-02",
		Settings:   model.DefaultSettings(),
	})
	if err != nil {
		t.Fatalf("NewWSMessage: %v", err)
	}
	raw, _ := json.Marshal(msg)
	eng.handleServerMessage(raw)

	vs := eng.ViewState()
	if vs.ServerTimeOffsetMs != 16000 {
		t.Fatalf("expected ServerTimeOffsetMs=16000, got %d", vs.ServerTimeOffsetMs)
	}
}

func TestOfflineShortStudyUnder15MinutesNotRecorded(t *testing.T) {
	start := time.Date(2026, 12, 3, 10, 0, 0, 0, time.Local)
	eng, cur := setupTestEngine(t, start)

	if err := eng.StartEvent(model.PhaseStudy, "", "临时测试"); err != nil {
		t.Fatalf("StartEvent: %v", err)
	}
	*cur = cur.Add(14*time.Minute + 59*time.Second)
	if err := eng.FinishEvent(); err != nil {
		t.Fatalf("FinishEvent: %v", err)
	}

	vs := eng.ViewState()
	if vs.PendingSyncCount != 0 {
		t.Fatalf("expected 0 pending sync for <15m event, got %d", vs.PendingSyncCount)
	}
	if len(vs.TodayEvents) != 0 {
		t.Fatalf("expected 0 offline history events, got %d", len(vs.TodayEvents))
	}
	if vs.Notice == "" {
		t.Fatalf("expected user notice when short event is discarded")
	}
}
