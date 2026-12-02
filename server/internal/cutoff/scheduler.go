package cutoff

import (
	"context"
	"log"
	"time"

	"time-friend/server/internal/coordinator"
	"time-friend/server/internal/storage"
	"time-friend/shared/model"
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
	// Also run heartbeat watchdog every 15s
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
			cfg = model.DefaultSettings()
		}
		now := time.Now().In(s.store.Location())
		next := model.NextCutoffAfter(now, cfg.CutoffHour, cfg.CutoffMinute, s.store.Location())
		wait := time.Until(next)
		if wait < time.Second {
			wait = time.Second
		}
		log.Printf("[cutoff] next strict daily cutoff scheduled at %s (in %s)", next.Format(time.RFC3339), wait.Round(time.Second))

		timer := time.NewTimer(wait)
		select {
		case <-ctx.Done():
			timer.Stop()
			return
		case <-s.reload:
			timer.Stop()
			continue
		case <-timer.C:
			log.Printf("[cutoff] executing strict daily cutoff at %s", next.Format(time.RFC3339))
			if err := s.coord.HardCutoff(next); err != nil {
				log.Printf("[cutoff] error during HardCutoff: %v", err)
			}
			// Sleep briefly so NextCutoffAfter advances to the next day
			time.Sleep(2 * time.Second)
		}
	}
}
