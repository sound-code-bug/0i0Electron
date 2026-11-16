!macro customInit
  ; Product installs are standardized on D:\0i0. This also overrides the
  ; legacy D:\electron-vite-react path inherited from old registry entries.
  StrCpy $INSTDIR "D:\0i0"
!macroend

!ifndef BUILD_UNINSTALLER
  ; The install-mode page reapplies the registry path in its LEAVE handler.
  ; Run immediately afterwards so the directory page opens at D:\0i0.
  Function Set0i0InstallDirectory
    StrCpy $INSTDIR "D:\0i0"
  FunctionEnd

  !define MUI_PAGE_CUSTOMFUNCTION_LEAVE Set0i0InstallDirectory
!endif

!macro customInstall
  ; Always repoint existing shortcuts to the standardized installation path.
  ; Otherwise an old release\1.2.1 shortcut can keep launching an outdated EXE
  ; after the new installer has completed.
  CreateShortCut "$SMPROGRAMS\0i0.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" 0
  CreateShortCut "$DESKTOP\0i0.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" 0

  ; Restore locally generated Skills from the backup created by a previous uninstall.
  nsExec::ExecToLog '"$SYSDIR\xcopy.exe" /E /I /H /Y "$APPDATA\electron-vite-react\skill-backup\*" "$INSTDIR\skill\"'
  Pop $0
!macroend

!macro customCheckAppRunning
  ; The app normally hides to the tray. This macro runs only after the user
  ; confirms installation/removal, so canceling the uninstaller keeps it open.
  nsExec::ExecToLog '"$SYSDIR\taskkill.exe" /F /T /IM "${APP_EXECUTABLE_FILENAME}"'
  Pop $0
  Sleep 500
!macroend

!macro customUnInstall
  ; NSIS removes $INSTDIR recursively. Preserve user-generated Skills first.
  CreateDirectory "$APPDATA\electron-vite-react"
  RMDir /r "$APPDATA\electron-vite-react\skill-backup"
  nsExec::ExecToLog '"$SYSDIR\xcopy.exe" /E /I /H /Y "$INSTDIR\skill\*" "$APPDATA\electron-vite-react\skill-backup\"'
  Pop $0
  RMDir /r "$APPDATA\electron-vite-react\pending-update"
!macroend
