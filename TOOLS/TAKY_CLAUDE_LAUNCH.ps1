param(
  [switch]$LocalLight,
  [Parameter(ValueFromRemainingArguments=$true)]
  [string[]]$ClaudeArgs
)

$ErrorActionPreference = 'Stop'
# MAIN default interactive launcher: reject duplicate windows before loading MCP.
# Explicitly scoped ClaudeArgs and other hosts retain existing behavior.
$launchMutex = $null
$launchAcquired = $false
$lightConfig = $null
if ($env:COMPUTERNAME -ieq 'YKH-SangMinYang' -and -not $ClaudeArgs) {
  $launchMutex = [System.Threading.Mutex]::new($false,'Local\TAKY_CLAUDE_DEFAULT_LAUNCH_SINGLETON')
  try {
    $launchAcquired = $launchMutex.WaitOne(0)
  } catch [System.Threading.AbandonedMutexException] {
    $launchAcquired = $true
  }
  if (-not $launchAcquired) {
    $launchMutex.Dispose()
    Write-Host '[TAKY] Default Claude session already running. Reuse the existing terminal.'
    return
  }
}
try {
# TAKY_LEGACY_DEFAULT_CLI_GUARD: catch sessions started before singleton deployment.
if ($launchAcquired) {
  $snapshot = @(Get-CimInstance Win32_Process -ErrorAction Stop)
  $byPid = @{}
  foreach ($entry in $snapshot) { $byPid[[int]$entry.ProcessId] = $entry }
  foreach ($entry in $snapshot) {
    if ($entry.Name -ine 'claude.exe' -or $entry.CommandLine -notmatch '(?i)--model\s+claude-sonnet' -or $entry.CommandLine -match '(?i)--sdk-url|--output-format') { continue }
    $child = $entry
    for ($depth = 0; $depth -lt 8; $depth++) {
      $parent = $byPid[[int]$child.ParentProcessId]
      if (-not $parent -or $parent.CreationDate -gt $child.CreationDate) { break }
      if ($parent.Name -match '^(pwsh|powershell)\.exe$' -and $parent.CommandLine -match '(?i)TAKY_CLAUDE_LAUNCH\.ps1["'']?\s*$') {
        Write-Host ('[TAKY] Existing default Claude session PID ' + $entry.ProcessId + '. Reuse its terminal.')
        return
      }
      $child = $parent
    }
  }
}
$roots = New-Object System.Collections.Generic.List[string]

# Protected G: is an explicit TAKY source HOLD. Never test, scan or
# hand this entire drive to Claude as an unrestricted --add-dir root.
$fixedRoots = @(
  'D:\Git PWA'
)
foreach ($root in $fixedRoots) {
  if (Test-Path $root) { $roots.Add($root) }
}

$desktopRoot = Join-Path $env:USERPROFILE 'Desktop'
$desktopDrive = Get-ChildItem -LiteralPath $desktopRoot -Directory -ErrorAction SilentlyContinue |
  Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName 'TAKY_WORKSPACE') } |
  Select-Object -First 1 -ExpandProperty FullName
# Only the approved TAKY workspace itself, never the entire Desktop sync root.
if ($desktopDrive) { $roots.Add((Join-Path $desktopDrive 'TAKY_WORKSPACE')) }

# Project-scoped Cloud Drive access. Do not grant unrelated files on F:\.
$projectDrive = 'F:\내 드라이브\TAKY'
if (Test-Path -LiteralPath $projectDrive -PathType Container) {
  $roots.Add($projectDrive)
} else {
  Write-Host '[TAKY] TAKY project Drive folder unavailable; skipped safely.'
}

'ANTHROPIC_API_KEY','OPENAI_API_KEY','GEMINI_API_KEY','GOOGLE_API_KEY' | ForEach-Object {
  Remove-Item "Env:$_" -ErrorAction SilentlyContinue
}

$addDirArgs = @()
foreach ($r in ($roots | Select-Object -Unique)) {
  $addDirArgs += '--add-dir'
  $addDirArgs += $r
}

Write-Host ('[TAKY] Claude roots: ' + (($roots | Select-Object -Unique) -join ' | '))
# Keep the parent Terminal pane alive even when TAKY_START calls exit.
# Run the existing launcher in a child PowerShell process; do not rewrite it.
# TAKY_LOCAL_LIGHT_MODE: explicit local-file work only, no MCP server startup.
# Keep normal/default launch and TAKY hooks unchanged.
$lightArgs = @()
if ($LocalLight) {
  if ($env:COMPUTERNAME -ine 'YKH-SangMinYang') { throw 'LocalLight is MAIN-only.' }
  if (@($ClaudeArgs | Where-Object { $_ -match '^--(mcp-config|strict-mcp-config)(=|$)' }).Count) {
    throw 'LocalLight cannot be combined with custom MCP configuration.'
  }
  $lightConfig = Join-Path ([IO.Path]::GetTempPath()) ('TAKY_LOCAL_LIGHT_'+[guid]::NewGuid().ToString('N')+'.json')
  [IO.File]::WriteAllText($lightConfig,'{"mcpServers":{}}',[Text.UTF8Encoding]::new($false))
  $lightArgs = @('--strict-mcp-config','--mcp-config',$lightConfig)
  Write-Host '[TAKY] LocalLight: file work only; external MCP servers omitted for this session.'
}
& pwsh.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "$PSScriptRoot\TAKY_START.ps1" @addDirArgs @lightArgs @ClaudeArgs
$claudeExit = $LASTEXITCODE
if ($claudeExit -ne 0) {
  Write-Warning ("Claude CLI exited (code $claudeExit). Pane preserved for diagnosis.")
} else {
  Write-Host '[TAKY] Claude CLI ended. Pane remains open.' -ForegroundColor Yellow
}

} finally {
  if ($lightConfig -and (Test-Path -LiteralPath $lightConfig)) { Remove-Item -LiteralPath $lightConfig -Force }
  if ($launchMutex) {
    if ($launchAcquired) { $launchMutex.ReleaseMutex() }
    $launchMutex.Dispose()
  }
}
