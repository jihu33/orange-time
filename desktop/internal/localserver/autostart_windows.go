//go:build windows

package localserver

import (
	"fmt"

	"golang.org/x/sys/windows/registry"
)

const winRunKey = `Software\Microsoft\Windows\CurrentVersion\Run`

// ConfigureServerAutoStart registers or removes the Windows Run key for the bundled local server.
func ConfigureServerAutoStart(enabled bool) error {
	k, _, err := registry.CreateKey(registry.CURRENT_USER, winRunKey, registry.SET_VALUE)
	if err != nil {
		return err
	}
	defer k.Close()

	if !enabled {
		err = k.DeleteValue("OrangeTimeServer")
		if err == registry.ErrNotExist {
			return nil
		}
		return err
	}

	serverBin := findSiblingServerBinary()
	if serverBin == "" {
		return nil
	}
	return k.SetStringValue("OrangeTimeServer", fmt.Sprintf(`"%s"`, serverBin))
}
