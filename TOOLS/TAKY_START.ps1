param(
  [Parameter(ValueFromRemainingArguments=$true)]
  [string[]]$ClaudeArgs
)

chcp 65001 > $null
[Console]::InputEncoding = [System.Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$OutputEncoding = [Console]::OutputEncoding
$ErrorActionPreference = 'Stop'

# Use the existing authenticated usage snapshot; do not poll or start a model.
# A stale, malformed, or elapsed-reset observation cannot block a new session.
function Get-TakyClaudeQuotaHold([string]$Path, [DateTimeOffset]$Now) {
  try {
    if (!(Test-Path -LiteralPath $Path -PathType Leaf)) { return }
    if ((Get-Item -LiteralPath $Path -ErrorAction Stop).Length -ge 10000) { return }
    $json = Get-Content -LiteralPath $Path -Raw -Encoding UTF8 -ErrorAction Stop
    if ((Get-Command ConvertFrom-Json).Parameters.ContainsKey('DateKind')) { $doc = $json | ConvertFrom-Json -DateKind String -ErrorAction Stop } else { $doc = $json | ConvertFrom-Json -ErrorAction Stop }
    if ($doc.source -cne 'claude_authenticated_usage') { return }
    if ([string]$doc.capturedAt -notmatch '(Z|[+-]\d{2}:\d{2})$') { return }
    $at = [DateTimeOffset]::Parse([string]$doc.capturedAt, [Globalization.CultureInfo]::InvariantCulture)
    $age = ($Now - $at).TotalSeconds
    if ($age -lt 0 -or $age -gt 720) { return }
    $holds = @()
    foreach ($period in @('five_hour','seven_day')) {
      $item = $doc.$period
      if (!$item -or $null -eq $item.utilization -or $item.utilization -is [string] -or $item.utilization -is [bool]) { continue }
      $pct = [double]$item.utilization
      if ($pct -ne 100) { continue }
      if ([string]$item.resets_at -notmatch '(Z|[+-]\d{2}:\d{2})$') { continue }
      try { $reset = [DateTimeOffset]::Parse([string]$item.resets_at, [Globalization.CultureInfo]::InvariantCulture) } catch { continue }
      if ($reset -gt $Now) { $holds += [pscustomobject]@{ Period=$period; Reset=$reset } }
    }
    $holds | Sort-Object Reset -Descending | Select-Object -First 1
  } catch { return }
}
if ($env:COMPUTERNAME -ieq 'YKH-SangMinYang' -and -not ($ClaudeArgs | Where-Object { $_ -in @('--help','-h','--version','-v') })) {
  $quotaPath = Join-Path $env:LOCALAPPDATA 'TAKY\USAGE_BOARD\claude_oauth_usage.json'
  $hold = Get-TakyClaudeQuotaHold $quotaPath ([DateTimeOffset]::Now)
  if ($hold) {
    Write-Host ('[TAKY] Claude QUOTA HOLD: '+$hold.Period+' 100%; resets '+$hold.Reset.ToLocalTime().ToString('yyyy-MM-dd HH:mm zzz')+'. No model or MCP process started.') -ForegroundColor Yellow
    exit 75
  }
}
$repo = 'D:\Git PWA\TAKY'
$vault = 'D:\Git PWA\TAKY-SOURCE-VAULT'
$live = Join-Path $env:APPDATA 'TAKY\TAKY_LIVE.log'
New-Item -ItemType Directory -Force -Path (Split-Path $live) | Out-Null
Set-Location $repo

'ANTHROPIC_API_KEY','OPENAI_API_KEY','GEMINI_API_KEY','GOOGLE_API_KEY' | ForEach-Object {
  Remove-Item "Env:$_" -ErrorAction SilentlyContinue
}

$ghDir = 'C:\Program Files\GitHub CLI'
if ((Test-Path $ghDir) -and (($env:Path -split ';') -notcontains $ghDir)) {
  $env:Path += ';' + $ghDir
}

$host.UI.RawUI.WindowTitle = 'TAKY | Claude 최적 실행'
Write-Host 'TAKY Claude 최적 실행' -ForegroundColor Green
Write-Host '자연어 입력 -> 최소 컨텍스트/스킬 라우팅 -> 구현 -> 검증' -ForegroundColor Cyan
Write-Host 'OAuth/구독 로그인은 Claude CLI 자체 판정 사용 / API-key fallback 차단' -ForegroundColor DarkGray
Add-Content -LiteralPath $live -Value ('['+(Get-Date -Format 'HH:mm:ss')+':START] Claude 최적 실행 시작') -Encoding UTF8

& claude --model claude-sonnet-5-5 --add-dir $vault @ClaudeArgs
exit $LASTEXITCODE
