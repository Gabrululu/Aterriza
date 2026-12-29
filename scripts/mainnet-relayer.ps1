# Runs the relayer on your own computer against mainnet, for the pilot.
# The secret key is read from the Stellar CLI into this process only; it is never printed or saved.
param([string]$Identity = "aterriza-main")
$ErrorActionPreference = "Stop"
$root = Split-Path $PSScriptRoot -Parent
$deployment = Join-Path $root "web\src\pilot\mainnet.json"
if (-not (Test-Path $deployment)) { throw "Run .\scripts\mainnet-deploy.ps1 first" }

$secret = & stellar keys secret $Identity
if ($LASTEXITCODE -ne 0) { throw "No identity '$Identity'" }
try {
    $env:RELAYER_SECRET = $secret
    $env:DEPLOYMENT_FILE = $deployment
    $env:NETWORK_PASSPHRASE = "Public Global Stellar Network ; September 2015"
    $env:RPC_URL = "https://mainnet.sorobanrpc.com"
    $env:ALLOWED_ORIGIN = "http://localhost:5173"
    & pnpm --filter aterriza-relayer start
}
finally {
    "RELAYER_SECRET", "DEPLOYMENT_FILE", "NETWORK_PASSPHRASE", "RPC_URL", "ALLOWED_ORIGIN" |
        ForEach-Object { Remove-Item "env:$_" -ErrorAction SilentlyContinue }
}
