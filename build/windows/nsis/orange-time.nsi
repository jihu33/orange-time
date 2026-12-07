; Orange-Time Windows All-in-One NSIS Installer
; Installs both orange-time.exe (desktop) and orange-time-server.exe (silent local server),
; writes paired default configs (127.0.0.1:9003, 00:00 cutoff), checks WebView2 Runtime,
; and optionally registers login auto-start for both services.

Unicode True

!ifndef APP_VERSION
  !define APP_VERSION "1.0.0"
!endif
!ifndef DESKTOP_EXE
  !define DESKTOP_EXE "..\..\..\dist\_nsis_stage\orange-time.exe"
!endif
!ifndef SERVER_EXE
  !define SERVER_EXE "..\..\..\dist\_nsis_stage\orange-time-server.exe"
!endif
!ifndef APP_ICON
  !define APP_ICON "..\..\..\desktop\assets\appicon.ico"
!endif
!ifndef OUT_FILE
  !define OUT_FILE "..\..\..\dist\Orange-Time-AllInOne-Setup-windows-amd64.exe"
!endif

!define APP_NAME "Orange-Time"
!define APP_PUBLISHER "Orange-Time"
!define UNINSTALL_REG_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\OrangeTime"
!define RUN_REG_KEY "Software\Microsoft\Windows\CurrentVersion\Run"

!include "MUI2.nsh"
!include "WinVer.nsh"
!include "LogicLib.nsh"
!include "Sections.nsh"

Name "${APP_NAME}"
OutFile "${OUT_FILE}"
InstallDir "$LOCALAPPDATA\Programs\Orange-Time"
InstallDirRegKey HKCU "${UNINSTALL_REG_KEY}" "InstallLocation"
RequestExecutionLevel user
SetCompressor /SOLID lzma

!define MUI_ABORTWARNING
!define MUI_ICON "${APP_ICON}"
!define MUI_UNICON "${APP_ICON}"

!define MUI_WELCOMEPAGE_TITLE "欢迎安装 ${APP_NAME}"
!define MUI_WELCOMEPAGE_TEXT "此向导将在您的电脑上安装 ${APP_NAME} 桌面端与本地服务端，并自动写入默认本地连接配置（每日 00:00 切日，开箱即用）。$\r$\n$\r$\n点击“下一步”继续。"

!define MUI_FINISHPAGE_TITLE "${APP_NAME} 安装完成"
!define MUI_FINISHPAGE_TEXT "${APP_NAME} 桌面端与本地服务端已安装并完成默认配对（本地看板地址：http://127.0.0.1:9003）。"
!define MUI_FINISHPAGE_RUN "$INSTDIR\orange-time.exe"
!define MUI_FINISHPAGE_RUN_TEXT "立即启动 ${APP_NAME}"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "SimpChinese"

Var AutoStartFlag
Var AllowLANFlag

Function .onInit
  ${IfNot} ${AtLeastWin10}
    MessageBox MB_OK|MB_ICONSTOP "${APP_NAME} 需要 Windows 10 及以上版本系统。"
    Abort
  ${EndIf}
  StrCpy $AutoStartFlag "false"
  StrCpy $AllowLANFlag "false"
FunctionEnd

Function EnsureWebView2
  ReadRegStr $0 HKLM "SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" "pv"
  ${If} $0 != ""
    Return
  ${EndIf}
  ReadRegStr $0 HKLM "SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" "pv"
  ${If} $0 != ""
    Return
  ${EndIf}
  ReadRegStr $0 HKCU "Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" "pv"
  ${If} $0 != ""
    Return
  ${EndIf}

  DetailPrint "未检测到 WebView2 Runtime，正在自动下载并安装..."
  nsExec::ExecToLog 'powershell -NoProfile -WindowStyle Hidden -Command "try { $$f = Join-Path $$env:TEMP ''MicrosoftEdgeWebview2Setup.exe''; Invoke-WebRequest -Uri ''https://go.microsoft.com/fwlink/p/?LinkId=2124703'' -OutFile $$f -UseBasicParsing; Start-Process -FilePath $$f -ArgumentList ''/silent /install'' -Wait; Remove-Item -Force $$f -ErrorAction SilentlyContinue } catch { exit 1 }"'
  Pop $1
  ${If} $1 != "0"
    MessageBox MB_OK|MB_ICONEXCLAMATION "未能自动安装 Microsoft Edge WebView2 Runtime（可能处于离线环境）。若启动界面空白，请联网后手动安装 WebView2 Runtime。"
  ${EndIf}
FunctionEnd

Section "Orange-Time 桌面端与本地服务端（必选）" SecCore
  SectionIn RO

  Call EnsureWebView2

  DetailPrint "正在停止旧版 Orange-Time 进程..."
  nsExec::ExecToLog 'taskkill /F /IM orange-time.exe'
  nsExec::ExecToLog 'taskkill /F /IM orange-time-server.exe'
  Sleep 400

  SetOutPath "$INSTDIR"
  File "/oname=orange-time.exe" "${DESKTOP_EXE}"
  File "/oname=orange-time-server.exe" "${SERVER_EXE}"

  WriteUninstaller "$INSTDIR\uninstall.exe"

  ; Start Menu shortcuts
  CreateDirectory "$SMPROGRAMS\${APP_NAME}"
  CreateShortcut "$SMPROGRAMS\${APP_NAME}\${APP_NAME}.lnk" "$INSTDIR\orange-time.exe" "" "$INSTDIR\orange-time.exe" 0
  CreateShortcut "$SMPROGRAMS\${APP_NAME}\卸载 ${APP_NAME}.lnk" "$INSTDIR\uninstall.exe"

  ; Windows Settings -> Apps uninstall registration
  WriteRegStr HKCU "${UNINSTALL_REG_KEY}" "DisplayName" "${APP_NAME}"
  WriteRegStr HKCU "${UNINSTALL_REG_KEY}" "DisplayVersion" "${APP_VERSION}"
  WriteRegStr HKCU "${UNINSTALL_REG_KEY}" "Publisher" "${APP_PUBLISHER}"
  WriteRegStr HKCU "${UNINSTALL_REG_KEY}" "DisplayIcon" "$INSTDIR\orange-time.exe"
  WriteRegStr HKCU "${UNINSTALL_REG_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTALL_REG_KEY}" "UninstallString" '"$INSTDIR\uninstall.exe"'
  WriteRegDWORD HKCU "${UNINSTALL_REG_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTALL_REG_KEY}" "NoRepair" 1
SectionEnd

Section "开机自动启动（同时启动本地服务端与桌面端）" SecAutoStart
  StrCpy $AutoStartFlag "true"
  WriteRegStr HKCU "${RUN_REG_KEY}" "OrangeTimeServer" '"$INSTDIR\orange-time-server.exe"'
  WriteRegStr HKCU "${RUN_REG_KEY}" "OrangeTime" '"$INSTDIR\orange-time.exe"'
SectionEnd

Section "创建桌面快捷方式" SecDesktopShortcut
  CreateShortcut "$DESKTOP\${APP_NAME}.lnk" "$INSTDIR\orange-time.exe" "" "$INSTDIR\orange-time.exe" 0
SectionEnd

Section /o "允许局域网设备访问本地服务端（0.0.0.0:9003）" SecAllowLAN
  StrCpy $AllowLANFlag "true"
SectionEnd

Section "-WriteDefaultConfigs"
  ; Clean startup keys if user unchecked SecAutoStart during upgrade
  ${If} $AutoStartFlag != "true"
    DeleteRegValue HKCU "${RUN_REG_KEY}" "OrangeTimeServer"
    DeleteRegValue HKCU "${RUN_REG_KEY}" "OrangeTime"
  ${EndIf}

  DetailPrint "正在写入默认本地连接配置（00:00 切日）..."
  nsExec::ExecToLog 'powershell -NoProfile -WindowStyle Hidden -Command "$$cfgDir = Join-Path $$env:APPDATA ''OrangeTime''; New-Item -ItemType Directory -Force -Path (Join-Path $$cfgDir ''server''), (Join-Path $$cfgDir ''logs'') | Out-Null; $$allowLan = (''$AllowLANFlag'' -eq ''true''); $$autoStart = (''$AutoStartFlag'' -eq ''true''); $$listen = if ($$allowLan) { ''0.0.0.0:9003'' } else { ''127.0.0.1:9003'' }; $$srvPath = Join-Path $$cfgDir ''server.json''; $$srv = [ordered]@{ listen_addr = $$listen; port = ''9003''; db_path = (Join-Path $$cfgDir ''server\orange-time.db''); tz = ''Local''; api_token = ''''; log_path = (Join-Path $$cfgDir ''logs\server.log'') }; if (Test-Path $$srvPath) { try { $$old = Get-Content $$srvPath -Raw | ConvertFrom-Json; if ($$old.db_path) { $$srv.db_path = $$old.db_path }; if ($$old.api_token) { $$srv.api_token = $$old.api_token }; if ($$old.tz) { $$srv.tz = $$old.tz } } catch {} }; $$srv | ConvertTo-Json -Depth 4 | Set-Content -Path $$srvPath -Encoding UTF8; $$cli = [ordered]@{ server_url = ''http://127.0.0.1:9003''; api_token = $$srv.api_token; auto_start = $$autoStart; cutoff_hour = 0; cutoff_minute = 0; onboarding_completed = $$true }; $$cli | ConvertTo-Json -Depth 4 | Set-Content -Path (Join-Path $$cfgDir ''client-defaults.json'') -Encoding UTF8"'

  ; Start local server silently right away so dashboard & desktop connect immediately
  Exec '"$INSTDIR\orange-time-server.exe"'
SectionEnd

!insertmacro MUI_FUNCTION_DESCRIPTION_BEGIN
  !insertmacro MUI_DESCRIPTION_TEXT ${SecCore} "安装 Orange-Time 桌面计时挂件与静默后台本地服务端，并生成默认互通配置。"
  !insertmacro MUI_DESCRIPTION_TEXT ${SecAutoStart} "开机登录后自动后台启动本地服务端与桌面端。"
  !insertmacro MUI_DESCRIPTION_TEXT ${SecDesktopShortcut} "在桌面创建 Orange-Time 快捷方式。"
  !insertmacro MUI_DESCRIPTION_TEXT ${SecAllowLAN} "默认仅本机 127.0.0.1 可访问；勾选后监听 0.0.0.0:9003，便于同局域网 iPhone 快捷指令同步。"
!insertmacro MUI_FUNCTION_DESCRIPTION_END

Section "Uninstall"
  DetailPrint "正在停止 Orange-Time 进程..."
  nsExec::ExecToLog 'taskkill /F /IM orange-time.exe'
  nsExec::ExecToLog 'taskkill /F /IM orange-time-server.exe'
  Sleep 400

  DeleteRegValue HKCU "${RUN_REG_KEY}" "OrangeTimeServer"
  DeleteRegValue HKCU "${RUN_REG_KEY}" "OrangeTime"
  DeleteRegKey HKCU "${UNINSTALL_REG_KEY}"

  Delete "$DESKTOP\${APP_NAME}.lnk"
  RMDir /r "$SMPROGRAMS\${APP_NAME}"

  Delete "$INSTDIR\orange-time.exe"
  Delete "$INSTDIR\orange-time-server.exe"
  Delete "$INSTDIR\uninstall.exe"
  RMDir "$INSTDIR"

  MessageBox MB_YESNO|MB_DEFBUTTON2 "是否同时删除本地历史统计数据与配置？$\r$\n选择“否”将保留历史账本，重新安装后可无缝恢复。" IDYES remove_data IDNO keep_data
  remove_data:
    RMDir /r "$APPDATA\OrangeTime"
  keep_data:
SectionEnd
