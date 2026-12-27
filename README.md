# Aterriza

Event prizes that land in Peruvian soles. A winner who only has a phone claims the prize with a fingerprint, sells the USDC to a neighborhood shop (bodega) and gets paid by Yape or in cash. No seed phrase, no exchange account.

Built for **Stellar Hacks: Full Orbit** (DoraHacks). Started from scratch on 2026-12-16; every line in this repo was written during the submission period. Runs on **Stellar testnet**.

**Live demo (testnet):** https://aterriza.mintedinpe.workers.dev · [on-chain evidence](TESTNET.md)

## The problem

Community organizers pay small prizes in crypto. To spend one, the winner has to install a wallet, keep a seed phrase, move the funds to an exchange and pass its onboarding. For a few dollars, that is where most prizes die. The bodega on the corner already takes Yape and cash every day.

## How it works

1. **Organizer** funds up to 20 prizes with one signature and sends each winner a link.
2. **Winner** opens the link. A passkey creates a smart account and the prize lands in it. A relayer pays the fee.
3. **Winner sells** USDC to a bodega, picked from the app or by scanning the QR on its counter. The winner chooses Yape, Plin, another phone wallet or bank app, or cash; the phone number and app are encrypted to that bodega. Peruvian wallets and bank apps pay each other by phone number, so the contract only needs to know "to a phone" or "cash".
4. **Bodega accepts.** The USDC moves into a [Trustless Work](https://www.trustlesswork.com/) escrow. The bodega pays soles off-chain and the winner confirms, which releases the escrow.
5. **Higher limits, only when needed.** The organizer registers people once. A winner proves "I am one of them" in zero knowledge, without saying which one, and the proof is verified on-chain.

If something goes wrong: an unpaid order refunds the winner, with compensation taken from the bodega's stake; a "paid but nothing arrived" dispute goes to the organizer, who can only send the funds to the winner or to that bodega.

## Made for people who have never used crypto

- A public landing page explains the flow and converts dollars to soles before anyone signs in.
- The app speaks plain Spanish and English (switch on every page, or `?lang=en`): fingerprint or face, "digital dollars", deposit, steps you can follow.
- The **reference exchange rate** (mid-market, updated daily, from [ExchangeRate-API](https://www.exchangerate-api.com) with [currency-api](https://github.com/fawazahmed0/exchange-api) as fallback) is only a guide. Each bodega sets its own price, the app shows how far it is from the reference, and the contract enforces the minimum the winner saw.

## For the bodega

- Sign in with a **passkey**, or with **Freighter, LOBSTR, xBull or Albedo**.
- Print its **QR**: it opens the app with that bodega already chosen.
- No USDC needed to start: the organizer can **sponsor the stake**, and gets it back.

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

## How to run

Needs Rust with the `wasm32v1-none` target, Stellar CLI 30+, Node 22.12+ and pnpm 10+. Commands are for PowerShell, from the repo root.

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

Test USDC comes from [faucet.circle.com](https://faucet.circle.com) (Stellar testnet). The CLI identity needs a trustline first:

```powershell
stellar tx new change-trust --source-account organizer --network testnet `
  --line USDC:GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5
stellar keys address organizer     # paste this address in the faucet
```

Open `#/organizador` in the web app, sign in, copy the command it shows and run it in `zk/`:

```powershell
pnpm run handoff <your address> 15
```

This sends that account USDC and makes it circle admin and credential issuer. It works once per deployment.

### Walk through it

Use a separate browser profile for each role (organizer, winner, bodega), since each keeps its own session and keys.

1. Bodega (`#/bodega`): sign up. Organizer: sponsor the stake and approve it.
2. Organizer: create prizes and copy a link. Winner: open it and claim.
3. Winner: copy your code. Organizer: paste it under registered people and publish. Winner: verify.
4. Winner: sell. Bodega: accept, pay, mark as paid. Winner: confirm.

## Tests

```powershell
.\scripts\fetch-tw-wasm.ps1     # the deployed Trustless Work escrow, for local tests
cargo test
cd relayer; pnpm test
```

Testnet transactions of a full sale and a full refund are in [TESTNET.md](TESTNET.md).

## Limitations

This is a hackathon prototype; do not use it with real money.

- The ZK trusted setup has a **single contributor**. Production needs a public ceremony.
- The organizer is **trusted to register each person once** and there is no revocation (one credential contract per event).
- The soles payment happens off-chain, so a dispute needs the organizer's judgment.
- The 0.3% Trustless Work fee receiver was taken from observed testnet releases; it is not confirmed by their documentation.
- `smart-account-kit` has not had an independent audit.
- A prize link is a bearer secret: whoever opens it first can claim it.
- The winner's ZK secret and the bodega's decryption key live in that browser. A bodega can switch devices; open orders' phone numbers are then unreadable.
- Lists and orders are read directly from the contract, so the app shows the newest 40 orders. An indexer comes next.

## Legal note

Aterriza delivers prizes and connects people with neighborhood shops. It does not promise "no KYC": verification is asked when limits require it, and operating this with real money would need legal review.

## License

MIT
