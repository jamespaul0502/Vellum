; Vellum NSIS Installer Lifecycle Hooks (UTF-8 with BOM for NSIS Unicode)
; Provides seamless auto-overwrite installation, process termination before overwrite/uninstall,
; automatic HKCU Explorer context-menu synchronization, and zero-residue uninstallation.

!ifndef MUI_UNICON
  !define MUI_UNICON "${TAURIDIR}\icons\icon.ico"
!endif

!macro _VELLUM_STOP_RUNNING
  DetailPrint "Checking for running ${MAINBINARYNAME}.exe instances..."
  nsExec::ExecToStack 'taskkill /F /IM "${MAINBINARYNAME}.exe" /T'
  Pop $0
  Pop $1
  ${If} $0 = 0
    DetailPrint "Stopped running ${MAINBINARYNAME}.exe; waiting for file handles to release..."
    Sleep 400
  ${EndIf}
!macroend

!macro _VELLUM_REFRESH_SHELL
  System::Call 'Shell32::SHChangeNotify(i 0x8000000, i 0, i 0, i 0)'
!macroend

!macro NSIS_HOOK_PREINSTALL
  ; 1. Stop any running Vellum process so binary overwrite never fails with file-in-use error
  !insertmacro _VELLUM_STOP_RUNNING

  ; 2. Force overwrite mode for clean in-place upgrade/reinstall
  SetOverwrite on

  ; 3. If a previous installation exists in a different directory, silently remove the stale copy
  ${If} $PreviousInstallDir != ""
  ${AndIf} $PreviousInstallDir != $INSTDIR
  ${AndIf} ${FileExists} "$PreviousInstallDir\uninstall.exe"
    DetailPrint "Cleaning up previous installation at $PreviousInstallDir..."
    ExecWait '"$PreviousInstallDir\uninstall.exe" /S /UPDATE _?=$PreviousInstallDir' $0
    Delete "$PreviousInstallDir\uninstall.exe"
    RMDir "$PreviousInstallDir"
  ${EndIf}

  ; 4. Clear existing binary in target directory before copying new version
  ${If} ${FileExists} "$INSTDIR\${MAINBINARYNAME}.exe"
    DetailPrint "Preparing to overwrite existing $INSTDIR\${MAINBINARYNAME}.exe..."
    Delete "$INSTDIR\${MAINBINARYNAME}.exe"
  ${EndIf}
!macroend

!macro NSIS_HOOK_POSTINSTALL
  ; Synchronize HKCU Explorer context menus & ProgID to the freshly installed executable path
  ; Matches src-tauri/src/win_registry.rs keys 1:1 (no admin privileges required)
  DetailPrint "Updating Windows Explorer context menu entries for Vellum..."

  ; .md context menu
  WriteRegStr HKCU "Software\Classes\SystemFileAssociations\.md\shell\VellumOpen" "" "使用 Vellum 打开"
  WriteRegStr HKCU "Software\Classes\SystemFileAssociations\.md\shell\VellumOpen" "Icon" "$INSTDIR\${MAINBINARYNAME}.exe,0"
  WriteRegStr HKCU "Software\Classes\SystemFileAssociations\.md\shell\VellumOpen\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" "%1"'

  ; .markdown context menu
  WriteRegStr HKCU "Software\Classes\SystemFileAssociations\.markdown\shell\VellumOpen" "" "使用 Vellum 打开"
  WriteRegStr HKCU "Software\Classes\SystemFileAssociations\.markdown\shell\VellumOpen" "Icon" "$INSTDIR\${MAINBINARYNAME}.exe,0"
  WriteRegStr HKCU "Software\Classes\SystemFileAssociations\.markdown\shell\VellumOpen\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" "%1"'

  ; Directory context menu
  WriteRegStr HKCU "Software\Classes\Directory\shell\VellumOpenDir" "" "使用 Vellum 打开目录"
  WriteRegStr HKCU "Software\Classes\Directory\shell\VellumOpenDir" "Icon" "$INSTDIR\${MAINBINARYNAME}.exe,0"
  WriteRegStr HKCU "Software\Classes\Directory\shell\VellumOpenDir\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" "%1"'

  ; Directory background context menu
  WriteRegStr HKCU "Software\Classes\Directory\Background\shell\VellumOpenDir" "" "使用 Vellum 打开目录"
  WriteRegStr HKCU "Software\Classes\Directory\Background\shell\VellumOpenDir" "Icon" "$INSTDIR\${MAINBINARYNAME}.exe,0"
  WriteRegStr HKCU "Software\Classes\Directory\Background\shell\VellumOpenDir\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" "%V"'

  ; Vellum.Markdown ProgID + OpenWithProgids
  WriteRegStr HKCU "Software\Classes\Vellum.Markdown" "" "Markdown Document"
  WriteRegStr HKCU "Software\Classes\Vellum.Markdown\DefaultIcon" "" "$INSTDIR\${MAINBINARYNAME}.exe,0"
  WriteRegStr HKCU "Software\Classes\Vellum.Markdown\shell\open\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" "%1"'
  WriteRegStr HKCU "Software\Classes\.md\OpenWithProgids" "Vellum.Markdown" ""
  WriteRegStr HKCU "Software\Classes\.markdown\OpenWithProgids" "Vellum.Markdown" ""

  !insertmacro _VELLUM_REFRESH_SHELL
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  ; Stop running Vellum instances before removing files
  !insertmacro _VELLUM_STOP_RUNNING
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  ; Only remove HKCU Explorer integration on full uninstall (preserve during /UPDATE overwrite)
  ${If} $UpdateMode <> 1
    DetailPrint "Removing Vellum Windows Explorer context menu entries..."
    DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.md\shell\VellumOpen"
    DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.markdown\shell\VellumOpen"
    DeleteRegKey HKCU "Software\Classes\Directory\shell\VellumOpenDir"
    DeleteRegKey HKCU "Software\Classes\Directory\Background\shell\VellumOpenDir"
    DeleteRegKey HKCU "Software\Classes\Vellum.Markdown"
    DeleteRegValue HKCU "Software\Classes\.md\OpenWithProgids" "Vellum.Markdown"
    DeleteRegValue HKCU "Software\Classes\.markdown\OpenWithProgids" "Vellum.Markdown"
    !insertmacro _VELLUM_REFRESH_SHELL
  ${EndIf}
!macroend
