//go:build windows

package osprobe

import (
	"fmt"
	"sync"
	"syscall"
	"time"
	"unsafe"

	"golang.org/x/sys/windows/registry"
)

var (
	user32   = syscall.NewLazyDLL("user32.dll")
	kernel32 = syscall.NewLazyDLL("kernel32.dll")
	powrprof = syscall.NewLazyDLL("powrprof.dll")

	procGetLastInputInfo       = user32.NewProc("GetLastInputInfo")
	procGetTickCount64         = kernel32.NewProc("GetTickCount64")
	procOpenInputDesktop       = user32.NewProc("OpenInputDesktop")
	procCloseDesktop           = user32.NewProc("CloseDesktop")
	procGetWindowLongPtrW      = user32.NewProc("GetWindowLongPtrW")
	procSetWindowLongPtrW      = user32.NewProc("SetWindowLongPtrW")
	procCallNtPowerInformation = powrprof.NewProc("CallNtPowerInformation")
)

const (
	desktopSwitchDesktop = 0x0100
	gwlExStyle           = -20
	wsExLayered          = 0x00080000
	wsExTransparent      = 0x00000020

	systemExecutionState = 16
	esSystemRequired     = 0x00000001
	esDisplayRequired    = 0x00000002
)

type lastInputInfo struct {
	cbSize uint32
	dwTime uint32
}

type xinputGamepad struct {
	wButtons      uint16
	bLeftTrigger  uint8
	bRightTrigger uint8
	sThumbLX      int16
	sThumbLY      int16
	sThumbRX      int16
	sThumbRY      int16
}

type xinputState struct {
	dwPacketNumber uint32
	gamepad        xinputGamepad
}

type windowsProbe struct {
	mu               sync.Mutex
	xinputGetState   *syscall.LazyProc
	lastPackets      [4]uint32
	lastGamepadInput time.Time
}

func New() Probe {
	p := &windowsProbe{}
	// Load xinput1_4.dll (standard on Win11), fallback to xinput9_1_0.dll
	dll := syscall.NewLazyDLL("xinput1_4.dll")
	if err := dll.Load(); err != nil {
		dll = syscall.NewLazyDLL("xinput9_1_0.dll")
	}
	if err := dll.Load(); err == nil {
		p.xinputGetState = dll.NewProc("XInputGetState")
	}
	return p
}

func (p *windowsProbe) IdleDuration() time.Duration {
	kbMouseIdle := p.keyboardMouseIdle()
	gamepadIdle := p.pollGamepadIdle()
	if gamepadIdle >= 0 && gamepadIdle < kbMouseIdle {
		return gamepadIdle
	}
	return kbMouseIdle
}

func (p *windowsProbe) keyboardMouseIdle() time.Duration {
	var lii lastInputInfo
	lii.cbSize = uint32(unsafe.Sizeof(lii))
	r, _, _ := procGetLastInputInfo.Call(uintptr(unsafe.Pointer(&lii)))
	if r == 0 {
		return 0
	}
	tick64, _, _ := procGetTickCount64.Call()
	// dwTime is 32-bit tick count; compute wrap-safe delta against lower 32 bits of tick64
	elapsedMs := uint32(tick64) - lii.dwTime
	return time.Duration(elapsedMs) * time.Millisecond
}

func (p *windowsProbe) pollGamepadIdle() time.Duration {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.xinputGetState == nil {
		return -1
	}
	now := time.Now()
	anyConnected := false
	for idx := uintptr(0); idx < 4; idx++ {
		var st xinputState
		ret, _, _ := p.xinputGetState.Call(idx, uintptr(unsafe.Pointer(&st)))
		if ret == 0 { // ERROR_SUCCESS
			anyConnected = true
			if st.dwPacketNumber != p.lastPackets[idx] {
				p.lastPackets[idx] = st.dwPacketNumber
				p.lastGamepadInput = now
			}
		}
	}
	if !anyConnected || p.lastGamepadInput.IsZero() {
		return -1
	}
	return now.Sub(p.lastGamepadInput)
}

func (p *windowsProbe) IsMediaActive() bool {
	// Query Windows SystemExecutionState: active video players set ES_DISPLAY_REQUIRED,
	// active audio playback streams set ES_SYSTEM_REQUIRED.
	var state uint32
	status, _, _ := procCallNtPowerInformation.Call(
		uintptr(systemExecutionState),
		0,
		0,
		uintptr(unsafe.Pointer(&state)),
		uintptr(unsafe.Sizeof(state)),
	)
	if status != 0 {
		return false
	}
	return (state & (esDisplayRequired | esSystemRequired)) != 0
}

func (p *windowsProbe) IsSessionLocked() bool {
	hDesk, _, _ := procOpenInputDesktop.Call(0, 0, uintptr(desktopSwitchDesktop))
	if hDesk == 0 {
		return true
	}
	_, _, _ = procCloseDesktop.Call(hDesk)
	return false
}

func (p *windowsProbe) SetClickThrough(nativeHandle uintptr, enabled bool) error {
	if nativeHandle == 0 {
		return fmt.Errorf("invalid window handle")
	}
	idx := gwlExStyle
	exStyle, _, _ := procGetWindowLongPtrW.Call(nativeHandle, uintptr(idx))
	if enabled {
		exStyle |= wsExLayered | wsExTransparent
	} else {
		exStyle &^= wsExTransparent
	}
	_, _, _ = procSetWindowLongPtrW.Call(nativeHandle, uintptr(idx), exStyle)
	return nil
}

func (p *windowsProbe) SetAutoStart(appName, exePath string, enabled bool) error {
	k, _, err := registry.CreateKey(
		registry.CURRENT_USER,
		`Software\Microsoft\Windows\CurrentVersion\Run`,
		registry.SET_VALUE,
	)
	if err != nil {
		return err
	}
	defer k.Close()

	if enabled {
		return k.SetStringValue(appName, fmt.Sprintf(`"%s"`, exePath))
	}
	err = k.DeleteValue(appName)
	if err == registry.ErrNotExist {
		return nil
	}
	return err
}
