package model

import "time"

type OSType string

const (
	OSWindows OSType = "windows"
	OSMacOS   OSType = "macos"
	OSIOS     OSType = "ios"
)

type Phase string

const (
	PhaseStudy Phase = "STUDY"
	PhaseGame  Phase = "GAME"
)

type EventStatus string

const (
	StatusRunning     EventStatus = "RUNNING"
	StatusPausedRelay EventStatus = "PAUSED_RELAY"
	StatusSuccess     EventStatus = "SUCCESS"
	StatusFailed      EventStatus = "FAILED"
)

type CloseTrigger string

const (
	CloseUserFinish         CloseTrigger = "USER_FINISH"
	CloseNextEvent          CloseTrigger = "NEXT_EVENT"
	CloseHardCutoff         CloseTrigger = "HARD_CUTOFF"
	CloseOfflineStudyFinish CloseTrigger = "OFFLINE_STUDY_FINISH"
)

type StopReason string

const (
	StopManualPause      StopReason = "MANUAL_PAUSE"
	StopRelaySwitch      StopReason = "RELAY_SWITCH"
	StopPreempted        StopReason = "PREEMPTED"
	StopIdleTimeout      StopReason = "IDLE_TIMEOUT"
	StopUserFinish       StopReason = "USER_FINISH"
	StopHardCutoff       StopReason = "HARD_CUTOFF"
	StopHeartbeatTimeout StopReason = "HEARTBEAT_TIMEOUT"
)

type UsageSource string

const (
	SourceDesktopBGProbe UsageSource = "DESKTOP_BG_PROBE"
	SourceIOSShortcut    UsageSource = "IOS_SHORTCUT"
	SourceMacKnowledgeC  UsageSource = "MAC_KNOWLEDGEC"
)

type Device struct {
	ID                   string    `json:"id"`
	Name                 string    `json:"name"`
	OSType               OSType    `json:"os_type"`
	DefaultPhase         Phase     `json:"default_phase"`
	StudyOnlyWhenOffline bool      `json:"study_only_when_offline"`
	LastSeenAt           time.Time `json:"last_seen_at"`
}

type LogicalDay struct {
	DayDate           string    `json:"day_date"`
	StartAt           time.Time `json:"start_at"`
	EndAt             time.Time `json:"end_at"`
	IsSettled         bool      `json:"is_settled"`
	SuccessEventCount int       `json:"success_event_count"`
	FailedEventCount  int       `json:"failed_event_count"`
}

type DeviceDailyUsage struct {
	ID         string      `json:"id"`
	DayDate    string      `json:"day_date"`
	DeviceID   string      `json:"device_id"`
	DeviceName string      `json:"device_name,omitempty"`
	OSType     OSType      `json:"os_type,omitempty"`
	ActiveSec  int64       `json:"active_sec"`
	Source     UsageSource `json:"source"`
	RawPayload string      `json:"raw_payload,omitempty"`
	UpdatedAt  time.Time   `json:"updated_at"`
}

type Event struct {
	ID             string       `json:"id"`
	DayDate        string       `json:"day_date"`
	GameTitle      string       `json:"game_title"`
	StudyTitle     string       `json:"study_title"`
	TotalGameSec   int64        `json:"total_game_sec"`
	TotalStudySec  int64        `json:"total_study_sec"`
	Status         EventStatus  `json:"status"`
	CloseTrigger   CloseTrigger `json:"close_trigger,omitempty"`
	CreatedOffline bool         `json:"created_offline"`
	CreatedAt      time.Time    `json:"created_at"`
	ClosedAt       *time.Time   `json:"closed_at,omitempty"`
}

type EventSegment struct {
	ID          string     `json:"id"`
	EventID     string     `json:"event_id"`
	DeviceID    string     `json:"device_id"`
	DeviceName  string     `json:"device_name,omitempty"`
	Phase       Phase      `json:"phase"`
	StartAt     time.Time  `json:"start_at"`
	EndAt       *time.Time `json:"end_at,omitempty"`
	DurationSec int64      `json:"duration_sec"`
	StopReason  StopReason `json:"stop_reason,omitempty"`
	Synced      bool       `json:"synced"`
}

type AppSettings struct {
	CutoffHour         int `json:"cutoff_hour"`
	CutoffMinute       int `json:"cutoff_minute"`
	IdleTimeoutMinutes int `json:"idle_timeout_minutes"`
}

func DefaultSettings() AppSettings {
	return AppSettings{
		CutoffHour:         0,
		CutoffMinute:       0,
		IdleTimeoutMinutes: 15,
	}
}
