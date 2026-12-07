package localstore

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"time"

	"github.com/google/uuid"
	_ "modernc.org/sqlite"

	"orange-time/shared/model"
)

type ClientConfig struct {
	DeviceID             string      `json:"device_id"`
	DeviceName           string      `json:"device_name"`
	ServerURL            string      `json:"server_url"`
	APIToken             string      `json:"api_token"`
	DefaultPhase         model.Phase `json:"default_phase"`
	StudyOnlyWhenOffline bool        `json:"study_only_when_offline"`
	AutoStart            bool        `json:"auto_start"`
	CutoffHour           int         `json:"cutoff_hour"`
	CutoffMinute         int         `json:"cutoff_minute"`
	IdleTimeoutMinutes   int         `json:"idle_timeout_minutes"`
	OnboardingCompleted  bool        `json:"onboarding_completed"`
}

func DefaultClientConfig() ClientConfig {
	host, _ := os.Hostname()
	if host == "" {
		host = "My-PC"
	}
	return ClientConfig{
		DeviceID:             uuid.NewString(),
		DeviceName:           host,
		ServerURL:            "http://127.0.0.1:9003",
		DefaultPhase:         model.PhaseStudy,
		StudyOnlyWhenOffline: true,
		AutoStart:            true,
		CutoffHour:           0,
		CutoffMinute:         0,
		IdleTimeoutMinutes:   15,
		OnboardingCompleted:  runtime.GOOS != "darwin",
	}
}

func (c ClientConfig) ToModelDevice() model.Device {
	osType := model.OSWindows
	if runtime.GOOS == "darwin" {
		osType = model.OSMacOS
	}
	return model.Device{
		ID:                   c.DeviceID,
		Name:                 c.DeviceName,
		OSType:               osType,
		DefaultPhase:         c.DefaultPhase,
		StudyOnlyWhenOffline: c.StudyOnlyWhenOffline,
		LastSeenAt:           time.Now().UTC(),
	}
}

type LocalStore struct {
	db *sql.DB
}

func OpenDefault() (*LocalStore, error) {
	cfgDir, err := os.UserConfigDir()
	if err != nil {
		cfgDir = "."
	}
	dbPath := filepath.Join(cfgDir, "OrangeTime", "local.db")
	return Open(dbPath)
}

func Open(dbPath string) (*LocalStore, error) {
	if dbPath != ":memory:" {
		if err := os.MkdirAll(filepath.Dir(dbPath), 0o755); err != nil {
			return nil, fmt.Errorf("mkdir local db: %w", err)
		}
	}
	db, err := sql.Open("sqlite", dbPath)
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1)
	if _, err := db.Exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;`); err != nil {
		_ = db.Close()
		return nil, err
	}
	ls := &LocalStore{db: db}
	if err := ls.migrate(); err != nil {
		_ = db.Close()
		return nil, err
	}
	return ls, nil
}

func (s *LocalStore) Close() error { return s.db.Close() }

func (s *LocalStore) migrate() error {
	schema := `
CREATE TABLE IF NOT EXISTS kv (
	key TEXT PRIMARY KEY,
	val TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS offline_events (
	id TEXT PRIMARY KEY,
	day_date TEXT NOT NULL,
	study_title TEXT NOT NULL,
	total_study_sec INTEGER NOT NULL DEFAULT 0,
	status TEXT NOT NULL,
	created_at TEXT NOT NULL,
	closed_at TEXT,
	synced INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS offline_segments (
	id TEXT PRIMARY KEY,
	event_id TEXT NOT NULL,
	device_id TEXT NOT NULL,
	phase TEXT NOT NULL,
	start_at TEXT NOT NULL,
	end_at TEXT,
	duration_sec INTEGER NOT NULL DEFAULT 0,
	stop_reason TEXT NOT NULL DEFAULT '',
	synced INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS bg_daily_usage (
	day_date TEXT PRIMARY KEY,
	active_sec INTEGER NOT NULL DEFAULT 0,
	synced INTEGER NOT NULL DEFAULT 0,
	updated_at TEXT NOT NULL
);
`
	_, err := s.db.Exec(schema)
	return err
}

// ClientDefaults mirrors the optional bootstrap file written by the installer
// at <UserConfigDir>/OrangeTime/client-defaults.json.
type ClientDefaults struct {
	ServerURL           string `json:"server_url,omitempty"`
	APIToken            string `json:"api_token,omitempty"`
	AutoStart           *bool  `json:"auto_start,omitempty"`
	CutoffHour          *int   `json:"cutoff_hour,omitempty"`
	CutoffMinute        *int   `json:"cutoff_minute,omitempty"`
	OnboardingCompleted *bool  `json:"onboarding_completed,omitempty"`
}

func defaultBootstrapPath() string {
	cfgDir, err := os.UserConfigDir()
	if err != nil || cfgDir == "" {
		return ""
	}
	return filepath.Join(cfgDir, "OrangeTime", "client-defaults.json")
}

// ApplyClientDefaults overlays values from an optional JSON bootstrap file onto cfg.
func ApplyClientDefaults(cfg ClientConfig, path string) ClientConfig {
	if path == "" {
		return cfg
	}
	raw, err := os.ReadFile(path)
	if err != nil {
		return cfg
	}
	var d ClientDefaults
	if err := json.Unmarshal(raw, &d); err != nil {
		return cfg
	}
	if d.ServerURL != "" {
		cfg.ServerURL = d.ServerURL
	}
	if d.APIToken != "" {
		cfg.APIToken = d.APIToken
	}
	if d.AutoStart != nil {
		cfg.AutoStart = *d.AutoStart
	}
	if d.CutoffHour != nil && *d.CutoffHour >= 0 && *d.CutoffHour <= 23 {
		cfg.CutoffHour = *d.CutoffHour
	}
	if d.CutoffMinute != nil && *d.CutoffMinute >= 0 && *d.CutoffMinute <= 59 {
		cfg.CutoffMinute = *d.CutoffMinute
	}
	if d.OnboardingCompleted != nil {
		cfg.OnboardingCompleted = *d.OnboardingCompleted
	}
	return cfg
}

func (s *LocalStore) LoadConfig() (ClientConfig, error) {
	var raw string
	err := s.db.QueryRow(`SELECT val FROM kv WHERE key = 'client_config'`).Scan(&raw)
	if err == sql.ErrNoRows {
		cfg := ApplyClientDefaults(DefaultClientConfig(), defaultBootstrapPath())
		_ = s.SaveConfig(cfg)
		return cfg, nil
	}
	if err != nil {
		return DefaultClientConfig(), err
	}
	// Existing saved configs from older versions default to OnboardingCompleted=true.
	cfg := ClientConfig{OnboardingCompleted: true}
	if err := json.Unmarshal([]byte(raw), &cfg); err != nil {
		return DefaultClientConfig(), err
	}
	if cfg.DeviceID == "" {
		cfg.DeviceID = uuid.NewString()
	}
	if cfg.IdleTimeoutMinutes <= 0 {
		cfg.IdleTimeoutMinutes = 15
	}
	return cfg, nil
}

func (s *LocalStore) SaveConfig(cfg ClientConfig) error {
	b, err := json.Marshal(cfg)
	if err != nil {
		return err
	}
	_, err = s.db.Exec(`
		INSERT INTO kv (key, val) VALUES ('client_config', ?)
		ON CONFLICT(key) DO UPDATE SET val = excluded.val
	`, string(b))
	return err
}

func (s *LocalStore) AddBGUsage(dayDate string, deltaSec int64) (int64, error) {
	now := time.Now().UTC().Format(time.RFC3339Nano)
	_, err := s.db.Exec(`
		INSERT INTO bg_daily_usage (day_date, active_sec, synced, updated_at)
		VALUES (?, ?, 0, ?)
		ON CONFLICT(day_date) DO UPDATE SET
			active_sec = bg_daily_usage.active_sec + excluded.active_sec,
			synced = 0,
			updated_at = excluded.updated_at
	`, dayDate, deltaSec, now)
	if err != nil {
		return 0, err
	}
	return s.GetBGUsage(dayDate)
}

func (s *LocalStore) GetBGUsage(dayDate string) (int64, error) {
	var sec int64
	err := s.db.QueryRow(`SELECT active_sec FROM bg_daily_usage WHERE day_date = ?`, dayDate).Scan(&sec)
	if err == sql.ErrNoRows {
		return 0, nil
	}
	return sec, err
}

func (s *LocalStore) SaveOfflineStudyEvent(ev model.Event, segs []model.EventSegment) error {
	var closedStr *string
	if ev.ClosedAt != nil {
		v := ev.ClosedAt.UTC().Format(time.RFC3339Nano)
		closedStr = &v
	}
	_, err := s.db.Exec(`
		INSERT OR REPLACE INTO offline_events (id, day_date, study_title, total_study_sec, status, created_at, closed_at, synced)
		VALUES (?, ?, ?, ?, ?, ?, ?, 0)
	`, ev.ID, ev.DayDate, ev.StudyTitle, ev.TotalStudySec, string(ev.Status), ev.CreatedAt.UTC().Format(time.RFC3339Nano), closedStr)
	if err != nil {
		return err
	}
	for _, seg := range segs {
		var endStr *string
		if seg.EndAt != nil {
			v := seg.EndAt.UTC().Format(time.RFC3339Nano)
			endStr = &v
		}
		_, err := s.db.Exec(`
			INSERT OR REPLACE INTO offline_segments (id, event_id, device_id, phase, start_at, end_at, duration_sec, stop_reason, synced)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)
		`, seg.ID, seg.EventID, seg.DeviceID, string(seg.Phase), seg.StartAt.UTC().Format(time.RFC3339Nano), endStr, seg.DurationSec, string(seg.StopReason))
		if err != nil {
			return err
		}
	}
	return nil
}

func (s *LocalStore) ListUnsyncedOfflineData(deviceID string) ([]model.Event, []model.EventSegment, []model.DeviceDailyUsage, error) {
	var events []model.Event
	rows, err := s.db.Query(`
		SELECT id, day_date, study_title, total_study_sec, status, created_at, closed_at
		FROM offline_events WHERE synced = 0
	`)
	if err != nil {
		return nil, nil, nil, err
	}
	for rows.Next() {
		var ev model.Event
		var status, createdStr string
		var closedStr sql.NullString
		if err := rows.Scan(&ev.ID, &ev.DayDate, &ev.StudyTitle, &ev.TotalStudySec, &status, &createdStr, &closedStr); err != nil {
			rows.Close()
			return nil, nil, nil, err
		}
		ev.Status = model.EventStatus(status)
		ev.CreatedOffline = true
		ev.CloseTrigger = model.CloseOfflineStudyFinish
		ev.CreatedAt, _ = time.Parse(time.RFC3339Nano, createdStr)
		if closedStr.Valid && closedStr.String != "" {
			t, _ := time.Parse(time.RFC3339Nano, closedStr.String)
			ev.ClosedAt = &t
		}
		events = append(events, ev)
	}
	rows.Close()

	var segs []model.EventSegment
	srows, err := s.db.Query(`
		SELECT id, event_id, device_id, phase, start_at, end_at, duration_sec, stop_reason
		FROM offline_segments WHERE synced = 0
	`)
	if err != nil {
		return nil, nil, nil, err
	}
	for srows.Next() {
		var seg model.EventSegment
		var phase, startStr, reason string
		var endStr sql.NullString
		if err := srows.Scan(&seg.ID, &seg.EventID, &seg.DeviceID, &phase, &startStr, &endStr, &seg.DurationSec, &reason); err != nil {
			srows.Close()
			return nil, nil, nil, err
		}
		seg.Phase = model.Phase(phase)
		seg.StartAt, _ = time.Parse(time.RFC3339Nano, startStr)
		if endStr.Valid && endStr.String != "" {
			t, _ := time.Parse(time.RFC3339Nano, endStr.String)
			seg.EndAt = &t
		}
		seg.StopReason = model.StopReason(reason)
		segs = append(segs, seg)
	}
	srows.Close()

	var usages []model.DeviceDailyUsage
	urows, err := s.db.Query(`
		SELECT day_date, active_sec, updated_at FROM bg_daily_usage WHERE synced = 0
	`)
	if err != nil {
		return nil, nil, nil, err
	}
	for urows.Next() {
		var u model.DeviceDailyUsage
		var updatedStr string
		if err := urows.Scan(&u.DayDate, &u.ActiveSec, &updatedStr); err != nil {
			urows.Close()
			return nil, nil, nil, err
		}
		u.DeviceID = deviceID
		u.Source = model.SourceDesktopBGProbe
		u.UpdatedAt, _ = time.Parse(time.RFC3339Nano, updatedStr)
		usages = append(usages, u)
	}
	urows.Close()

	return events, segs, usages, nil
}

func (s *LocalStore) MarkOfflineSynced(eventIDs, segIDs, usageDays []string) error {
	for _, id := range eventIDs {
		_, _ = s.db.Exec(`UPDATE offline_events SET synced = 1 WHERE id = ?`, id)
	}
	for _, id := range segIDs {
		_, _ = s.db.Exec(`UPDATE offline_segments SET synced = 1 WHERE id = ?`, id)
	}
	for _, d := range usageDays {
		_, _ = s.db.Exec(`UPDATE bg_daily_usage SET synced = 1 WHERE day_date = ?`, d)
	}
	return nil
}

func (s *LocalStore) PendingSyncCount() int {
	var c1, c2 int
	_ = s.db.QueryRow(`SELECT COUNT(*) FROM offline_events WHERE synced = 0`).Scan(&c1)
	_ = s.db.QueryRow(`SELECT COUNT(*) FROM bg_daily_usage WHERE synced = 0`).Scan(&c2)
	return c1 + c2
}
