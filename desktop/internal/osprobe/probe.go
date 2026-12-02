package osprobe

import "time"

// Probe abstracts Windows 11 and macOS system-level activity, audio/video playback,
// lock screen, mouse click-through, and login auto-start APIs.
type Probe interface {
	// IdleDuration returns time elapsed since the last keyboard, mouse, or gamepad input.
	IdleDuration() time.Duration
	// IsMediaActive returns true if audio is actively playing or a video player is preventing display sleep.
	IsMediaActive() bool
	// IsSessionLocked returns true if the desktop session is locked / sleeping.
	IsSessionLocked() bool
	// SetClickThrough enables or disables mouse click-through on the native window handle.
	SetClickThrough(nativeHandle uintptr, enabled bool) error
	// SetAutoStart registers or removes the app from OS login startup items.
	SetAutoStart(appName, exePath string, enabled bool) error
}
