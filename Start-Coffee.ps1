$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
if (-not (Test-Path -LiteralPath '.env')) {
    $bytes = New-Object byte[] 32
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    $secret = -join ($bytes | ForEach-Object { $_.ToString('x2') })
    "COFFEE_DB_PASSWORD=$secret`nCOFFEE_PORT=8787" | Set-Content -LiteralPath '.env' -Encoding ASCII
}
docker compose up -d --build
if ($LASTEXITCODE -ne 0) { throw 'Docker startup failed' }
docker compose up -d --no-deps --force-recreate web
if ($LASTEXITCODE -ne 0) { throw 'Docker web recreation failed' }
$port = ((Get-Content -LiteralPath '.env' | Where-Object { $_ -match '^COFFEE_PORT=' }) -replace '^COFFEE_PORT=','')
if (-not $port) { $port = '8786' }
Write-Host "Coffee RO: http://127.0.0.1:$port/"
