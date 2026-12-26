# Run from a freshly downloaded development-branch source folder only.
# Phase 1 database checks must already have passed in PrestigeShineRestoreTest.
# This script does NOT apply SQL, change firewall settings, or contact a hosted database.
$ErrorActionPreference = 'Stop'
$source = (Get-Location).Path
if (-not (Test-Path -LiteralPath (Join-Path $source 'src\lib\management-gate.ts'))) { throw 'Run this from the management development source folder.' }
if (Get-ChildItem -LiteralPath $source -Force -File | Where-Object Name -Like '.env*') { throw 'Use a clean source copy without existing environment files.' }
$test = Join-Path $HOME 'PrestigeShineRestoreTest'
$db = 'supabase_db_PrestigeShineRestoreTest'
# Explicitly target the local test project; do not use the production-linked backup folder.
Push-Location -LiteralPath $test
try {
  $out = @(npx.cmd supabase@3.8.0 status -o env)
  if ($LASTEXITCODE -ne 0) { throw 'Local test stack is not running.' }
  $values = @{}
  foreach ($line in $out) {
    if ($line -match '^([A-Z_]+)="?(.*?)"?$') { $values[$Matches[1]] = $Matches[2] }
  }
  $url = $values['API_URL']
  if (-not $url) { $url = $values['SUPABASE_URL'] }
  if ($url -notin @('http://127.0.0.1:15421','http://localhost:15421')) { throw 'Unexpected API URL. Do not continue.' }
  $key = $values['PUBLISHABLE_KEY']
  if (-not $key) { $key = $values['ANON_KEY'] }
  if (-not $key -or $key -like 'sb_secret_*') { throw 'Local publishable key not found.' }
  $check = docker exec $db psql -U supabase_admin -d postgres -X -Atq -v ON_ERROR_STOP=1 -c "SELECT CASE WHEN to_regclass('public.customers') IS NOT NULL AND to_regclass('public.appointments') IS NOT NULL THEN 'SCHEMA_READY' ELSE 'SCHEMA_MISSING' END;"
  if ($LASTEXITCODE -ne 0 -or $check -ne 'SCHEMA_READY') { throw 'Run the Phase 1 database acceptance setup first.' }
} finally { Pop-Location }
# Override any inherited hosted configuration and disable outbound mail integrations.
Get-ChildItem Env: | Where-Object { $_.Name -like 'VITE_*' -or $_.Name -like 'MAILCHIMP_*' -or $_.Name -like 'SUPABASE_*' } | ForEach-Object { Remove-Item -LiteralPath ("Env:" + $_.Name) }
$env:SUPABASE_URL = $url
$env:VITE_SUPABASE_URL = $url
$env:SUPABASE_PUBLISHABLE_KEY = $key
$env:VITE_SUPABASE_PUBLISHABLE_KEY = $key
$env:MANAGEMENT_V3_ENABLED = 'true'
$env:MANAGEMENT_V3_ALLOWED_SUPABASE_URL = $url
Write-Host 'Starting local-only preview. Use fictional test records. Do not use real customer data.'
npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort
