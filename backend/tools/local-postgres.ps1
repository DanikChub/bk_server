param(
    [ValidateSet('start','stop','status')][string]$Action = 'start',
    [string]$PostgresBin = 'C:\Program Files\PostgreSQL\18\bin',
    [int]$Port = 55442
)
$ErrorActionPreference = 'Stop'
$backendRoot = Split-Path -Parent $PSScriptRoot
$localRoot = Join-Path $backendRoot '.local/postgres-dev'
$dataRoot = Join-Path $localRoot 'data'
$configFile = Join-Path $localRoot 'connection.json'
$envFile = Join-Path $backendRoot '.env'
$pgctl = Join-Path $PostgresBin 'pg_ctl.exe'
if (-not (Test-Path -LiteralPath $pgctl)) { throw "PostgreSQL binaries not found: $PostgresBin" }
if ($Action -ne 'start') {
    if (-not (Test-Path -LiteralPath $dataRoot)) { throw 'Local development cluster has not been initialized.' }
    if ($Action -eq 'stop') { & $pgctl -D $dataRoot -m fast -w stop }
    else { & $pgctl -D $dataRoot status }
    exit $LASTEXITCODE
}
$isNew = -not (Test-Path -LiteralPath $configFile)
if ($isNew -and (Test-Path -LiteralPath $envFile)) { throw 'backend/.env already exists. Refusing to overwrite it; configure your own PostgreSQL or move that file first.' }
New-Item -ItemType Directory -Path $localRoot -Force | Out-Null
if ($isNew) {
    $dbPassword = [Convert]::ToHexString([System.Security.Cryptography.RandomNumberGenerator]::GetBytes(24)).ToLowerInvariant()
    $adminPassword = 'local-' + [Convert]::ToHexString([System.Security.Cryptography.RandomNumberGenerator]::GetBytes(18)).ToLowerInvariant()
    $localConfig = @{ port = $Port; password = $dbPassword; initialized = $false }
    $passwordFile = Join-Path $localRoot 'init-password.tmp'
    Set-Content -LiteralPath $passwordFile -Value $dbPassword -Encoding utf8NoBOM
    try {
        & (Join-Path $PostgresBin 'initdb.exe') -D $dataRoot -U backend_local --auth=scram-sha-256 --pwfile=$passwordFile --no-locale -E UTF8 > (Join-Path $localRoot 'initdb.log') 2>&1
        if ($LASTEXITCODE -ne 0) { throw "initdb failed; inspect $localRoot/initdb.log" }
    } finally { Remove-Item -LiteralPath $passwordFile -ErrorAction SilentlyContinue }
    $localConfig | ConvertTo-Json | Set-Content -LiteralPath $configFile -Encoding utf8NoBOM
    @"
NODE_ENV=development
HOST=127.0.0.1
PORT=3002
DATABASE_URL=postgresql://backend_local:${dbPassword}@127.0.0.1:$Port/consulting_lk_dev
DATABASE_SSL=false
CORS_ORIGINS=http://localhost:3001,http://localhost:3000
SESSION_TTL_SECONDS=28800
BOOTSTRAP_USERNAME=admin
BOOTSTRAP_EMAIL=admin@local.test
BOOTSTRAP_PASSWORD=$adminPassword
"@ | Set-Content -LiteralPath $envFile -Encoding utf8NoBOM
} else {
    $localConfig = Get-Content -LiteralPath $configFile -Raw | ConvertFrom-Json
    if ($localConfig.port -ne $Port) { throw "This local cluster uses port $($localConfig.port). Pass -Port explicitly." }
    if (-not (Test-Path -LiteralPath $envFile)) { throw 'backend/.env is missing; recover it from your local configuration before starting.' }
}
& $pgctl -D $dataRoot status > $null 2>&1
if ($LASTEXITCODE -ne 0) {
    & $pgctl -D $dataRoot -l (Join-Path $localRoot 'postgres.log') -o "-h 127.0.0.1 -p $Port" -w start
    if ($LASTEXITCODE -ne 0) { throw 'Local PostgreSQL startup failed; an existing service was not modified.' }
}
$savedPassword = $env:PGPASSWORD
try {
    $env:PGPASSWORD = $localConfig.password
    $psql = Join-Path $PostgresBin 'psql.exe'
    if (-not $localConfig.initialized) {
        $exists = & $psql -X -h 127.0.0.1 -p $Port -U backend_local -d postgres -t -A -c "SELECT 1 FROM pg_database WHERE datname = 'consulting_lk_dev'"
        if ($LASTEXITCODE -ne 0) { throw 'Could not connect to the local PostgreSQL cluster.' }
        if ($exists -ne '1') {
            & (Join-Path $PostgresBin 'createdb.exe') -h 127.0.0.1 -p $Port -U backend_local -T template0 consulting_lk_dev
            if ($LASTEXITCODE -ne 0) { throw 'Development database creation failed.' }
        }
        $hasSchema = & $psql -X -h 127.0.0.1 -p $Port -U backend_local -d consulting_lk_dev -t -A -c 'SELECT to_regclass(''public."AbpUsers"'') IS NOT NULL'
        if ($LASTEXITCODE -ne 0) { throw 'Could not inspect development database.' }
        if ($hasSchema -ne 't') {
            & $psql -X -h 127.0.0.1 -p $Port -U backend_local -d consulting_lk_dev -v ON_ERROR_STOP=1 -f (Join-Path $backendRoot '../database/init.sql') > (Join-Path $localRoot 'schema.log') 2>&1
            if ($LASTEXITCODE -ne 0) { throw 'Legacy initialization failed; no existing tables were removed.' }
        }
    }
    foreach ($migration in @('004_next_runtime.sql', '005_runtime_statistics.sql', '006_account_recovery.sql')) {
        $migrationPath = Join-Path $backendRoot (Join-Path '../database/migrations' $migration)
        & $psql -X -h 127.0.0.1 -p $Port -U backend_local -d consulting_lk_dev -v ON_ERROR_STOP=1 -f $migrationPath *> (Join-Path $localRoot ($migration + '.log'))
        if ($LASTEXITCODE -ne 0) { throw "Runtime migration $migration failed." }
    }
    Push-Location $backendRoot
    try {
        & npm.cmd run build
        if ($LASTEXITCODE -ne 0) { throw 'Backend build failed.' }
        # Set the target explicitly: never let an edited .env redirect this setup into another database.
        $savedDatabaseUrl = $env:DATABASE_URL
        try {
            $env:DATABASE_URL = "postgresql://backend_local:$($localConfig.password)@127.0.0.1:$Port/consulting_lk_dev"
            & node --env-file-if-exists=.env dist/cli.js migrate
            if ($LASTEXITCODE -ne 0) { throw 'Backend infrastructure migration failed.' }
            if (-not $localConfig.initialized) {
                & node --env-file-if-exists=.env dist/cli.js bootstrap
                if ($LASTEXITCODE -ne 0) { throw 'Initial administrator creation failed.' }
                $localConfig.initialized = $true
                $localConfig | ConvertTo-Json | Set-Content -LiteralPath $configFile -Encoding utf8NoBOM
            }
        } finally {
            if ($null -eq $savedDatabaseUrl) { Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue }
            else { $env:DATABASE_URL = $savedDatabaseUrl }
        }
    } finally { Pop-Location }
    Write-Output "Development PostgreSQL ready on 127.0.0.1:$Port. Credentials are in ignored backend/.env. Start API: cd backend; npm run start:dev"
} finally {
    if ($null -eq $savedPassword) { Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue }
    else { $env:PGPASSWORD = $savedPassword }
}
