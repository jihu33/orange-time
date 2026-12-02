package engine

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"orange-time/desktop/internal/localstore"
	"orange-time/shared/protocol"
)

func (e *Engine) CheckServerStatus(serverURL, apiToken string) ServerStatusResult {
	base := strings.TrimRight(strings.TrimSpace(serverURL), "/")
	if base == "" {
		return ServerStatusResult{Message: "请先输入服务器地址"}
	}
	if !strings.HasPrefix(base, "http://") && !strings.HasPrefix(base, "https://") {
		base = "http://" + base
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	start := time.Now()
	healthReq, err := http.NewRequestWithContext(ctx, http.MethodGet, base+"/api/v1/health", nil)
	if err != nil {
		return ServerStatusResult{Message: fmt.Sprintf("无效的服务器地址：%v", err)}
	}
	healthResp, err := e.httpClient.Do(healthReq)
	if err != nil {
		return ServerStatusResult{Message: fmt.Sprintf("无法连接服务器：%v", err)}
	}
	_ = healthResp.Body.Close()
	latency := time.Since(start).Milliseconds()
	if healthResp.StatusCode != http.StatusOK {
		return ServerStatusResult{
			Reachable: true,
			LatencyMs: latency,
			Message:   fmt.Sprintf("服务器返回异常状态码 (%d)", healthResp.StatusCode),
		}
	}

	stateReq, err := http.NewRequestWithContext(ctx, http.MethodGet, base+"/api/v1/state", nil)
	if err != nil {
		return ServerStatusResult{Reachable: true, LatencyMs: latency, Message: err.Error()}
	}
	if tok := strings.TrimSpace(apiToken); tok != "" {
		stateReq.Header.Set("Authorization", "Bearer "+tok)
	}
	stateResp, err := e.httpClient.Do(stateReq)
	if err != nil {
		return ServerStatusResult{Reachable: true, LatencyMs: latency, Message: fmt.Sprintf("认证探测失败：%v", err)}
	}
	_ = stateResp.Body.Close()

	if stateResp.StatusCode == http.StatusUnauthorized {
		return ServerStatusResult{
			Reachable: true,
			AuthOK:    false,
			LatencyMs: latency,
			Message:   fmt.Sprintf("服务器在线 (%dms)，但 API Token 校验失败", latency),
		}
	}
	if stateResp.StatusCode != http.StatusOK {
		return ServerStatusResult{
			Reachable: true,
			LatencyMs: latency,
			Message:   fmt.Sprintf("接口返回异常 (%d)", stateResp.StatusCode),
		}
	}
	return ServerStatusResult{
		OK:        true,
		Reachable: true,
		AuthOK:    true,
		LatencyMs: latency,
		Message:   fmt.Sprintf("连接正常 · 认证通过 (%dms)", latency),
	}
}

func (e *Engine) reportBGUsage(ctx context.Context, cfg localstore.ClientConfig, dayDate string, activeSec int64) {
	reqBody := protocol.BGUsageReportRequest{
		DeviceID:  cfg.DeviceID,
		Device:    cfg.ToModelDevice(),
		DayDate:   dayDate,
		ActiveSec: activeSec,
	}
	b, err := json.Marshal(reqBody)
	if err != nil {
		return
	}
	endpoint := strings.TrimRight(cfg.ServerURL, "/") + "/api/v1/usage/bg"
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(b))
	if err != nil {
		return
	}
	req.Header.Set("Content-Type", "application/json")
	if cfg.APIToken != "" {
		req.Header.Set("Authorization", "Bearer "+cfg.APIToken)
	}
	resp, err := e.httpClient.Do(req)
	if err != nil {
		return
	}
	_ = resp.Body.Close()
	if resp.StatusCode == http.StatusOK {
		if err := e.store.MarkOfflineSynced(nil, nil, []string{dayDate}); err != nil {
			slog.Warn("mark bg usage synced failed", "day", dayDate, "err", err)
		}
	}
}

func (e *Engine) SyncOfflineNow() (protocol.OfflineSyncResponse, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	return e.syncOfflineWithContext(ctx)
}

func (e *Engine) syncOfflineWithContext(ctx context.Context) (protocol.OfflineSyncResponse, error) {
	e.mu.Lock()
	cfg := e.cfg
	e.mu.Unlock()

	events, segs, usages, err := e.store.ListUnsyncedOfflineData(cfg.DeviceID)
	if err != nil {
		return protocol.OfflineSyncResponse{}, err
	}
	if len(events) == 0 && len(segs) == 0 && len(usages) == 0 {
		return protocol.OfflineSyncResponse{}, nil
	}

	payload := protocol.OfflineSyncRequest{
		Device:      cfg.ToModelDevice(),
		Events:      events,
		Segments:    segs,
		DailyUsages: usages,
	}
	b, err := json.Marshal(payload)
	if err != nil {
		return protocol.OfflineSyncResponse{}, err
	}
	endpoint := strings.TrimRight(cfg.ServerURL, "/") + "/api/v1/sync/offline"
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(b))
	if err != nil {
		return protocol.OfflineSyncResponse{}, err
	}
	req.Header.Set("Content-Type", "application/json")
	if cfg.APIToken != "" {
		req.Header.Set("Authorization", "Bearer "+cfg.APIToken)
	}
	resp, err := e.httpClient.Do(req)
	if err != nil {
		return protocol.OfflineSyncResponse{}, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return protocol.OfflineSyncResponse{}, fmt.Errorf("sync http status %d", resp.StatusCode)
	}
	var out protocol.OfflineSyncResponse
	if err := json.NewDecoder(resp.Body).Decode(&out); err != nil {
		return protocol.OfflineSyncResponse{}, err
	}

	evIDs := make([]string, 0, len(events))
	for _, ev := range events {
		evIDs = append(evIDs, ev.ID)
	}
	segIDs := make([]string, 0, len(segs))
	for _, s := range segs {
		segIDs = append(segIDs, s.ID)
	}
	uDays := make([]string, 0, len(usages))
	for _, u := range usages {
		uDays = append(uDays, u.DayDate)
	}
	if err := e.store.MarkOfflineSynced(evIDs, segIDs, uDays); err != nil {
		slog.Warn("mark offline data synced failed", "err", err)
	}

	if out.SyncedEvents > 0 {
		e.mu.Lock()
		e.lastNotice = fmt.Sprintf("已自动同步 %d 条外出学习记录到服务器", out.SyncedEvents)
		e.notifyLocked()
		e.mu.Unlock()
	}
	return out, nil
}
