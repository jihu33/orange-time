package model

import (
	"testing"
	"time"
)

func TestEvaluateEventOutcome(t *testing.T) {
	cases := []struct {
		name     string
		gameSec  int64
		studySec int64
		want     EventStatus
	}{
		{"standalone study", 0, 1800, StatusSuccess},
		{"standalone game", 1800, 0, StatusFailed},
		{"game + equal study", 3600, 3600, StatusSuccess},
		{"game + more study", 3600, 3660, StatusSuccess},
		{"game + insufficient study", 3600, 3599, StatusFailed},
		{"both zero", 0, 0, StatusFailed},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := EvaluateEventOutcome(tc.gameSec, tc.studySec)
			if got != tc.want {
				t.Fatalf("EvaluateEventOutcome(%d, %d) = %s, want %s", tc.gameSec, tc.studySec, got, tc.want)
			}
		})
	}
}

func TestLogicalDayDateAndBounds(t *testing.T) {
	loc := time.FixedZone("CST", 8*3600)

	beforeCutoff := time.Date(2026, 12, 3, 3, 59, 59, 0, loc)
	if got := LogicalDayDate(beforeCutoff, 4, 0, loc); got != "2026-12-02" {
		t.Fatalf("before cutoff got %s, want 2026-12-02", got)
	}

	atCutoff := time.Date(2026, 12, 3, 4, 0, 0, 0, loc)
	if got := LogicalDayDate(atCutoff, 4, 0, loc); got != "2026-12-03" {
		t.Fatalf("at cutoff got %s, want 2026-12-03", got)
	}

	start, end, err := LogicalDayBounds("2026-12-02", 4, 0, loc)
	if err != nil {
		t.Fatalf("LogicalDayBounds err: %v", err)
	}
	wantStart := time.Date(2026, 12, 2, 4, 0, 0, 0, loc)
	wantEnd := time.Date(2026, 12, 3, 4, 0, 0, 0, loc)
	if !start.Equal(wantStart) || !end.Equal(wantEnd) {
		t.Fatalf("bounds = [%v, %v), want [%v, %v)", start, end, wantStart, wantEnd)
	}
}

func TestShouldRecordEvent(t *testing.T) {
	cases := []struct {
		name     string
		gameSec  int64
		studySec int64
		want     bool
	}{
		{"zero", 0, 0, false},
		{"just under 15m study", 0, 15*60 - 1, false},
		{"just under 15m game", 15*60 - 1, 0, false},
		{"exactly 15m study", 0, 15 * 60, true},
		{"exactly 15m combined", 8 * 60, 7 * 60, true},
		{"under 15m combined", 7 * 60, 7 * 60, false},
		{"negative clamped", -100, 15 * 60, true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := ShouldRecordEvent(tc.gameSec, tc.studySec); got != tc.want {
				t.Fatalf("ShouldRecordEvent(%d, %d) = %v, want %v", tc.gameSec, tc.studySec, got, tc.want)
			}
		})
	}
}
