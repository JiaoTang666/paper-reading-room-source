Unicode True
RequestExecutionLevel user
!include "MUI2.nsh"
!include "LogicLib.nsh"
!include "FileFunc.nsh"
!include "x64.nsh"

Name "纸间 · 论文阅读工作台"
OutFile "${OUTPUT_FILE}"
InstallDir "$LOCALAPPDATA\Programs\Zhijian"
InstallDirRegKey HKCU "Software\ZhijianDesktop" "InstallDir"
ShowInstDetails show
ShowUninstDetails show
SetCompressor /FINAL zlib
Var QaMode

!define MUI_ABORTWARNING
!define MUI_ICON "${PROJECT_DIR}\zhijian.ico"
!define MUI_UNICON "${PROJECT_DIR}\zhijian.ico"
!define MUI_WELCOMEPAGE_TITLE "欢迎使用纸间"
!define MUI_WELCOMEPAGE_TEXT "纸间将安装到当前 Windows 用户。论文和笔记保存在独立的本机资料库中，卸载默认不会删除。$\r$\n$\r$\n如果系统缺少 WebView2 Runtime，安装程序会使用微软离线安装程序补装该组件。"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "SimpChinese"

Function .onInit
 StrCpy $QaMode "0"
 ${GetParameters} $0
 ClearErrors
 ${GetOptions} $0 "/QA" $1
 ${IfNot} ${Errors}
  StrCpy $QaMode "1"
 ${EndIf}
 ${IfNot} ${RunningX64}
  MessageBox MB_ICONSTOP "此版本需要 64 位 Windows 10 或 Windows 11。"
  Abort
 ${EndIf}
FunctionEnd

Function EnsureWebView
 ReadRegStr $0 HKLM "SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" "pv"
 ${If} $0 == ""
 ${OrIf} $0 == "0.0.0.0"
  ReadRegStr $0 HKCU "Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" "pv"
 ${EndIf}
 ${If} $0 == ""
 ${OrIf} $0 == "0.0.0.0"
  DetailPrint "正在安装微软 WebView2 Runtime（离线）…"
  InitPluginsDir
  SetOutPath "$PLUGINSDIR"
  File /oname=WebView2Runtime-x64.exe "${RUNTIME_FILE}"
  ExecWait '"$PLUGINSDIR\WebView2Runtime-x64.exe" /silent /install' $0
  ${If} $0 != 0
  ${AndIf} $0 != 3010
   MessageBox MB_ICONSTOP "WebView2 Runtime 安装失败，错误代码：$0。纸间尚未安装，请检查系统权限后重试。"
   Abort
  ${EndIf}
 ${EndIf}
FunctionEnd

Section "纸间桌面程序（必需）" SEC_APP
 SectionIn RO
 Call EnsureWebView
 SetOutPath "$INSTDIR"
 File /r "${APP_ROOT}\*"
 WriteUninstaller "$INSTDIR\Uninstall.exe"
 ${If} $QaMode == "1"
  FileOpen $0 "$INSTDIR\qa-mode.marker" w
  FileWrite $0 "isolated installer test"
  FileClose $0
 ${Else}
  WriteRegStr HKCU "Software\ZhijianDesktop" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\ZhijianDesktop" "DisplayName" "纸间 · 论文阅读工作台"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\ZhijianDesktop" "DisplayVersion" "0.1.0"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\ZhijianDesktop" "DisplayIcon" "$INSTDIR\Zhijian.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\ZhijianDesktop" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\ZhijianDesktop" "NoModify" 1
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\ZhijianDesktop" "NoRepair" 1
  CreateDirectory "$SMPROGRAMS\纸间"
  CreateShortcut "$SMPROGRAMS\纸间\纸间.lnk" "$INSTDIR\Zhijian.exe"
  CreateShortcut "$SMPROGRAMS\纸间\卸载纸间.lnk" "$INSTDIR\Uninstall.exe"
 ${EndIf}
SectionEnd

Section "创建桌面快捷方式" SEC_SHORTCUT
 ${If} $QaMode != "1"
  CreateShortcut "$DESKTOP\纸间.lnk" "$INSTDIR\Zhijian.exe"
 ${EndIf}
SectionEnd

Function un.onInit
 StrCpy $QaMode "0"
 IfFileExists "$INSTDIR\qa-mode.marker" 0 +2
 StrCpy $QaMode "1"
FunctionEnd

Section "Uninstall"
 ${If} $QaMode != "1"
  Delete "$DESKTOP\纸间.lnk"
  Delete "$SMPROGRAMS\纸间\纸间.lnk"
  Delete "$SMPROGRAMS\纸间\卸载纸间.lnk"
  RMDir "$SMPROGRAMS\纸间"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\ZhijianDesktop"
  DeleteRegKey HKCU "Software\ZhijianDesktop"
 ${EndIf}
 !include "${UNINSTALL_FILES}"
 Delete "$INSTDIR\qa-mode.marker"
 Delete "$INSTDIR\Uninstall.exe"
 RMDir "$INSTDIR"
 DetailPrint "本机资料库未删除。"
SectionEnd
