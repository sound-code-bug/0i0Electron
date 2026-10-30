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
