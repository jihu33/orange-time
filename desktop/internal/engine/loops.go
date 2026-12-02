package engine

import (
	"context"
	"fmt"
	"log/slog"
	"time"

	"orange-time/shared/model"
	"orange-time/shared/protocol"
)

// Track A: Background passive active device time tracker (ticks every 10s, reports every 60s)
func (e *Engine) bgTrackerLoop(ctx context.Context) {
	tick := time.NewTicker(10 * time.Second)
	defer tick.Stop()
	reportCounter := 0

	for {
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
			locked := e.probe.IsSessionLocked()
			idle := e.probe.IdleDuration()
			media := e.probe.IsMediaActive()

			e.mu.Lock()
			today := model.LogicalDayDate(e.now(), e.cfg.CutoffHour, e.cfg.CutoffMinute, time.Local)
			if !locked && (idle < 5*time.Minute || media) {
				if sec, err := e.store.AddBGUsage(today, 10); err == nil {
					e.todayBGSec = sec
				}
			} else {
				if sec, err := e.store.GetBGUsage(today); err == nil {
					e.todayBGSec = sec
				}
			}
			connected := e.connected
			secNow := e.todayBGSec
			cfg := e.cfg
			e.mu.Unlock()

			reportCounter++
			if reportCounter >= 6 {
				reportCounter = 0
				if connected {
					go e.reportBGUsage(ctx, cfg, today, secNow)
				}
			}
		}
	}
}

// Watchdog loop: sends heartbeats when online, enforces 15~20m idle auto-pause, and enforces offline daily cutoff.
func (e *Engine) watchdogLoop(ctx context.Context) {
	tick := time.NewTicker(5 * time.Second)
	defer tick.Stop()
	hbTicks := 0

	for {
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
			hbTicks++
			e.mu.Lock()
			idleLimit := time.Duration(e.cfg.IdleTimeoutMinutes) * time.Minute
			if idleLimit < time.Minute {
				idleLimit = 15 * time.Minute
			}

			if hbTicks >= 3 && e.connected {
				hbTicks = 0
				var segID string
				if e.serverSnap != nil && e.serverSnap.ActiveSegment != nil && e.serverSnap.ActiveDeviceID == e.cfg.DeviceID {
					segID = e.serverSnap.ActiveSegment.ID
				}
				if err := e.sendWSLocked(protocol.MsgHeartbeat, protocol.HeartbeatPayload{
					DeviceID:        e.cfg.DeviceID,
					ActiveSegmentID: segID,
					Timestamp:       e.now().UTC(),
				}); err != nil {
					slog.Warn("send heartbeat failed", "err", err)
				}
			}

			isRunningHere := false
			if e.connected && e.serverSnap != nil && e.serverSnap.ActiveSegment != nil && e.serverSnap.ActiveDeviceID == e.cfg.DeviceID {
				isRunningHere = true
			} else if !e.connected && e.offlineSeg != nil {
				isRunningHere = true
			}

			if !e.connected && e.offlineEvent != nil {
				now := e.now()
				curDay := model.LogicalDayDate(now, e.cfg.CutoffHour, e.cfg.CutoffMinute, time.Local)
				if curDay != e.offlineEvent.DayDate {
					_, cutoffEnd, err := model.LogicalDayBounds(e.offlineEvent.DayDate, e.cfg.CutoffHour, e.cfg.CutoffMinute, time.Local)
					if err == nil {
						e.finishOfflineEventLocked(cutoffEnd.UTC(), model.CloseHardCutoff, model.StopHardCutoff)
						e.lastNotice = "已到达作息分界点，昨日离线学习事件已自动完结归档"
						e.notifyLocked()
					}
				}
			}
			e.mu.Unlock()

			if isRunningHere {
				idle := e.probe.IdleDuration()
				media := e.probe.IsMediaActive()
				if idle >= idleLimit && !media {
					effectiveEnd := e.now().UTC().Add(-idle)
					slog.Info("idle timeout auto-pause triggered", "idle", idle.Round(time.Second).String(), "limit", idleLimit.String())
					if err := e.PauseEvent(model.StopIdleTimeout, &effectiveEnd); err != nil {
						slog.Warn("idle auto-pause failed", "err", err)
					}
					e.mu.Lock()
					e.lastNotice = fmt.Sprintf("检测到连续 %d 分钟无操作且无音视频播放，已自动暂停并扣除挂机时长", int(idleLimit.Minutes()))
					e.notifyLocked()
					e.mu.Unlock()
				}
			}
		}
	}
}
