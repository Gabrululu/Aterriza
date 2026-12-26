# Fetch the Trustless Work single-release escrow wasm from Stellar testnet by its hash.
# It is not committed: the market deploys the code already on the network by this hash.
$hash = "7c3f7b2af92ad86092708b23babf80f9e1308d7f3ce18b703b9499192ecc934b"
$out = Join-Path $PSScriptRoot "..\tw\tw_escrow.wasm"
New-Item -ItemType Directory -Force (Split-Path $out) | Out-Null
stellar contract fetch --wasm-hash $hash --network testnet --out-file $out
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
$got = (Get-FileHash $out -Algorithm SHA256).Hash.ToLower()
if ($got -ne $hash) { Remove-Item $out; throw "hash mismatch: $got" }
Write-Host "OK: $out"
