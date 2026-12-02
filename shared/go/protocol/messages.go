package protocol

import (
	"encoding/json"
	"time"

	"time-friend/shared/model"
)

// WebSocket message type constants
const (
	// Client -> Server
	MsgRegisterDevice = "register_device"
	MsgStartEvent     = "start_event"
	MsgRelayEvent     = "relay_event"
	MsgPauseEvent     = "pause_event"
	MsgFinishEvent    = "finish_event"
	MsgHeartbeat      = "heartbeat"

	// Server -> Client
	MsgStateSnapshot  = "state_snapshot"
	MsgPreempted      = "preempted"
	MsgDayCutoffReset = "day_cutoff_reset"
	MsgError          = "error"
)

type WSMessage struct {
	Type    string          `json:"type"`
	Payload json.RawMessage `json:"payload,omitempty"`
}

func NewWSMessage(msgType string, payload any) (WSMessage, error) {
	var raw json.RawMessage
	if payload != nil {
		b, err := json.Marshal(payload)
		if err != nil {
			return WSMessage{}, err
		}
		raw = b
	}
	return WSMessage{Type: msgType, Payload: raw}, nil
}

type RegisterDevicePayload struct {
	Device model.Device `json:"device"`
}

type StartEventPayload struct {
	DeviceID   string      `json:"device_id"`
	Phase      model.Phase `json:"phase"`
	GameTitle  string      `json:"game_title,omitempty"`
	StudyTitle string      `json:"study_title,omitempty"`
}

type RelayEventPayload struct {
	DeviceID   string      `json:"device_id"`
	EventID    string      `json:"event_id"`
	Phase      model.Phase `json:"phase"`
	GameTitle  string      `json:"game_title,omitempty"`
	StudyTitle string      `json:"study_title,omitempty"`
}

type PauseEventPayload struct {
	DeviceID       string           `json:"device_id"`
	EventID        string           `json:"event_id"`
	Reason         model.StopReason `json:"reason"`
	EffectiveEndAt *time.Time       `json:"effective_end_at,omitempty"`
}

type FinishEventPayload struct {
	DeviceID string `json:"device_id"`
	EventID  string `json:"event_id"`
}

type HeartbeatPayload struct {
	DeviceID        string    `json:"device_id"`
	ActiveSegmentID string    `json:"active_segment_id,omitempty"`
	Timestamp       time.Time `json:"timestamp"`
}

type StateSnapshotPayload struct {
	ServerTime     time.Time           `json:"server_time"`
	TodayDate      string              `json:"today_date"`
	Settings       model.AppSettings   `json:"settings"`
	ActiveEvent    *model.Event        `json:"active_event"`
	ActiveSegment  *model.EventSegment `json:"active_segment"`
	ActiveDeviceID string              `json:"active_device_id"`
	TodayEvents    []model.Event       `json:"today_events"`
	Devices        []model.Device      `json:"devices"`
	RecentGames    []string            `json:"recent_games"`
	RecentStudies  []string            `json:"recent_studies"`
}

type PreemptedPayload struct {
	ByDeviceID   string `json:"by_device_id"`
	ByDeviceName string `json:"by_device_name"`
	EventID      string `json:"event_id"`
}

type DayCutoffResetPayload struct {
	SettledDay   string       `json:"settled_day"`
	NewDay       string       `json:"new_day"`
	SettledEvent *model.Event `json:"settled_event,omitempty"`
}

type ErrorPayload struct {
	Code    string `json:"code"`
	Message string `json:"message"`
}

// REST DTOs

type OfflineSyncRequest struct {
	Device      model.Device             `json:"device"`
	Events      []model.Event            `json:"events"`
	Segments    []model.EventSegment     `json:"segments"`
	DailyUsages []model.DeviceDailyUsage `json:"daily_usages"`
}

type OfflineSyncResponse struct {
	SyncedEvents   int `json:"synced_events"`
	SyncedSegments int `json:"synced_segments"`
	SyncedUsages   int `json:"synced_usages"`
}

type BGUsageReportRequest struct {
	DeviceID  string       `json:"device_id"`
	Device    model.Device `json:"device"`
	DayDate   string       `json:"day_date"`
	ActiveSec int64        `json:"active_sec"`
}

type IPhoneScreenTimeRequest struct {
	Text            string `json:"text"`
	DeviceName      string `json:"device_name,omitempty"`
	DayDateOverride string `json:"day_date_override,omitempty"`
}

type IPhoneScreenTimeResponse struct {
	DayDate     string `json:"day_date"`
	ActiveSec   int64  `json:"active_sec"`
	ParsedLabel string `json:"parsed_label"`
}

type EventWithSegments struct {
	Event    model.Event          `json:"event"`
	Segments []model.EventSegment `json:"segments"`
}

type DailyReportResponse struct {
	Day      model.LogicalDay         `json:"day"`
	Usages   []model.DeviceDailyUsage `json:"usages"`
	Events   []EventWithSegments      `json:"events"`
	Settings model.AppSettings        `json:"settings"`
}

type CalendarDaySummary struct {
	DayDate           string `json:"day_date"`
	SuccessEventCount int    `json:"success_event_count"`
	FailedEventCount  int    `json:"failed_event_count"`
	TotalStudySec     int64  `json:"total_study_sec"`
	TotalGameSec      int64  `json:"total_game_sec"`
	TotalDeviceSec    int64  `json:"total_device_sec"`
}
