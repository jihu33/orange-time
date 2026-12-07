package model

import (
	"fmt"
	"time"
)

// MinRecordableEventSec is the minimum total duration (15 minutes) required
// for a finished event to be persisted in the ledger. Shorter events are discarded.
const MinRecordableEventSec int64 = 15 * 60

// ShouldRecordEvent reports whether an event meets the minimum 15-minute duration threshold.
func ShouldRecordEvent(gameSec, studySec int64) bool {
	if gameSec < 0 {
		gameSec = 0
	}
	if studySec < 0 {
		studySec = 0
	}
	return gameSec+studySec >= MinRecordableEventSec
}

// EvaluateEventOutcome implements the unified three-state compliance rule:
// - Study only (gameSec == 0 && studySec > 0) => SUCCESS
// - Game + Study with studySec >= gameSec => SUCCESS
// - Game only (studySec == 0) or studySec < gameSec => FAILED
func EvaluateEventOutcome(gameSec, studySec int64) EventStatus {
	if gameSec < 0 {
		gameSec = 0
	}
	if studySec < 0 {
		studySec = 0
	}
	if gameSec == 0 && studySec == 0 {
		return StatusFailed
	}
	if studySec >= gameSec {
		return StatusSuccess
	}
	return StatusFailed
}

// LogicalDayDate returns the YYYY-MM-DD logical date for timestamp t given a daily cutoff time (e.g. 04:00).
// Times before the cutoff belong to the previous calendar date.
func LogicalDayDate(t time.Time, cutoffHour, cutoffMinute int, loc *time.Location) string {
	if loc == nil {
		loc = time.Local
	}
	lt := t.In(loc)
	cutoffToday := time.Date(lt.Year(), lt.Month(), lt.Day(), cutoffHour, cutoffMinute, 0, 0, loc)
	if lt.Before(cutoffToday) {
		lt = lt.AddDate(0, 0, -1)
	}
	return lt.Format("2006-01-02")
}

// LogicalDayBounds returns [startAt, endAt) for a YYYY-MM-DD logical date.
func LogicalDayBounds(dayDate string, cutoffHour, cutoffMinute int, loc *time.Location) (time.Time, time.Time, error) {
	if loc == nil {
		loc = time.Local
	}
	parsed, err := time.ParseInLocation("2006-01-02", dayDate, loc)
	if err != nil {
		return time.Time{}, time.Time{}, fmt.Errorf("invalid logical day date %q: %w", dayDate, err)
	}
	startAt := time.Date(parsed.Year(), parsed.Month(), parsed.Day(), cutoffHour, cutoffMinute, 0, 0, loc)
	endAt := startAt.AddDate(0, 0, 1)
	return startAt, endAt, nil
}

// NextCutoffAfter returns the next cutoff timestamp strictly after t.
func NextCutoffAfter(t time.Time, cutoffHour, cutoffMinute int, loc *time.Location) time.Time {
	if loc == nil {
		loc = time.Local
	}
	lt := t.In(loc)
	cutoffToday := time.Date(lt.Year(), lt.Month(), lt.Day(), cutoffHour, cutoffMinute, 0, 0, loc)
	if !lt.Before(cutoffToday) {
		return cutoffToday.AddDate(0, 0, 1)
	}
	return cutoffToday
}
