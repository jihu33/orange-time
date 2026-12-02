package engine

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/url"
	"strings"
	"time"

	"github.com/gorilla/websocket"

	"orange-time/shared/protocol"
)

func (e *Engine) wsLoop(ctx context.Context) {
	for {
		select {
		case <-ctx.Done():
			return
		default:
		}

		e.mu.Lock()
		cfg := e.cfg
		e.mu.Unlock()

		wsURL, err := buildWSURL(cfg.ServerURL, cfg.DeviceID, cfg.APIToken)
		if err != nil {
			select {
			case <-ctx.Done():
				return
			case <-time.After(5 * time.Second):
				continue
			}
		}

		dialer := websocket.Dialer{HandshakeTimeout: 5 * time.Second}
		conn, _, err := dialer.DialContext(ctx, wsURL, nil)
		if err != nil {
			e.mu.Lock()
			wasConnected := e.connected
			e.connected = false
			e.wsConn = nil
			if wasConnected {
				e.notifyLocked()
			}
			e.mu.Unlock()
			select {
			case <-ctx.Done():
				return
			case <-time.After(5 * time.Second):
				continue
			}
		}

		e.mu.Lock()
		e.wsConn = conn
		e.connected = true
		if err := e.sendWSLocked(protocol.MsgRegisterDevice, protocol.RegisterDevicePayload{
			Device: cfg.ToModelDevice(),
		}); err != nil {
			slog.Warn("register device ws message failed", "err", err)
		}
		e.notifyLocked()
		e.mu.Unlock()

		go func() {
			if _, err := e.syncOfflineWithContext(ctx); err != nil {
				slog.Warn("auto sync offline data failed", "err", err)
			}
		}()

		for {
			_, data, err := conn.ReadMessage()
			if err != nil {
				break
			}
			e.handleServerMessage(data)
		}

		_ = conn.Close()
		e.mu.Lock()
		e.connected = false
		e.wsConn = nil
		e.notifyLocked()
		e.mu.Unlock()

		select {
		case <-ctx.Done():
			return
		case <-time.After(3 * time.Second):
		}
	}
}

func (e *Engine) handleServerMessage(raw []byte) {
	var msg protocol.WSMessage
	if err := json.Unmarshal(raw, &msg); err != nil {
		slog.Warn("decode server ws message failed", "err", err)
		return
	}
	e.mu.Lock()
	defer e.mu.Unlock()

	switch msg.Type {
	case protocol.MsgStateSnapshot:
		var snap protocol.StateSnapshotPayload
		if err := json.Unmarshal(msg.Payload, &snap); err == nil {
			e.serverSnap = &snap
			if !snap.ServerTime.IsZero() {
				e.serverOffsetMs = snap.ServerTime.Sub(e.now().UTC()).Milliseconds()
			}
			if snap.Settings.IdleTimeoutMinutes > 0 {
				e.cfg.CutoffHour = snap.Settings.CutoffHour
				e.cfg.CutoffMinute = snap.Settings.CutoffMinute
				e.cfg.IdleTimeoutMinutes = snap.Settings.IdleTimeoutMinutes
				if err := e.store.SaveConfig(e.cfg); err != nil {
					slog.Warn("persist synced server settings failed", "err", err)
				}
			}
			e.notifyLocked()
		}
	case protocol.MsgPreempted:
		var p protocol.PreemptedPayload
		if err := json.Unmarshal(msg.Payload, &p); err == nil {
			e.lastNotice = fmt.Sprintf("计时已被「%s」手动接管", p.ByDeviceName)
			e.notifyLocked()
		}
	case protocol.MsgDayCutoffReset:
		var p protocol.DayCutoffResetPayload
		if err := json.Unmarshal(msg.Payload, &p); err == nil {
			e.lastNotice = fmt.Sprintf("已到达作息分界点，%s 已严格结算，开启 %s", p.SettledDay, p.NewDay)
			e.notifyLocked()
		}
	case protocol.MsgError:
		var p protocol.ErrorPayload
		if err := json.Unmarshal(msg.Payload, &p); err == nil {
			e.lastNotice = "提示：" + p.Message
			e.notifyLocked()
		}
	}
}

func (e *Engine) sendWSLocked(msgType string, payload any) error {
	if e.wsConn == nil {
		return fmt.Errorf("not connected to server")
	}
	msg, err := protocol.NewWSMessage(msgType, payload)
	if err != nil {
		return err
	}
	e.wsSendMu.Lock()
	defer e.wsSendMu.Unlock()
	_ = e.wsConn.SetWriteDeadline(time.Now().Add(5 * time.Second))
	return e.wsConn.WriteJSON(msg)
}

func buildWSURL(serverURL, deviceID, token string) (string, error) {
	u, err := url.Parse(strings.TrimSpace(serverURL))
	if err != nil {
		return "", err
	}
	switch u.Scheme {
	case "https":
		u.Scheme = "wss"
	case "http", "":
		u.Scheme = "ws"
	}
	u.Path = strings.TrimRight(u.Path, "/") + "/ws"
	q := u.Query()
	q.Set("device_id", deviceID)
	if token != "" {
		q.Set("token", token)
	}
	u.RawQuery = q.Encode()
	return u.String(), nil
}
