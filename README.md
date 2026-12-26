# Aterriza

Send a prize in USDC or XLM on Stellar. The winner opens a link, picks when to cash out, and lands in Peruvian soles. No wallet to create first, no address to share, no exchange account in between.

Built for **Stellar Hacks: Full Orbit** (DoraHacks). Started from scratch on 2026-12-16; every line in this repo was written during the submission period.

## The problem

Community organizers pay small prizes (workshops, bounties, challenges) in XLM or USDC. To receive one, a winner must create a wallet, send an address, and then go through an exchange with KYC to spend it in local currency. For a 20 USDC prize, that is too much friction and most of it gets lost along the way.

## How it works

1. **Organizer** locks the prize in the `prize` contract and gets a link. The link carries a one-time ed25519 secret key in the URL fragment (never sent to a server).
2. **Winner** opens the link. The app signs `(contract, prize id, destination)` with that key and a relayer submits `claim`, paying the fee. The destination is part of the signed message, so the relayer cannot redirect the funds.
3. The prize stays in the winner's account. A **"Cobrar en soles"** button is always available; the winner decides when to cash out.
4. If nobody claims before the deadline, the organizer takes the funds back with `reclaim`.

Cash-out routes (planned, in order of readiness):

- **Route A:** CCTP from Stellar to the winner's own P2P.me address on Base, then sell for soles via Yape/Plin in P2P.me.
- **Route B:** an in-app "Cobrar en soles" button through the P2PKit integrator layer (needs whitelisting by the P2P Protocol).

## Status

| Piece | State |
| --- | --- |
| `prize` contract (create / claim / reclaim) | Done, 14 unit tests passing |
| Testnet deployment | Deployed (see below) |
| Link key + claim signature helper (`scripts/prize.mjs`) | Done |
| End-to-end create + claim on testnet | Done (claim tx below) |
| Relayer for `claim` and account creation (`relayer/`) | Done, 16 unit tests; used in the live run below |
| Claim page with passkey smart account (`web/`) | Done, works end to end on testnet |
| Claim page + sponsored fees | Not yet |
| CCTP to P2P.me (Route A) | Not yet |
| Recovery policy module (guardians 2-of-3, delay, cancel) | Not yet |
| P2PKit integrator (Route B) | Not yet |

This table is updated as things land.

### Testnet

| | |
| --- | --- |
| Contract `prize` | `CBHCDHHT6ZM26QO2UP5CMNRNKLSBABSCOU5F2A4JGY7JECWNPCOYQSDS` |
| WASM hash | `44a55d06ea17db024173ccac8384adecb56d70348787ad1429f1e6a006f08fb3` |
| Upload tx | [`29ce4145...e9d4`](https://stellar.expert/explorer/testnet/tx/29ce4145846b0dc66d52df151c2ec2d755c3a6f7e3d122fe47ad32418033e9d4) |
| Deploy tx | [`38051a37...81b7`](https://stellar.expert/explorer/testnet/tx/38051a3711e809081e7a3ba14e6597d4a4b50a93ec1e97c18299422c7d4581b7) |
| Claim tx (prize 0, 10 XLM paid to the winner) | [`b6ea10cf...04fd`](https://stellar.expert/explorer/testnet/tx/b6ea10cf86e8d9534d38a9f55907db3503408977fae8847da4ea0824b1c604fd) |
| Claim through the web page (prize 1, 10 XLM, to a passkey smart account) | [`ef9ef7ff...c95e5`](https://stellar.expert/explorer/testnet/tx/ef9ef7ff22773bd416d56c33c007d145015b6e6ce72b9a4e3e6c7ee4d15c95e5) |
| Winner's passkey smart account | [`CDKQ24HY...2OJ2HV`](https://stellar.expert/explorer/testnet/contract/CDKQ24HYIJSPV3VDCTW62QMZK55VY6F7FETSEARYJJGECC2M4T2OJ2HV) |
| Native XLM token (SAC) | `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` |

## Contract: `prize`

| Function | Auth | What it does |
| --- | --- | --- |
| `create(organizer, token, amount, claim_key, expires_at) -> id` | organizer | Pulls `amount` of `token` into escrow |
| `claim(id, to, signature)` | none (signature is the proof) | Pays `to` if the signature over `claim_message(id, to)` is valid and the prize is open and unexpired |
| `reclaim(id)` | organizer | Refunds an unclaimed prize after expiry |
| `get(id)` | none | Reads the prize |
| `claim_message(id, to)` | none | The exact bytes to sign |

Design notes:

- **No admin, no upgrade path.** Funds can only leave through a valid `claim` or an organizer `reclaim` after expiry.
- **Destination-bound signatures.** The message is `"aterriza:claim:v1" || contract || id || destination`, so a signature works for one prize and one destination only.
- **One use.** Status moves `Open -> Claimed | Reclaimed`; there is no way back.
- **Fees by a relayer.** `claim` needs no signature from the destination, so a winner with an empty account can still receive.
- The link's secret key is a bearer secret: whoever has the link before the winner can claim. Send it over a channel you trust and keep deadlines short.

## Run it

You need Rust, the `wasm32v1-none` target, and the Stellar CLI.

```sh
rustup target add wasm32v1-none
cargo test                 # 13 tests
stellar contract build     # builds target/wasm32v1-none/release/aterriza_prize.wasm
```

## Try it on testnet

Needs the Stellar CLI, Node 22.12+ and pnpm 10+. PowerShell, from the repo root:

```powershell
pnpm install               # once, installs every JavaScript package
$C   = "CBHCDHHT6ZM26QO2UP5CMNRNKLSBABSCOU5F2A4JGY7JECWNPCOYQSDS"
$XLM = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC"

stellar keys generate organizer --network testnet --fund
stellar keys generate winner    --network testnet --fund
$W = stellar keys address winner

# 1. Organizer: make the link key and lock 10 XLM for 7 days
$PUB = node scripts\prize.mjs keygen
$EXP = [DateTimeOffset]::UtcNow.AddDays(7).ToUnixTimeSeconds()
stellar contract invoke --id $C --source-account organizer --network testnet -- create `
  --organizer organizer --token $XLM --amount 100000000 --claim_key $PUB --expires_at $EXP

# 2. Winner side: sign the claim for the winner's address (prize id 0)
$SIG = node scripts\prize.mjs sign $C 0 $W

# 3. Anyone relays it; here the organizer pays the fee
stellar contract invoke --id $C --source-account organizer --network testnet -- claim `
  --id 0 --to $W --signature $SIG

# Check
stellar contract invoke --id $XLM --source-account organizer --network testnet -- balance --id $W
```

`scripts/prize.mjs keygen` writes the link secret to `.link-key.json` (git-ignored). Never commit it.

## Claim page and relayer (testnet)

The winner opens the link, taps one button, and a passkey (fingerprint or face) creates a smart account that receives the prize. No wallet install, no seed phrase, no XLM needed.

- **`web/`**: Vite + React page built on [`smart-account-kit`](https://github.com/stellar/smart-account-kit) (OpenZeppelin smart accounts).
- **`relayer/`**: a small Node service that pays the fee for two things only. `POST /claim` takes `id`, `to` and `signature` and calls the prize contract; it cannot redirect a prize because the destination is inside the winner's signature. `POST /` sponsors the creation of one passkey smart account, and only accepts the exact deployment the kit produces, pinned to the approved account WASM, WebAuthn verifier and deployer. Both cap the fee and rate-limit by IP.
- Why our own relayer: the SDF testnet relayer only accepts browser requests from its own demo origin, so it cannot serve other sites.

Two things to know:

- `smart-account-kit` has not had an independent audit. Keep this on testnet or with small amounts.
- The link secret lives in the URL fragment (`#...`), so it is never sent to a server. It is removed from the address bar after a successful claim.

```powershell
# Terminal 1: relayer
stellar keys generate relayer --network testnet --fund
pnpm install; cd relayer
$env:RELAYER_SECRET    = (stellar keys secret relayer)
$env:PRIZE_CONTRACT_ID = "CBHCDHHT6ZM26QO2UP5CMNRNKLSBABSCOU5F2A4JGY7JECWNPCOYQSDS"
pnpm start

# Terminal 2: claim page
cd web; copy .env.example .env.local; pnpm run dev
```

Then lock a prize (see "Try it on testnet", using a fresh key file such as `.link-key-1.json`) and build its link:

```powershell
node scripts\prize.mjs link http://localhost:5173 $C 1 .link-key-1.json
```

## Legal note

Aterriza is a prize-delivery tool, not an exchange. It does not promise "no KYC": any verification required to convert to soles is done by the P2P platform the winner chooses to use.

## License

MIT
