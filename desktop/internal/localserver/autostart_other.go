//go:build !windows && !darwin

package localserver

func ConfigureServerAutoStart(enabled bool) error { return nil }
