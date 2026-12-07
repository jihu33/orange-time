//go:build !windows && !darwin

package updater

import "fmt"

func applyDownloadedPackage(pkgPath string, openURL func(string)) error {
	if openURL != nil {
		openURL(pkgPath)
		return nil
	}
	return fmt.Errorf("当前系统暂不支持自动安装，请手动打开 %s", pkgPath)
}
