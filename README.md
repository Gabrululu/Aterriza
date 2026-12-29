# Aterriza

Event prizes that land in local currency, starting with Peruvian soles. A winner who only has a phone claims the prize with a fingerprint, sells the USDC to a neighborhood shop (bodega) and gets paid by Yape, Plin, a local transfer or in cash. No seed phrase, no exchange account.

Built for **Stellar Hacks: Full Orbit** (DoraHacks). Started from scratch on 2026-12-16; every line in this repo was written during the submission period. Runs on **Stellar testnet**.

**Live demo (testnet):** https://aterriza.mintedinpe.workers.dev · [on-chain evidence](TESTNET.md)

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

## The problem

Community organizers pay small prizes in crypto. To spend one, the winner has to install a wallet, keep a seed phrase, move the funds to an exchange and pass its onboarding. For a few dollars, that is where most prizes die. The bodega on the corner already takes Yape and cash every day.

## How it works

1. **Organizer** funds up to 20 prizes with one signature and sends each winner a link.
2. **Winner** opens the link. A passkey creates a smart account and the prize lands in it. A relayer pays the fee.
3. **Winner sells** USDC to a bodega, picked from the app or by scanning the QR on its counter. The winner chooses Yape, Plin, another phone wallet or bank app, or cash; the phone number and app are encrypted to that bodega. Peruvian wallets and bank apps pay each other by phone number, so the contract only needs to know "to a phone" or "cash".
4. **Bodega accepts.** The USDC moves into a [Trustless Work](https://www.trustlesswork.com/) escrow. The bodega pays in local currency off-chain and the winner confirms, which releases the escrow.
5. **Higher limits, only when needed.** The organizer registers people once. A winner proves "I am one of them" in zero knowledge, without saying which one, and the proof is verified on-chain.

If something goes wrong: an unpaid order refunds the winner, with compensation taken from the bodega's stake; a "paid but nothing arrived" dispute is settled by **2 of 3 arbiters** named by the organizer (by the organizer until they are named). Either way the funds can only go to the winner or to that bodega.

## Cash out on P2P.me (branch `p2pme`, testnet)

A second way out, offered in Peru: the winner sends USDC to their own [P2P.me](https://p2p.me) account on Base and sells it there.

1. They paste their Base address (checksum checked) and confirm it is theirs.
2. They approve and call `deposit_for_burn_with_hook` on Circle's CCTP contract on Stellar. The relayer pays the fee for those two calls, and only for USDC to Base.
3. Circle's Forwarding Service mints on Base and takes its fee from the amount.

On testnet the funds arrive on **Base Sepolia**, so selling them on P2P.me has not been tested. Mainnet needs Circle's mainnet contracts, the mainnet fee API and a review of this path with real, small amounts.

### Selling inside Aterriza (mainnet experiment, local only)

`web/p2p.html` is a test page that `vite build` leaves out. It signs in by email (thirdweb wallet) and sells USDC on Base for soles with P2P.me's official [cash-out files](https://docs.p2p.foundation/for-builders/cash-out-quickstart) (`web/src/p2p-test/`, MIT). No integrator contract is needed.

On 2026-12-28 one real order of 1 USDC for S/ 3.42 completed on **Base mainnet** (order 961611, about 10 minutes) and the soles arrived. The same day, 1 USDC sent from **Stellar mainnet** with Varial through CCTP reached that wallet as 0.94689 USDC ([Stellar](https://stellar.expert/explorer/public/tx/edb7d42e5269a207cc4db702af4abb944f879e5a473db57449d4ef3e67fd0d41), [Base](https://basescan.org/tx/0xe900024dd6587dcfd94e7b58e1bb95f63a779d31bea3853832bb0e4e9c250fb3)). The two legs were run separately: the sale used USDC sent directly on Base.

```
pnpm --filter aterriza-web dev   # then open http://localhost:5173/p2p.html
```

## Latin American countries

A selector switches currency, reference rate, payment apps and wording for Peru, Mexico, Colombia, Brazil, Argentina, Chile, Bolivia, Paraguay and Ecuador (`?country=MX` works in links). Each shop registers in one country and winners only see shops from theirs. The contracts did not change: a price is just a number per dollar, and the country travels as a prefix of the shop's area (`MX|Coyoacán`), so shops registered earlier read as Peru.

**Peru is the pilot.** The other countries are the same flow configured, not validated with local shops or local regulation.

## Made for people who have never used crypto

- A public landing page explains the flow and converts dollars to local currency before anyone signs in.
- The app speaks plain Spanish and English (switch on every page, or `?lang=en`): fingerprint or face, "digital dollars", deposit, steps you can follow.
- The **reference exchange rate** (mid-market, updated daily, from [ExchangeRate-API](https://www.exchangerate-api.com) with [currency-api](https://github.com/fawazahmed0/exchange-api) as fallback) is only a guide. Each bodega sets its own price, the app shows how far it is from the reference, and the contract enforces the minimum the winner saw.

## For the bodega

- Sign in with a **passkey**, or with **Varial (formerly Freighter), LOBSTR, xBull or Albedo**.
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
- The local-currency payment happens off-chain, so a dispute needs human judgment. The organizer chooses the arbiters and nothing proves they are independent. They cannot be replaced, so if two lose access, open disputes stay held unless the bodega gives up.
- "The payout account is in my name" is a declaration by the user; nobody verifies it.
- The 0.3% Trustless Work fee receiver was taken from observed testnet releases; it is not confirmed by their documentation.
- `smart-account-kit` has not had an independent audit.
- A prize link is a bearer secret: whoever opens it first can claim it.
- The winner's ZK secret and the bodega's decryption key live in that browser. A bodega can switch devices; open orders' phone numbers are then unreadable.
- Lists and orders are read directly from the contract, so the app shows the newest 40 orders. An indexer comes next.

## Roadmap

What is left before mainnet, including how to reduce the operator's control: [ROADMAP.md](ROADMAP.md).

## Legal note

Aterriza delivers prizes and connects people with neighborhood shops. It does not promise "no KYC": verification is asked when limits require it, and operating this with real money would need legal review.

## License

MIT
