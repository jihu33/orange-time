package appservice

import (
	"net/url"
	"strings"

	"orange-time/desktop/internal/engine"
	"orange-time/desktop/internal/localstore"
	"orange-time/shared/model"
	"orange-time/shared/protocol"
)

// TimerService is bound directly to the Wails v3 React frontend.
type TimerService struct {
	eng             *engine.Engine
	setClickThrough func(bool) error
	setCompact      func(bool)
	openDashboard   func(string)
}

func New(eng *engine.Engine, setClickThrough func(bool) error, setCompact func(bool), openDashboard func(string)) *TimerService {
	return &TimerService{
		eng:             eng,
		setClickThrough: setClickThrough,
		setCompact:      setCompact,
		openDashboard:   openDashboard,
	}
}

func (s *TimerService) GetViewState() engine.ViewState {
	return s.eng.ViewState()
}

func (s *TimerService) StartEvent(phase string, gameTitle, studyTitle string) error {
	return s.eng.StartEvent(model.Phase(phase), gameTitle, studyTitle)
}

func (s *TimerService) RelayEvent(eventID, phase, gameTitle, studyTitle string) error {
	return s.eng.RelayEvent(eventID, model.Phase(phase), gameTitle, studyTitle)
}

func (s *TimerService) PauseEvent() error {
	return s.eng.PauseEvent(model.StopManualPause, nil)
}

func (s *TimerService) FinishEvent() error {
	return s.eng.FinishEvent()
}

func (s *TimerService) UpdateConfig(cfg localstore.ClientConfig) error {
	return s.eng.UpdateConfig(cfg)
}

func (s *TimerService) CompleteOnboarding(autoStart bool, allowLAN bool, port string) error {
	return s.eng.CompleteOnboarding(autoStart, allowLAN, port)
}

func (s *TimerService) SetClickThrough(enabled bool) error {
	if s.setClickThrough != nil {
		if err := s.setClickThrough(enabled); err != nil {
			return err
		}
	}
	s.eng.SetClickThroughState(enabled)
	return nil
}

func (s *TimerService) SetCompactMode(compact bool) {
	if s.setCompact != nil {
		s.setCompact(compact)
	}
}

func (s *TimerService) CheckServerStatus(serverURL, apiToken string) engine.ServerStatusResult {
	return s.eng.CheckServerStatus(serverURL, apiToken)
}

func (s *TimerService) ClearNotice() {
	s.eng.ClearNotice()
}

func (s *TimerService) ForceSyncNow() (protocol.OfflineSyncResponse, error) {
	return s.eng.SyncOfflineNow()
}

func (s *TimerService) OpenDashboard() {
	if s.openDashboard == nil {
		return
	}
	cfg := s.eng.ViewState().Config
	target := strings.TrimRight(strings.TrimSpace(cfg.ServerURL), "/")
	if target == "" {
		return
	}
	if tok := strings.TrimSpace(cfg.APIToken); tok != "" {
		target += "/?token=" + url.QueryEscape(tok)
	}
	s.openDashboard(target)
}
