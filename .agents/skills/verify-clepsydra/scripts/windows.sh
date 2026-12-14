#!/usr/bin/env bash

if [ -n "${WSL_DISTRO_NAME:-}" ]; then
  WIN_ROOT=/mnt/c
  win_to_windows() { wslpath -w "$1"; }
  win_localappdata() { wslpath "$(cd /mnt/c && cmd.exe /d /c 'echo %LOCALAPPDATA%' 2>/dev/null | tr -d '\r')"; }
else
  WIN_ROOT=/c
  win_to_windows() { cygpath -w "$1"; }
  win_localappdata() { cygpath -u "$LOCALAPPDATA"; }
fi

win_browser() {
  local candidate
  for candidate in \
    "$WIN_ROOT/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" \
    "$WIN_ROOT/Program Files/Microsoft/Edge/Application/msedge.exe" \
    "$WIN_ROOT/Program Files/Google/Chrome/Application/chrome.exe"; do
    [ -x "$candidate" ] && { printf '%s\n' "$candidate"; return; }
  done
  return 1
}

win_powershell() {
  (cd "$WIN_ROOT" && powershell.exe -NoProfile -NonInteractive -Command "$1") >/dev/null 2>&1 || true
}

win_kill_profile_browsers() {
  win_powershell "Get-CimInstance Win32_Process | Where-Object { \$_.CommandLine -like '*$1*' } | ForEach-Object { Stop-Process -Id \$_.ProcessId -Force -ErrorAction SilentlyContinue }"
}

win_kill_port_listener() {
  win_powershell "Get-NetTCPConnection -LocalPort $1 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { taskkill.exe /PID \$_.OwningProcess /T /F }"
}
