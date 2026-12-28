Unicode true
RequestExecutionLevel user
ManifestDPIAware true
SetCompressor /SOLID lzma
SetCompressorDictSize 32
!include "MUI2.nsh"
!include "x64.nsh"
!include "WinVer.nsh"

!define APP "羁绊助手"
!define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\FGO-Bond"
!define REPO "https://github.com/Morugana-Alt/FGO-Bond"
Name "${APP} · FGO 国服"
OutFile "${OUTPUT}"
InstallDir "$LOCALAPPDATA\Programs\FGO-Bond"
InstallDirRegKey HKCU "${KEY}" "InstallLocation"
BrandingText "FGO-Bond  1.0.0"
VIProductVersion "1.0.0.0"
VIAddVersionKey /LANG=2052 "ProductName" "FGO-Bond"
VIAddVersionKey /LANG=2052 "FileDescription" "羁绊助手安装程序"
VIAddVersionKey /LANG=2052 "FileVersion" "1.0.0"
VIAddVersionKey /LANG=2052 "ProductVersion" "1.0.0"
VIAddVersionKey /LANG=2052 "LegalCopyright" "FGO-Bond contributors · AGPL-3.0-or-later"
!define MUI_ICON "FGO-Bond.ico"
!define MUI_UNICON "FGO-Bond.ico"
!define MUI_DIRECTORYPAGE_TEXT_TOP "为当前用户安装羁绊助手。请选择有写入权限的独立文件夹。覆盖安装前请先关闭助手，已有存档将保留。"
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\FGO-Bond.exe"
!define MUI_FINISHPAGE_RUN_TEXT "启动羁绊助手"
!define MUI_FINISHPAGE_SHOWREADME
!define MUI_FINISHPAGE_SHOWREADME_TEXT "创建桌面快捷方式"
!define MUI_FINISHPAGE_SHOWREADME_FUNCTION DesktopShortcut
!insertmacro MUI_PAGE_FINISH
!define MUI_UNCONFIRMPAGE_TEXT_TOP "卸载前请先关闭羁绊助手。卸载会移除程序文件和快捷方式，并保留 data 文件夹中的存档和缓存。"
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "SimpChinese"

Function .onInit
  ${IfNot} ${AtLeastWin10}
  ${OrIfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "请使用 Windows 10 或 11 的 64 位系统。" /SD IDOK
    Abort
  ${EndIf}
FunctionEnd

Function DesktopShortcut
  CreateShortcut "$DESKTOP\${APP}.lnk" "$INSTDIR\FGO-Bond.exe"
FunctionEnd

Section
  ; Allow this installer to be run again or reinstalled over preserved data.
  ${IfNot} ${FileExists} "$INSTDIR\Uninstall.exe"
  ${OrIfNot} ${FileExists} "$INSTDIR\FGO-Bond.exe"
    FindFirst $0 $1 "$INSTDIR\*"
    ${DoWhile} $1 != ""
      ${If} $1 != "."
      ${AndIf} $1 != ".."
      ${AndIf} $1 != "data"
        FindClose $0
        MessageBox MB_ICONSTOP "该文件夹含有其他文件。请选择单独的空文件夹。" /SD IDOK
        SetErrorLevel 2
        Abort
      ${EndIf}
      FindNext $0 $1
    ${Loop}
    FindClose $0
  ${EndIf}
  SetOutPath "$INSTDIR"
  File /r "${STAGE}\*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  ; Silent extraction does not create shortcuts or change system registration.
  ${IfNot} ${Silent}
    WriteRegStr HKCU "${KEY}" "DisplayName" "${APP} · FGO 国服"
    WriteRegStr HKCU "${KEY}" "DisplayVersion" "1.0.0"
    WriteRegStr HKCU "${KEY}" "Publisher" "Morugana-Alt"
    WriteRegStr HKCU "${KEY}" "URLInfoAbout" "${REPO}"
    WriteRegStr HKCU "${KEY}" "InstallLocation" "$INSTDIR"
    WriteRegStr HKCU "${KEY}" "DisplayIcon" "$INSTDIR\FGO-Bond.exe"
    WriteRegStr HKCU "${KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
    WriteRegDWORD HKCU "${KEY}" "EstimatedSize" ${KB}
    WriteRegDWORD HKCU "${KEY}" "NoModify" 1
    WriteRegDWORD HKCU "${KEY}" "NoRepair" 1
    CreateShortcut "$SMPROGRAMS\${APP}.lnk" "$INSTDIR\FGO-Bond.exe"
  ${EndIf}
SectionEnd

Section "Uninstall"
  ReadRegStr $0 HKCU "${KEY}" "InstallLocation"
  ${If} $0 == $INSTDIR
    Delete "$SMPROGRAMS\${APP}.lnk"
    Delete "$DESKTOP\${APP}.lnk"
    DeleteRegKey HKCU "${KEY}"
  ${EndIf}
  !include "${UNINSTALL_LIST}"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
SectionEnd
