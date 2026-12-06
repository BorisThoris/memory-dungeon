# The packaged smoke test's launcher (SR-D2; `yarn qa:steam-smoke`). The game opens a real window,
# so the test never runs on the interactive desktop: this starts `scripts/qa-steam-smoke.mjs` in a
# private window station through Start-IsolatedProcess.ps1 (the desktop-isolation rule), waits for it
# and prints its result. Started from a hidden PowerShell by `yarn qa:steam-smoke`:
#   Start-Process powershell -WindowStyle Hidden -ArgumentList '-NoProfile -ExecutionPolicy Bypass -File scripts\qa-steam-smoke.ps1 -OutDir D:\agent-work\memory-dungeon\<date>-steam-smoke'
# Pass script flags (--swiftshader) through -Extra; name the exe with $env:MEMORY_DUNGEON_SMOKE_EXE.
param(
  [string]$OutDir = '',
  [string]$Extra = '',
  # Launch this script again hidden and wait for it (what the package script does).
  [switch]$Hidden
)
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
if (-not $OutDir) { $OutDir = "D:\agent-work\memory-dungeon\$(Get-Date -Format yyyy-MM-dd)-steam-smoke" }
New-Item -ItemType Directory -Force $OutDir | Out-Null

if ($Hidden) {
  $argList = "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`" -OutDir `"$OutDir`""
  if ($Extra) { $argList += " -Extra `"$Extra`"" }
  $helper = Start-Process powershell -WindowStyle Hidden -ArgumentList $argList -PassThru -Wait
  $resultFile = Join-Path $OutDir 'result.json'
  if (Test-Path $resultFile) {
    $result = Get-Content -Raw $resultFile | ConvertFrom-Json
    Write-Output ("steam smoke: " + $(if ($result.passed) { 'PASS' } else { 'FAIL' }) + " ($OutDir)")
    Write-Output ("timings: " + ($result.timings | ConvertTo-Json -Compress))
    Write-Output ("checks: " + ($result.checks | ConvertTo-Json -Compress))
    if ($result.failure) { Write-Output ("failure: " + $result.failure) }
    if ($result.passed) { exit 0 } else { exit 1 }
  }
  Write-Output "steam smoke: no result.json; see $OutDir\runner.log"
  exit 1
}

$node = (Get-Command node).Source
& 'D:\gha-runners\headless-tools\Start-IsolatedProcess.ps1' -FilePath $node -ArgumentString "`"scripts\qa-steam-smoke.mjs`" --out `"$OutDir`" $Extra" -WorkingDirectory $repo *> (Join-Path $OutDir 'runner.log')
"exit $LASTEXITCODE" | Out-File -Append (Join-Path $OutDir 'runner.log')
exit $LASTEXITCODE
