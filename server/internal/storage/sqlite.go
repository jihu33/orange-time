package storage

import (
	"database/sql"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"time"

	_ "modernc.org/sqlite"

	"orange-time/shared/model"
)

type dbtx interface {
	Exec(query string, args ...any) (sql.Result, error)
	Query(query string, args ...any) (*sql.Rows, error)
	QueryRow(query string, args ...any) *sql.Row
}

type Store struct {
	rawDB *sql.DB
	db    dbtx
	loc   *time.Location
}

func Open(dbPath string, loc *time.Location) (*Store, error) {
	if loc == nil {
		loc = time.Local
	}
	if dbPath != ":memory:" {
		if err := os.MkdirAll(filepath.Dir(dbPath), 0o755); err != nil {
			return nil, fmt.Errorf("create db dir: %w", err)
		}
	}
	db, err := sql.Open("sqlite", dbPath)
	if err != nil {
		return nil, fmt.Errorf("open sqlite: %w", err)
	}
	// Single writer pool avoids SQLITE_BUSY under concurrent goroutines
	db.SetMaxOpenConns(1)

	pragmas := []string{
		"PRAGMA journal_mode=WAL;",
		"PRAGMA foreign_keys=ON;",
		"PRAGMA busy_timeout=5000;",
	}
	for _, p := range pragmas {
		if _, err := db.Exec(p); err != nil {
			_ = db.Close()
			return nil, fmt.Errorf("exec %s: %w", p, err)
		}
	}

	s := &Store{rawDB: db, db: db, loc: loc}
	if err := s.migrate(); err != nil {
		_ = db.Close()
		return nil, err
	}
	return s, nil
}

func (s *Store) Close() error {
	if s.rawDB == nil {
		return nil
	}
	return s.rawDB.Close()
}

// WithTx executes fn inside a SQLite transaction, rolling back on error or panic.
func (s *Store) WithTx(fn func(txStore *Store) error) (err error) {
	if s.rawDB == nil {
		// Already inside a transaction
		return fn(s)
	}
	tx, err := s.rawDB.Begin()
	if err != nil {
		return fmt.Errorf("begin tx: %w", err)
	}
	defer func() {
		if r := recover(); r != nil {
			_ = tx.Rollback()
			panic(r)
		}
		if err != nil {
			_ = tx.Rollback()
		}
	}()
	txStore := &Store{db: tx, loc: s.loc}
	if err = fn(txStore); err != nil {
		return err
	}
	if err = tx.Commit(); err != nil {
		return fmt.Errorf("commit tx: %w", err)
	}
	return nil
}

func (s *Store) Location() *time.Location {
	return s.loc
}

func (s *Store) migrate() error {
	schema := `
CREATE TABLE IF NOT EXISTS settings (
	id INTEGER PRIMARY KEY CHECK (id = 1),
	cutoff_hour INTEGER NOT NULL DEFAULT 0,
	cutoff_minute INTEGER NOT NULL DEFAULT 0,
	idle_timeout_minutes INTEGER NOT NULL DEFAULT 15
);

INSERT OR IGNORE INTO settings (id, cutoff_hour, cutoff_minute, idle_timeout_minutes)
VALUES (1, 0, 0, 15);

CREATE TABLE IF NOT EXISTS devices (
	id TEXT PRIMARY KEY,
	name TEXT NOT NULL,
	os_type TEXT NOT NULL,
	default_phase TEXT NOT NULL DEFAULT 'STUDY',
	study_only_when_offline INTEGER NOT NULL DEFAULT 1,
	last_seen_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS logical_days (
	day_date TEXT PRIMARY KEY,
	start_at TEXT NOT NULL,
	end_at TEXT NOT NULL,
	is_settled INTEGER NOT NULL DEFAULT 0,
	success_event_count INTEGER NOT NULL DEFAULT 0,
	failed_event_count INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS device_daily_usage (
	id TEXT PRIMARY KEY,
	day_date TEXT NOT NULL,
	device_id TEXT NOT NULL,
	active_sec INTEGER NOT NULL DEFAULT 0,
	source TEXT NOT NULL,
	raw_payload TEXT NOT NULL DEFAULT '',
	updated_at TEXT NOT NULL,
	UNIQUE(day_date, device_id),
	FOREIGN KEY(day_date) REFERENCES logical_days(day_date),
	FOREIGN KEY(device_id) REFERENCES devices(id)
);

CREATE TABLE IF NOT EXISTS events (
	id TEXT PRIMARY KEY,
	day_date TEXT NOT NULL,
	game_title TEXT NOT NULL DEFAULT '',
	study_title TEXT NOT NULL DEFAULT '',
	total_game_sec INTEGER NOT NULL DEFAULT 0,
	total_study_sec INTEGER NOT NULL DEFAULT 0,
	status TEXT NOT NULL,
	close_trigger TEXT NOT NULL DEFAULT '',
	created_offline INTEGER NOT NULL DEFAULT 0,
	created_at TEXT NOT NULL,
	closed_at TEXT,
	FOREIGN KEY(day_date) REFERENCES logical_days(day_date)
);

CREATE INDEX IF NOT EXISTS idx_events_day_date ON events(day_date);
CREATE INDEX IF NOT EXISTS idx_events_status ON events(status);

CREATE TABLE IF NOT EXISTS event_segments (
	id TEXT PRIMARY KEY,
	event_id TEXT NOT NULL,
	device_id TEXT NOT NULL,
	phase TEXT NOT NULL,
	start_at TEXT NOT NULL,
	end_at TEXT,
	duration_sec INTEGER NOT NULL DEFAULT 0,
	stop_reason TEXT NOT NULL DEFAULT '',
	synced INTEGER NOT NULL DEFAULT 1,
	FOREIGN KEY(event_id) REFERENCES events(id) ON DELETE CASCADE,
	FOREIGN KEY(device_id) REFERENCES devices(id)
);

CREATE INDEX IF NOT EXISTS idx_segments_event_id ON event_segments(event_id);
`
	if _, err := s.db.Exec(schema); err != nil {
		return fmt.Errorf("migrate schema: %w", err)
	}
	return nil
}

func formatTime(t time.Time) string {
	return t.UTC().Format(time.RFC3339Nano)
}

func parseTime(s string) time.Time {
	t, err := time.Parse(time.RFC3339Nano, s)
	if err != nil {
		t, _ = time.Parse(time.RFC3339, s)
	}
	return t
}

func (s *Store) GetSettings() (model.AppSettings, error) {
	var cfg model.AppSettings
	err := s.db.QueryRow(`SELECT cutoff_hour, cutoff_minute, idle_timeout_minutes FROM settings WHERE id = 1`).
		Scan(&cfg.CutoffHour, &cfg.CutoffMinute, &cfg.IdleTimeoutMinutes)
	if err != nil {
		return model.DefaultSettings(), err
	}
	return cfg, nil
}

func (s *Store) SaveSettings(cfg model.AppSettings) error {
	if cfg.CutoffHour < 0 || cfg.CutoffHour > 23 {
		return fmt.Errorf("invalid cutoff_hour: %d", cfg.CutoffHour)
	}
	if cfg.CutoffMinute < 0 || cfg.CutoffMinute > 59 {
		return fmt.Errorf("invalid cutoff_minute: %d", cfg.CutoffMinute)
	}
	if cfg.IdleTimeoutMinutes < 1 || cfg.IdleTimeoutMinutes > 120 {
		return fmt.Errorf("invalid idle_timeout_minutes: %d", cfg.IdleTimeoutMinutes)
	}
	_, err := s.db.Exec(`
		UPDATE settings SET cutoff_hour = ?, cutoff_minute = ?, idle_timeout_minutes = ? WHERE id = 1
	`, cfg.CutoffHour, cfg.CutoffMinute, cfg.IdleTimeoutMinutes)
	return err
}

func (s *Store) UpsertDevice(d model.Device) error {
	if d.LastSeenAt.IsZero() {
		d.LastSeenAt = time.Now().UTC()
	}
	if d.DefaultPhase == "" {
		d.DefaultPhase = model.PhaseStudy
	}
	studyOnly := 0
	if d.StudyOnlyWhenOffline {
		studyOnly = 1
	}
	_, err := s.db.Exec(`
		INSERT INTO devices (id, name, os_type, default_phase, study_only_when_offline, last_seen_at)
		VALUES (?, ?, ?, ?, ?, ?)
		ON CONFLICT(id) DO UPDATE SET
			name = excluded.name,
			os_type = excluded.os_type,
			default_phase = excluded.default_phase,
			study_only_when_offline = excluded.study_only_when_offline,
			last_seen_at = excluded.last_seen_at
	`, d.ID, d.Name, string(d.OSType), string(d.DefaultPhase), studyOnly, formatTime(d.LastSeenAt))
	return err
}

func (s *Store) GetDevice(id string) (*model.Device, error) {
	var d model.Device
	var osType, defPhase, lastSeen string
	var studyOnly int
	err := s.db.QueryRow(`
		SELECT id, name, os_type, default_phase, study_only_when_offline, last_seen_at
		FROM devices WHERE id = ?
	`, id).Scan(&d.ID, &d.Name, &osType, &defPhase, &studyOnly, &lastSeen)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	d.OSType = model.OSType(osType)
	d.DefaultPhase = model.Phase(defPhase)
	d.StudyOnlyWhenOffline = studyOnly == 1
	d.LastSeenAt = parseTime(lastSeen)
	return &d, nil
}

func (s *Store) ListDevices() ([]model.Device, error) {
	rows, err := s.db.Query(`
		SELECT id, name, os_type, default_phase, study_only_when_offline, last_seen_at
		FROM devices ORDER BY name ASC
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []model.Device
	for rows.Next() {
		var d model.Device
		var osType, defPhase, lastSeen string
		var studyOnly int
		if err := rows.Scan(&d.ID, &d.Name, &osType, &defPhase, &studyOnly, &lastSeen); err != nil {
			return nil, err
		}
		d.OSType = model.OSType(osType)
		d.DefaultPhase = model.Phase(defPhase)
		d.StudyOnlyWhenOffline = studyOnly == 1
		d.LastSeenAt = parseTime(lastSeen)
		out = append(out, d)
	}
	return out, rows.Err()
}

func (s *Store) EnsureLogicalDay(dayDate string, cfg model.AppSettings) (model.LogicalDay, error) {
	startAt, endAt, err := model.LogicalDayBounds(dayDate, cfg.CutoffHour, cfg.CutoffMinute, s.loc)
	if err != nil {
		return model.LogicalDay{}, err
	}
	_, err = s.db.Exec(`
		INSERT OR IGNORE INTO logical_days (day_date, start_at, end_at, is_settled, success_event_count, failed_event_count)
		VALUES (?, ?, ?, 0, 0, 0)
	`, dayDate, formatTime(startAt), formatTime(endAt))
	if err != nil {
		return model.LogicalDay{}, err
	}
	return s.GetLogicalDay(dayDate)
}

func (s *Store) GetLogicalDay(dayDate string) (model.LogicalDay, error) {
	var d model.LogicalDay
	var startStr, endStr string
	var settled int
	err := s.db.QueryRow(`
		SELECT day_date, start_at, end_at, is_settled, success_event_count, failed_event_count
		FROM logical_days WHERE day_date = ?
	`, dayDate).Scan(&d.DayDate, &startStr, &endStr, &settled, &d.SuccessEventCount, &d.FailedEventCount)
	if err != nil {
		return d, err
	}
	d.StartAt = parseTime(startStr)
	d.EndAt = parseTime(endStr)
	d.IsSettled = settled == 1
	return d, nil
}

func (s *Store) RefreshDayCounts(dayDate string) error {
	_, err := s.db.Exec(`
		UPDATE logical_days
		SET
			success_event_count = (SELECT COUNT(*) FROM events WHERE day_date = ? AND status = 'SUCCESS'),
			failed_event_count  = (SELECT COUNT(*) FROM events WHERE day_date = ? AND status = 'FAILED')
		WHERE day_date = ?
	`, dayDate, dayDate, dayDate)
	return err
}

func (s *Store) MarkDaySettled(dayDate string) error {
	if err := s.RefreshDayCounts(dayDate); err != nil {
		return err
	}
	_, err := s.db.Exec(`UPDATE logical_days SET is_settled = 1 WHERE day_date = ?`, dayDate)
	return err
}

func (s *Store) UpsertDeviceDailyUsage(u model.DeviceDailyUsage, cfg model.AppSettings) error {
	if _, err := s.EnsureLogicalDay(u.DayDate, cfg); err != nil {
		return err
	}
	if u.UpdatedAt.IsZero() {
		u.UpdatedAt = time.Now().UTC()
	}
	if u.ID == "" {
		u.ID = fmt.Sprintf("%s_%s", u.DayDate, u.DeviceID)
	}
	// For desktop BG probe we take MAX so out-of-order offline sync never shrinks recorded time.
	// For iOS shortcut we overwrite with the latest parsed snapshot.
	if u.Source == model.SourceDesktopBGProbe {
		_, err := s.db.Exec(`
			INSERT INTO device_daily_usage (id, day_date, device_id, active_sec, source, raw_payload, updated_at)
			VALUES (?, ?, ?, ?, ?, ?, ?)
			ON CONFLICT(day_date, device_id) DO UPDATE SET
				active_sec = MAX(device_daily_usage.active_sec, excluded.active_sec),
				updated_at = excluded.updated_at
		`, u.ID, u.DayDate, u.DeviceID, u.ActiveSec, string(u.Source), u.RawPayload, formatTime(u.UpdatedAt))
		return err
	}
	_, err := s.db.Exec(`
		INSERT INTO device_daily_usage (id, day_date, device_id, active_sec, source, raw_payload, updated_at)
		VALUES (?, ?, ?, ?, ?, ?, ?)
		ON CONFLICT(day_date, device_id) DO UPDATE SET
			active_sec = excluded.active_sec,
			source = excluded.source,
			raw_payload = excluded.raw_payload,
			updated_at = excluded.updated_at
	`, u.ID, u.DayDate, u.DeviceID, u.ActiveSec, string(u.Source), u.RawPayload, formatTime(u.UpdatedAt))
	return err
}

func (s *Store) ListDailyUsages(dayDate string) ([]model.DeviceDailyUsage, error) {
	rows, err := s.db.Query(`
		SELECT u.id, u.day_date, u.device_id, d.name, d.os_type, u.active_sec, u.source, u.raw_payload, u.updated_at
		FROM device_daily_usage u
		JOIN devices d ON d.id = u.device_id
		WHERE u.day_date = ?
		ORDER BY d.os_type ASC, d.name ASC
	`, dayDate)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []model.DeviceDailyUsage
	for rows.Next() {
		var u model.DeviceDailyUsage
		var osType, src, updated string
		if err := rows.Scan(&u.ID, &u.DayDate, &u.DeviceID, &u.DeviceName, &osType, &u.ActiveSec, &src, &u.RawPayload, &updated); err != nil {
			return nil, err
		}
		u.OSType = model.OSType(osType)
		u.Source = model.UsageSource(src)
		u.UpdatedAt = parseTime(updated)
		out = append(out, u)
	}
	return out, rows.Err()
}

func (s *Store) CreateEvent(e model.Event, cfg model.AppSettings) error {
	if _, err := s.EnsureLogicalDay(e.DayDate, cfg); err != nil {
		return err
	}
	offline := 0
	if e.CreatedOffline {
		offline = 1
	}
	var closedStr *string
	if e.ClosedAt != nil {
		v := formatTime(*e.ClosedAt)
		closedStr = &v
	}
	_, err := s.db.Exec(`
		INSERT INTO events (id, day_date, game_title, study_title, total_game_sec, total_study_sec, status, close_trigger, created_offline, created_at, closed_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		ON CONFLICT(id) DO UPDATE SET
			game_title = excluded.game_title,
			study_title = excluded.study_title,
			total_game_sec = excluded.total_game_sec,
			total_study_sec = excluded.total_study_sec,
			status = excluded.status,
			close_trigger = excluded.close_trigger,
			closed_at = excluded.closed_at
	`, e.ID, e.DayDate, e.GameTitle, e.StudyTitle, e.TotalGameSec, e.TotalStudySec, string(e.Status), string(e.CloseTrigger), offline, formatTime(e.CreatedAt), closedStr)
	if err != nil {
		return err
	}
	return s.RefreshDayCounts(e.DayDate)
}

func (s *Store) UpdateEvent(e model.Event) error {
	var closedStr *string
	if e.ClosedAt != nil {
		v := formatTime(*e.ClosedAt)
		closedStr = &v
	}
	_, err := s.db.Exec(`
		UPDATE events
		SET game_title = ?, study_title = ?, total_game_sec = ?, total_study_sec = ?, status = ?, close_trigger = ?, closed_at = ?
		WHERE id = ?
	`, e.GameTitle, e.StudyTitle, e.TotalGameSec, e.TotalStudySec, string(e.Status), string(e.CloseTrigger), closedStr, e.ID)
	if err != nil {
		return err
	}
	return s.RefreshDayCounts(e.DayDate)
}

func (s *Store) DeleteEvent(id, dayDate string) error {
	if _, err := s.db.Exec(`DELETE FROM event_segments WHERE event_id = ?`, id); err != nil {
		return err
	}
	if _, err := s.db.Exec(`DELETE FROM events WHERE id = ?`, id); err != nil {
		return err
	}
	if dayDate != "" {
		return s.RefreshDayCounts(dayDate)
	}
	return nil
}

func scanEvent(scanner interface{ Scan(dest ...any) error }) (model.Event, error) {
	var e model.Event
	var status, trigger, createdStr string
	var closedStr sql.NullString
	var offline int
	err := scanner.Scan(&e.ID, &e.DayDate, &e.GameTitle, &e.StudyTitle, &e.TotalGameSec, &e.TotalStudySec, &status, &trigger, &offline, &createdStr, &closedStr)
	if err != nil {
		return e, err
	}
	e.Status = model.EventStatus(status)
	e.CloseTrigger = model.CloseTrigger(trigger)
	e.CreatedOffline = offline == 1
	e.CreatedAt = parseTime(createdStr)
	if closedStr.Valid && closedStr.String != "" {
		t := parseTime(closedStr.String)
		e.ClosedAt = &t
	}
	return e, nil
}

func (s *Store) GetEvent(id string) (*model.Event, error) {
	row := s.db.QueryRow(`
		SELECT id, day_date, game_title, study_title, total_game_sec, total_study_sec, status, close_trigger, created_offline, created_at, closed_at
		FROM events WHERE id = ?
	`, id)
	e, err := scanEvent(row)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &e, nil
}

func (s *Store) GetOpenEvent() (*model.Event, error) {
	row := s.db.QueryRow(`
		SELECT id, day_date, game_title, study_title, total_game_sec, total_study_sec, status, close_trigger, created_offline, created_at, closed_at
		FROM events WHERE status IN ('RUNNING', 'PAUSED_RELAY')
		ORDER BY created_at DESC LIMIT 1
	`)
	e, err := scanEvent(row)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &e, nil
}

func (s *Store) ListOpenEventsBefore(newDayDate string) ([]model.Event, error) {
	rows, err := s.db.Query(`
		SELECT id, day_date, game_title, study_title, total_game_sec, total_study_sec, status, close_trigger, created_offline, created_at, closed_at
		FROM events WHERE status IN ('RUNNING', 'PAUSED_RELAY') AND day_date < ?
		ORDER BY created_at ASC
	`, newDayDate)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []model.Event
	for rows.Next() {
		e, err := scanEvent(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, e)
	}
	return out, rows.Err()
}

func (s *Store) ListEventsByDay(dayDate string) ([]model.Event, error) {
	rows, err := s.db.Query(`
		SELECT id, day_date, game_title, study_title, total_game_sec, total_study_sec, status, close_trigger, created_offline, created_at, closed_at
		FROM events WHERE day_date = ?
		ORDER BY created_at DESC
	`, dayDate)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []model.Event
	for rows.Next() {
		e, err := scanEvent(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, e)
	}
	return out, rows.Err()
}

func (s *Store) CreateSegment(seg model.EventSegment) error {
	var endStr *string
	if seg.EndAt != nil {
		v := formatTime(*seg.EndAt)
		endStr = &v
	}
	synced := 0
	if seg.Synced {
		synced = 1
	}
	_, err := s.db.Exec(`
		INSERT OR IGNORE INTO event_segments (id, event_id, device_id, phase, start_at, end_at, duration_sec, stop_reason, synced)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
	`, seg.ID, seg.EventID, seg.DeviceID, string(seg.Phase), formatTime(seg.StartAt), endStr, seg.DurationSec, string(seg.StopReason), synced)
	return err
}

func (s *Store) CloseSegment(segID string, endAt time.Time, durationSec int64, reason model.StopReason) error {
	if durationSec < 0 {
		durationSec = 0
	}
	_, err := s.db.Exec(`
		UPDATE event_segments
		SET end_at = ?, duration_sec = ?, stop_reason = ?
		WHERE id = ?
	`, formatTime(endAt), durationSec, string(reason), segID)
	return err
}

func (s *Store) GetOpenSegment() (*model.EventSegment, error) {
	var seg model.EventSegment
	var phase, startStr, reason string
	var endStr sql.NullString
	var synced int
	err := s.db.QueryRow(`
		SELECT s.id, s.event_id, s.device_id, COALESCE(d.name, ''), s.phase, s.start_at, s.end_at, s.duration_sec, s.stop_reason, s.synced
		FROM event_segments s
		LEFT JOIN devices d ON d.id = s.device_id
		WHERE s.end_at IS NULL
		ORDER BY s.start_at DESC LIMIT 1
	`).Scan(&seg.ID, &seg.EventID, &seg.DeviceID, &seg.DeviceName, &phase, &startStr, &endStr, &seg.DurationSec, &reason, &synced)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	seg.Phase = model.Phase(phase)
	seg.StartAt = parseTime(startStr)
	seg.StopReason = model.StopReason(reason)
	seg.Synced = synced == 1
	return &seg, nil
}

func (s *Store) ListSegmentsByEvent(eventID string) ([]model.EventSegment, error) {
	rows, err := s.db.Query(`
		SELECT s.id, s.event_id, s.device_id, COALESCE(d.name, ''), s.phase, s.start_at, s.end_at, s.duration_sec, s.stop_reason, s.synced
		FROM event_segments s
		LEFT JOIN devices d ON d.id = s.device_id
		WHERE s.event_id = ?
		ORDER BY s.start_at ASC
	`, eventID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []model.EventSegment
	for rows.Next() {
		var seg model.EventSegment
		var phase, startStr, reason string
		var endStr sql.NullString
		var synced int
		if err := rows.Scan(&seg.ID, &seg.EventID, &seg.DeviceID, &seg.DeviceName, &phase, &startStr, &endStr, &seg.DurationSec, &reason, &synced); err != nil {
			return nil, err
		}
		seg.Phase = model.Phase(phase)
		seg.StartAt = parseTime(startStr)
		if endStr.Valid && endStr.String != "" {
			t := parseTime(endStr.String)
			seg.EndAt = &t
		}
		seg.StopReason = model.StopReason(reason)
		seg.Synced = synced == 1
		out = append(out, seg)
	}
	return out, rows.Err()
}

func (s *Store) RecalculateEventTotals(eventID string) (int64, int64, error) {
	var gameSec, studySec int64
	err := s.db.QueryRow(`
		SELECT
			COALESCE(SUM(CASE WHEN phase = 'GAME' THEN duration_sec ELSE 0 END), 0),
			COALESCE(SUM(CASE WHEN phase = 'STUDY' THEN duration_sec ELSE 0 END), 0)
		FROM event_segments
		WHERE event_id = ?
	`, eventID).Scan(&gameSec, &studySec)
	return gameSec, studySec, err
}

func (s *Store) ListRecentTitles(phase model.Phase, limit int) ([]string, error) {
	if limit <= 0 {
		limit = 8
	}
	col := "study_title"
	if phase == model.PhaseGame {
		col = "game_title"
	}
	q := fmt.Sprintf(`
		SELECT %s FROM events
		WHERE %s != ''
		GROUP BY %s
		ORDER BY MAX(created_at) DESC
		LIMIT ?
	`, col, col, col)
	rows, err := s.db.Query(q, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []string
	for rows.Next() {
		var title string
		if err := rows.Scan(&title); err != nil {
			return nil, err
		}
		out = append(out, title)
	}
	return out, rows.Err()
}

type DaySummaryRow struct {
	DayDate           string
	SuccessEventCount int
	FailedEventCount  int
	TotalStudySec     int64
	TotalGameSec      int64
	TotalDeviceSec    int64
}

func (s *Store) ListCalendarDays(limit int) ([]DaySummaryRow, error) {
	if limit <= 0 {
		limit = 30
	}
	rows, err := s.db.Query(`
		SELECT
			d.day_date,
			d.success_event_count,
			d.failed_event_count,
			COALESCE((SELECT SUM(total_study_sec) FROM events e WHERE e.day_date = d.day_date), 0),
			COALESCE((SELECT SUM(total_game_sec) FROM events e WHERE e.day_date = d.day_date), 0),
			COALESCE((SELECT SUM(active_sec) FROM device_daily_usage u WHERE u.day_date = d.day_date), 0)
		FROM logical_days d
		ORDER BY d.day_date DESC
		LIMIT ?
	`, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []DaySummaryRow
	for rows.Next() {
		var r DaySummaryRow
		if err := rows.Scan(&r.DayDate, &r.SuccessEventCount, &r.FailedEventCount, &r.TotalStudySec, &r.TotalGameSec, &r.TotalDeviceSec); err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	return out, rows.Err()
}
