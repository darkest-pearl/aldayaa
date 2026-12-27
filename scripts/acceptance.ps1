param([switch]$Finance,[switch]$Workforce,[switch]$Check,[switch]$SkipBuild,[switch]$Open,[switch]$Alternate,[switch]$Verify,[switch]$Stop)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path $PSScriptRoot -Parent)
if ($env:VERCEL -or $env:APP_ENV -eq 'production') { throw 'Local development only.' }
if (Get-ChildItem -Force -Name .env* | Where-Object { $_ -ne '.env.example' }) { throw 'Use a clean checkout without dotenv files.' }
if (@($Finance,$Alternate,$Workforce | Where-Object { $_ -eq $true }).Count -gt 1) { throw 'Select one rehearsal.' }
if ($Check -and ($Stop -or $Open)) { throw 'Checks do not use owner controls.' }
$port = if ($Check) { 3323 } elseif ($Finance) { 3324 } elseif ($Workforce) { 3322 } elseif ($Alternate) { 3321 } else { 3320 }
if ($Open -or $Stop) {
  $active = @(Get-ChildItem -LiteralPath ([IO.Path]::GetTempPath()) -Directory -Filter 'aldayaa-test-*' | Where-Object {
    $marker = Join-Path $_.FullName "active-$port"
    if (Test-Path -LiteralPath $marker -PathType Leaf) {
      $proc = Get-Process -Id ([int](Get-Content -LiteralPath $marker -Raw)) -ErrorAction SilentlyContinue
      $proc -and $proc.ProcessName -eq 'node' -and !$_.LinkType
    }
  })
  if ($active.Count -ne 1) { throw 'Expected one active rehearsal. Check -Alternate and the original terminal.' }
  if ($Stop) { New-Item -Path (Join-Path $active[0].FullName 'stop') -ItemType File | Out-Null; return }
  $owner = Get-Item -LiteralPath (Join-Path $active[0].FullName 'owner.html')
  if ($owner.LinkType -or $owner.PSIsContainer) { throw 'Unexpected file.' }
  Invoke-Item -LiteralPath $owner.FullName
  return
}
if (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) { throw 'Port already in use. Use -Open or another checkout and -Alternate.' }
if (Test-Path -LiteralPath "$env:LOCALAPPDATA\nvm\v24.24.0\node.exe") { $env:Path="$env:LOCALAPPDATA\nvm\v24.24.0;$env:Path" }
$nodeVersion = [version](node -p 'process.versions.node')
if ($nodeVersion.Major -ne 24 -or $nodeVersion -lt [version]'24.24.0') { throw 'Use Node 24.24.0 or later in the 24.x series.' }
foreach ($tool in 'initdb','pg_ctl','pg_restore','pg_dump') {
  if ((& $tool --version) -notmatch 'PostgreSQL\) (1[5-9]|[2-9]\d)\.') { throw 'Use PostgreSQL 15 or later.' }
}
$prior = $env:DATABASE_URL
try {
  $env:DATABASE_URL = 'postgresql://127.0.0.1:1/aldayaa_test'
  $env:NEXT_TELEMETRY_DISABLED = '1'
  if (!$SkipBuild) {
    npm.cmd ci
    if ($LASTEXITCODE) { throw 'Dependency installation failed.' }
    npm.cmd run build
    if ($LASTEXITCODE) { throw 'Application build failed.' }
  }
  $options = @()
  if ($Check) { $options += '--check' }
  if ($Finance) { $options += '--finance' }
  if ($Workforce) { $options += '--workforce' }
  if ($Alternate) { $options += '--alternate' }
  if ($Verify) { $options += '--verify' }
  node scripts/acceptance.js @options
  if ($LASTEXITCODE) { throw 'Local rehearsal failed.' }
} finally {
  $env:DATABASE_URL = $prior
}
