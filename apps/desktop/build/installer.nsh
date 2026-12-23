# Dipakai electron-builder sebagai pengganti pemeriksaan "aplikasi sedang berjalan" bawaan.
# Bawaan: menampilkan dialog dan menunggu OK. Di sini: aplikasi lama ditutup sendiri, lalu pemasangan berlanjut.

!include "getProcessInfo.nsh"
Var pid

!macro customCheckAppRunning
  !insertmacro IS_POWERSHELL_AVAILABLE
  ${GetProcessInfo} 0 $pid $1 $2 $3 $4
  ${if} $3 != "${APP_EXECUTABLE_FILENAME}"
    StrCpy $R1 0

    habitCheck:
    !insertmacro FIND_PROCESS "${APP_EXECUTABLE_FILENAME}" $R0
    ${if} $R0 == 0
      IntOp $R1 $R1 + 1
      DetailPrint "$(appClosing)"
      ${if} $R1 == 1
        # Minta aplikasi menyimpan data dan keluar sendiri (lihat --quit di main.cjs).
        # Saat pembaruan otomatis aplikasi sudah dalam proses keluar.
        ${ifNot} ${isUpdated}
          Exec '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --quit'
        ${endIf}
        Sleep 1000
        Goto habitCheck
      ${elseIf} $R1 < 7
        Sleep 1000
        Goto habitCheck
      ${elseIf} $R1 < 11
        !insertmacro KILL_PROCESS "${APP_EXECUTABLE_FILENAME}" 1
        Sleep 1000
        Goto habitCheck
      ${else}
        # Hanya bila Windows menolak menutupnya, mis. aplikasi dijalankan sebagai administrator.
        MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$(appCannotBeClosed)" /SD IDCANCEL IDRETRY habitRetry
        Quit
        habitRetry:
        StrCpy $R1 6
        Goto habitCheck
      ${endIf}
    ${endIf}
  ${endIf}
!macroend
