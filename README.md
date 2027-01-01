# Aterriza

**Hand out event prizes as links. Winners claim with a fingerprint and turn them into local money, not into a crypto homework assignment.**

An organizer funds up to 20 prizes with one signature and never asks for an address. A winner with only a phone opens a link, claims with a passkey (no wallet, no seed phrase, no XLM), sells the USDC to a neighborhood shop (bodega) and gets paid by Yape, Plin, a local transfer or in cash. Peru is the pilot.

Built for **Stellar Hacks: Full Orbit** (DoraHacks) by the founder of Minted in PE, a Peruvian builder community. Started from scratch on 2026-12-16, during the submission period.

- **Live demo (testnet):** https://aterriza.mintedinpe.workers.dev
- **On-chain evidence (testnet):** [full flow, contract ids and transactions](TESTNET.md)
- **Beyond testnet:** [a mainnet pilot with real money](#beyond-testnet-a-mainnet-pilot)

## Try it

Node 22.12+ and pnpm 10+. No Rust, no deployment, no secrets: this uses the contracts already on testnet and a relayer on your machine.

```bash
pnpm install
pnpm demo        # then open http://localhost:5173
```

`pnpm demo` creates a throwaway relayer account, funds it with Friendbot, and starts the relayer and the web app. To create prizes, open `#/organizador`, connect a testnet wallet and get test USDC from [faucet.circle.com](https://faucet.circle.com) (Stellar testnet). Use a separate browser profile for the winner.

<!-- Judge prize links: uncomment and paste testnet links, one use each.
**No wallet? Claim a prize we already funded** (testnet, each link works once):
- https://aterriza.mintedinpe.workers.dev/#/...
-->

## The problem

Community organizers pay small prizes in crypto. To spend one, the winner has to install a wallet, keep a seed phrase, move the funds to an exchange and pass its onboarding. For a few dollars, that is where most prizes die. The bodega on the corner already takes Yape and cash every day.

## Why it is different

Claim links that expire are easy to build on Stellar. The hard part is what the winner does next. Aterriza covers the whole path:

| Step | What usually happens | Aterriza |
| --- | --- | --- |
| Send the prize | Collect addresses one by one | One signature, one link per winner |
| Receive it | Install a wallet, keep a seed phrase, hold XLM | Passkey smart account, fee paid by a relayer |
| Spend it | Open an exchange account and learn to sell | Sell to a bodega, get paid in local currency |
| If it goes wrong | Hope | Escrow, bodega stake and 2-of-3 arbiters |
| Unclaimed prize | Lost or chased by hand | The organizer takes it back after expiry |

## How it works

1. **Organizer** funds up to 20 prizes with one signature and sends each winner a link.
2. **Winner** opens the link. A passkey creates a smart account and the prize lands in it. A relayer pays the fee.
3. **Winner sells** USDC to a bodega, picked from the app or by scanning the QR on its counter. The winner chooses Yape, Plin, another phone wallet or bank app, or cash; the phone number and app are encrypted to that bodega. Peruvian wallets and bank apps pay each other by phone number, so the contract only needs to know "to a phone" or "cash".
4. **Bodega accepts.** The USDC moves into a [Trustless Work](https://www.trustlesswork.com/) escrow. The bodega pays in local currency off-chain and the winner confirms, which releases the escrow.
5. **Higher limits, only when needed.** The organizer registers people once. A winner proves "I am one of them" in zero knowledge, without saying which one, and the proof is verified on-chain.

If something goes wrong: an unpaid order refunds the winner, with compensation taken from the bodega's stake; a "paid but nothing arrived" dispute is settled by **2 of 3 arbiters** named by the organizer (by the organizer until they are named). Either way the funds can only go to the winner or to that bodega.

## Beyond testnet: a mainnet pilot

After the testnet flow worked, the same prize contract was deployed to **Stellar mainnet** to test the idea with real money. It lives in the [`p2pme` branch](https://github.com/Gabrululu/Aterriza/tree/p2pme) ([PILOT.md](https://github.com/Gabrululu/Aterriza/blob/p2pme/PILOT.md)) and runs at https://aterriza.mintedinpe.com.

The winner claims on Stellar, moves the USDC to Base with Circle CCTP and sells it for local currency through [P2P.me](https://p2p.me), instead of through our bodega market.

| Evidence on Stellar mainnet | |
| --- | --- |
| Prize contract | [`CAYY54SE…ARLT`](https://stellar.expert/explorer/public/contract/CAYY54SETFDRDREP3WL7YIAU7ZMWPTYTZ5QU7O6CLLE6PTTTKFXTARLT) |
| A prize of 1.059 USDC claimed into a passkey account | [`9629e2d5…`](https://stellar.expert/explorer/public/tx/9629e2d5ce686683313e5aa684e1de5972e31df0f8189887b5941b43b4b520e0) |
| That USDC burned on Stellar to arrive on Base (CCTP) | [`ef583170…`](https://stellar.expert/explorer/public/tx/ef583170b40921626bd5cf1cb8e67ecf643967bdda91582d1a68186152ac4b9e) |

In the author's manual test, that sale ended with **S/ 3.47 in a Peruvian phone wallet**. The local payment happens off-chain, so this last step cannot be checked on a ledger.

The pilot adds organizer approval by an admin, Portuguese, sale in parts, terms and conditions and relayer balance alerts. It does not include the bodega market, the escrow or the ZK proof. It is unaudited, capped at 250 USDC per prize and meant for small amounts among trusted people. Its cash-out code uses P2P.me's MIT-licensed kit (`web/src/p2p-test/LICENSE.p2p`); only Peru has been used with real money.

## Made for people who have never used crypto

- A public landing page explains the flow and converts dollars to local currency before anyone signs in.
- The app speaks plain Spanish and English (switch on every page, or `?lang=en`): fingerprint or face, "digital dollars", deposit, steps you can follow.
- The **reference exchange rate** (mid-market, updated daily, from [ExchangeRate-API](https://www.exchangerate-api.com) with [currency-api](https://github.com/fawazahmed0/exchange-api) as fallback) is only a guide. Each bodega sets its own price, the app shows how far it is from the reference, and the contract enforces the minimum the winner saw.

## For the bodega

- Sign in with a **passkey**, or with **Varial (formerly Freighter), LOBSTR, xBull or Albedo**.
- Print its **QR**: it opens the app with that bodega already chosen.
- No USDC needed to start: the organizer can **sponsor the stake**, and gets it back.

## Latin American countries

A selector switches currency, reference rate, payment apps and wording for Peru, Mexico, Colombia, Brazil, Argentina, Chile, Bolivia, Paraguay and Ecuador (`?country=MX` works in links). Each shop registers in one country and winners only see shops from theirs. The contracts did not change: a price is just a number per dollar, and the country travels as a prefix of the shop's area (`MX|Coyoacán`), so shops registered earlier read as Peru.

**Peru is the pilot.** The other countries are the same flow configured, not validated with local shops or local regulation.

## Pieces

| Folder | What it is |
| --- | --- |
| `contracts/prize` | Prizes held until claimed with the key inside the link; batch creation |
| `contracts/market` | The circle of bodegas: stakes, sales, limits, Trustless Work escrows, disputes |
| `contracts/credential` | Groth16 (BN254) verification of the one-per-person proof |
| `contracts/resolver` | Dispute resolver role required by the escrow |
| `zk/` | Circom circuit, proving artifacts, deploy and testnet scripts |
| `relayer/` | Pays fees for claims, passkey accounts and listed calls of our contracts |
| `web/` | Landing page plus winner, bodega and organizer pages (React, smart-account-kit) |

Why each Stellar piece: passkey smart accounts (no seed phrase), native BN254 host functions (ZK verification without a third party), Circle USDC, and the Trustless Work escrow for the money in flight.

## Deploy your own copy

To try the app, `pnpm demo` above is enough. To deploy all contracts yourself you need Rust with the `wasm32v1-none` target, Stellar CLI 30+, Node 22.12+ and pnpm 10+. Commands are for PowerShell, from the repo root.

```powershell
pnpm install
rustup target add wasm32v1-none
stellar contract build

# Deploy everything on testnet (writes web/src/deployment.json)
stellar keys generate organizer --network testnet --fund    # skip if it exists
cd zk; pnpm run deploy; cd ..

# Terminal 1: relayer
stellar keys generate relayer --network testnet --fund      # skip if it exists
$env:RELAYER_SECRET = (stellar keys secret relayer)
cd relayer; pnpm start

# Terminal 2: web app on http://localhost:5173
cd web; pnpm run dev
```

### Become the organizer

`pnpm run deploy` prints a one-time **activation link** (also saved in `.link-key-organizer.json`, ignored by git). Open it in the web app, sign in and tap "Manage this event": that account becomes market admin and credential issuer, with no terminal commands. The signature is bound to the account, so it cannot be redirected to another one. Set `$env:APP_URL = "http://localhost:5173"` before deploying to get a local link.

Test USDC for prizes comes from [faucet.circle.com](https://faucet.circle.com) (Stellar testnet); the organizer screen shows the address to paste.

### Walk through it

**Arbiters (optional):** under "Complaint arbiters" on the organizer page, paste three accounts other than the organizer's. This is permanent. Each arbiter signs in, opens `#/organizador` and votes on open complaints.

Use a separate browser profile for each role (organizer, winner, bodega), since each keeps its own session and keys.

1. Bodega (`#/bodega`): sign up. Organizer: sponsor the stake and approve it.
2. Organizer: create prizes and copy a link. Winner: open it and claim.
3. Winner: copy your code. Organizer: paste it under registered people and publish. Winner: verify.
4. Winner: sell. Bodega: accept, pay, mark as paid. Winner: confirm.

## Tests

```bash
cargo test -p aterriza-prize -p aterriza-credential   # 20 tests, needs only Rust
cd relayer && pnpm test                               # 20 tests

# The market tests use the deployed Trustless Work escrow (needs Stellar CLI).
mkdir -p tw && stellar contract fetch --network testnet --out-file tw/tw_escrow.wasm \
  --wasm-hash 7c3f7b2af92ad86092708b23babf80f9e1308d7f3ce18b703b9499192ecc934b
cargo test                                            # adds 22 market tests
```

On Windows, `.\scripts\fetch-tw-wasm.ps1` does the download.

## Limitations

This is a hackathon prototype; do not use it with real money.

- The ZK trusted setup has a **single contributor**. Production needs a public ceremony.
- The organizer is **trusted to register each person once** and there is no revocation (one credential contract per event).
- The local-currency payment happens off-chain, so a dispute needs human judgment. The organizer chooses the arbiters and nothing proves they are independent. They cannot be replaced, so if two lose access, open disputes stay held unless the bodega gives up.
- "The payout account is in my name" is a declaration by the user; nobody verifies it.
- The 0.3% Trustless Work fee receiver was taken from observed testnet releases; it is not confirmed by their documentation.
- `smart-account-kit` has not had an independent audit.
- A prize link is a bearer secret: whoever opens it first can claim it.
- The winner's ZK secret and the bodega's decryption key live in that browser. A bodega can switch devices; open orders' phone numbers are then unreadable.
- Lists and orders are read directly from the contract, so the app shows the newest 40 orders. An indexer comes next.

## Roadmap

What is left before mainnet, including how to reduce the operator's control: [ROADMAP.md](ROADMAP.md).

## Error codes

Every failure in the app shows what happened, what to do and a short code. The technical detail is not shown to users: it is logged in the browser console as `[aterriza] <code>`.

| Code | Where it failed |
| --- | --- |
| `B-nn` | Market contract (`nn` is its `Error` value) |
| `C-nn` | Credential contract |
| `P-nn` | Prize contract |
| `S-429`, `S-FEE`, `S-403`, `S-502`, `S-504` | Relayer: rate limit, fee ceiling, call not sponsored, rejected, timed out |
| `N-01` to `N-04` | Offline, service unreachable, timeout, exchange rate unavailable |
| `H-01` to `H-04` | Passkey: not confirmed, wrong domain, not found, half created |
| `W-01` to `W-04` | Wallet: cancelled, not responding, no USDC trustline, no XLM |
| `X-00`, `X-01`, `X-UI` | Unknown, not enough balance, page failed to render |

## Legal note

Aterriza delivers prizes and connects people with neighborhood shops. It does not promise "no KYC": verification is asked when limits require it, and operating this with real money would need legal review.

## License

MIT
