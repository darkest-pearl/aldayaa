param([switch]$Check,[switch]$SkipBuild)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path $PSScriptRoot -Parent)
if ($env:VERCEL -or $env:APP_ENV -eq 'production') { throw 'Local development only.' }
if (Get-ChildItem -Force -Name .env* | Where-Object { $_ -ne '.env.example' }) { throw 'Use a clean checkout without dotenv files.' }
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
  if ($Check) { node scripts/acceptance.js --check } else { node scripts/acceptance.js }
  if ($LASTEXITCODE) { throw 'Local rehearsal failed.' }
} finally {
  $env:DATABASE_URL = $prior
}
