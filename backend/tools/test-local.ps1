param(
    [string]$PostgresBin = 'C:\Program Files\PostgreSQL\18\bin',
    [int]$Port = 55441
)
$ErrorActionPreference = 'Stop'
$backendRoot = Split-Path -Parent $PSScriptRoot
$runRoot = Join-Path $backendRoot ('.local/test-' + [guid]::NewGuid().ToString('N'))
$dataRoot = Join-Path $runRoot 'data'
$pgctl = Join-Path $PostgresBin 'pg_ctl.exe'
$savedUrl = $env:BACKEND_TEST_DATABASE_URL
$started = $false
New-Item -ItemType Directory -Path $runRoot -Force | Out-Null
try {
    & (Join-Path $PostgresBin 'initdb.exe') -D $dataRoot -U backend_test -A trust --no-locale -E UTF8 --no-sync > (Join-Path $runRoot 'initdb.log') 2>&1
    if ($LASTEXITCODE -ne 0) { throw 'Temporary PostgreSQL initialization failed.' }
    & $pgctl -D $dataRoot -l (Join-Path $runRoot 'postgres.log') -o "-h 127.0.0.1 -p $Port" -w start
    if ($LASTEXITCODE -ne 0) { throw 'Temporary PostgreSQL startup failed.' }
    $started = $true
    & (Join-Path $PostgresBin 'createdb.exe') -h 127.0.0.1 -p $Port -U backend_test -T template0 backend_test_auth
    if ($LASTEXITCODE -ne 0) { throw 'Test database creation failed.' }
    $env:BACKEND_TEST_DATABASE_URL = "postgresql://backend_test@127.0.0.1:$Port/backend_test_auth"
    Push-Location $backendRoot
    try {
        & npm.cmd test
        if ($LASTEXITCODE -ne 0) { throw 'Unit checks failed.' }
        & npm.cmd run test:integration
        if ($LASTEXITCODE -ne 0) { throw 'Integration checks failed.' }
    } finally { Pop-Location }
    Write-Output "Test logs: $runRoot"
} finally {
    if ($started) { & $pgctl -D $dataRoot -m fast -w stop }
    if ($null -eq $savedUrl) { Remove-Item Env:BACKEND_TEST_DATABASE_URL -ErrorAction SilentlyContinue }
    else { $env:BACKEND_TEST_DATABASE_URL = $savedUrl }
}
