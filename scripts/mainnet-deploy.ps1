# Deploys what the mainnet pilot needs: the prize contract and a passkey verifier.
# The smart-account and verifier WASM are already uploaded on mainnet (same hashes as testnet).
# This spends real XLM (about 14 on 2026-12-29, mostly the prize WASM upload).
#
#   stellar keys generate aterriza-main        # once; then send it about 25 XLM
#   stellar contract build                     # if target/ is not built
#   .\scripts\mainnet-deploy.ps1
param([string]$Identity = "aterriza-main")
$ErrorActionPreference = "Stop"
$root = Split-Path $PSScriptRoot -Parent
$out = Join-Path $root "web\src\pilot\mainnet.json"
$wasm = Join-Path $root "target\wasm32v1-none\release\aterriza_prize.wasm"
$net = @("--rpc-url", "https://mainnet.sorobanrpc.com", "--network-passphrase", "Public Global Stellar Network ; September 2015")

if (Test-Path $out) { throw "$out already exists: the pilot is deployed. Delete it only to deploy again." }
if (-not (Test-Path $wasm)) { throw "Build the contracts first: stellar contract build" }

function Run([string[]]$a) {
    $result = & stellar @a @net
    if ($LASTEXITCODE -ne 0) { throw "stellar $($a[0..1] -join ' ') failed" }
    return "$($result | Select-Object -Last 1)".Trim()
}

$address = & stellar keys address $Identity
if ($LASTEXITCODE -ne 0) { throw "No identity '$Identity'. Run: stellar keys generate $Identity" }
Write-Host "Deploying to MAINNET from $address"
if ((Read-Host "This spends real XLM. Type MAINNET to continue") -cne "MAINNET") { throw "Cancelled" }

$prizeHash = Run @("contract", "upload", "--wasm", $wasm, "--source-account", $Identity)
$prize = Run @("contract", "deploy", "--wasm-hash", $prizeHash, "--source-account", $Identity)
Write-Host "prize: $prize"
$verifier = Run @("contract", "deploy", "--wasm-hash", "e63a030d0f1a1481e36059a4837c433083b33e704c1f9625b7314795b6d72b76", "--source-account", $Identity)
Write-Host "verifier: $verifier"

# The operator receives the per-person fee in USDC, so it needs a trustline.
Run @("tx", "new", "change-trust", "--source-account", $Identity, "--line", "USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN") | Out-Null

$json = [ordered]@{
    prize            = $prize
    token            = "CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75"
    tokenMessenger   = "CAE2G5Z77UP7GYPYGFOWFGW7C7J6I4YP2AFGSADRKQY62SYUFLPNFTXL"
    accountWasmHash  = "c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1"
    webauthnVerifier = $verifier
    operator         = "$address".Trim()
} | ConvertTo-Json
[IO.File]::WriteAllText($out, "$json`n")
Write-Host "Saved $out (public ids only)."
