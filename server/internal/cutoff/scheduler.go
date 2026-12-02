package cutoff

import (
	"context"
	"log/slog"
	"time"

	"orange-time/server/internal/coordinator"
	"orange-time/server/internal/storage"
	"orange-time/shared/model"
)

// Scheduler triggers strict daily cutoff at the configured hour:minute.
type Scheduler struct {
	store  *storage.Store
	coord  *coordinator.Coordinator
	reload chan struct{}
}

func NewScheduler(store *storage.Store, coord *coordinator.Coordinator) *Scheduler {
	return &Scheduler{
		store:  store,
		coord:  coord,
		reload: make(chan struct{}, 1),
	}
}

func (s *Scheduler) Reload() {
	select {
	case s.reload <- struct{}{}:
	default:
	}
}

func (s *Scheduler) Run(ctx context.Context) {
	hbTicker := time.NewTicker(15 * time.Second)
	defer hbTicker.Stop()

	go func() {
		for {
			select {
			case <-ctx.Done():
				return
			case <-hbTicker.C:
				s.coord.CheckHeartbeatTimeout(90 * time.Second)
			}
		}
	}()

	for {
		cfg, err := s.store.GetSettings()
		if err != nil {
			slog.Warn("cutoff scheduler failed to read settings, using defaults", "err", err)
			cfg = model.DefaultSettings()
		}
		now := time.Now().In(s.store.Location())
		next := model.NextCutoffAfter(now, cfg.CutoffHour, cfg.CutoffMinute, s.store.Location())
		wait := time.Until(next)
		if wait < time.Second {
			wait = time.Second
		}
		slog.Info("next strict daily cutoff scheduled", "at", next.Format(time.RFC3339), "in", wait.Round(time.Second).String())

		timer := time.NewTimer(wait)
		select {
		case <-ctx.Done():
			timer.Stop()
			return
		case <-s.reload:
			timer.Stop()
			continue
		case <-timer.C:
			slog.Info("executing strict daily cutoff", "at", next.Format(time.RFC3339))
			if err := s.coord.HardCutoff(next); err != nil {
				slog.Error("strict daily cutoff failed", "err", err)
			}
			// Advance past the cutoff instant before scheduling the next day
			select {
			case <-ctx.Done():
				return
			case <-time.After(2 * time.Second):
			}
		}
	}
}
