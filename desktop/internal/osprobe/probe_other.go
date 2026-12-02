//go:build !windows && !darwin

package osprobe

import "time"

type noopProbe struct{}

func New() Probe { return &noopProbe{} }

func (p *noopProbe) IdleDuration() time.Duration                  { return 0 }
func (p *noopProbe) IsMediaActive() bool                          { return false }
func (p *noopProbe) IsSessionLocked() bool                        { return false }
func (p *noopProbe) SetClickThrough(uintptr, bool) error          { return nil }
func (p *noopProbe) SetAutoStart(string, string, bool) error      { return nil }
