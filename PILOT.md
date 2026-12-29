# Mainnet pilot (branch `p2pme`)

Real money: at most 250 USDC per prize, and only people you trust. The passkey
account kit is not audited. This is a separate site and relayer; the testnet app
on `main` is not touched.

## Run it locally

```powershell
.\scripts\mainnet-relayer.ps1          # terminal 1
pnpm --filter aterriza-web dev         # terminal 2, open http://localhost:5173/pilot.html
```

## Deploy it

Contracts are already on mainnet. `web/src/pilot/mainnet.json` holds public IDs
only: commit it, the build needs it.

### 1. Relayer (Railway: a new service, not the testnet one)

Start command: `node relayer/server.mjs`

| Variable | Value |
| --- | --- |
| `RELAYER_SECRET` | secret of the mainnet account that pays XLM fees |
| `BASE_GAS_KEY` | key of the small Base wallet that sends winners their gas |
| `DEPLOYMENT_FILE` | `web/src/pilot/mainnet.json` |
| `NETWORK_PASSPHRASE` | `Public Global Stellar Network ; September 2015` |
| `RPC_URL` | `https://mainnet.sorobanrpc.com` |
| `ALLOWED_ORIGIN` | `https://aterriza.mintedinpe.com` (no final `/`) |
| `SUPER_ADMIN` | your `G...` address: you approve organizers from the web (recommended) |
| `ALLOWED_ORGANIZERS` | optional, extra organizers fixed in settings, comma separated |
| `ORGANIZERS_FILE` | optional, defaults to `organizers.json` next to `GAS_BOOK_FILE` |
| `MAX_PAID_PER_HOUR` | optional, transactions paid per hour by everyone together (default 120) |
| `GAS_BOOK_FILE` | `/data/gas-book.json`, with a Railway volume mounted at `/data` |

Type the two secrets only in Railway. Without the volume, every redeploy forgets
who already received gas. Keep little money in both accounts: the relayer is
public, and anyone can make it spend fees up to its rate limits.

### 2. Web (Cloudflare, a second Worker: `aterriza-pilot`)

```powershell
$env:VITE_RELAYER_URL = "https://<your-relayer>.up.railway.app"
pnpm --filter aterriza-web build:pilot
npx wrangler deploy -c wrangler.pilot.jsonc
Remove-Item Env:VITE_RELAYER_URL
```

The site is published at `https://aterriza.mintedinpe.com` (a Cloudflare custom
domain; Wrangler creates the DNS record). Without `VITE_RELAYER_URL` the site
would call `localhost`.

### 3. thirdweb

In the dashboard, add `aterriza.mintedinpe.com` to the allowed domains of the
client ID.

## Organizers

With `SUPER_ADMIN` set, the relayer pays claims only for the admin's prizes, the
ones in `ALLOWED_ORGANIZERS` and the ones the admin approved. An organizer
connects a wallet and taps "Ask for access"; the admin connects theirs, taps
"Sign in as admin" and approves. The wallet signs a transaction with sequence
number 0: it moves nothing and is never sent. The list lives on the volume.
The panel also shows the two balances the relayer spends from (XLM for fees, ETH
on Base for gas), with their addresses, and marks them under 5 spendable XLM or
20 gas top-ups.
Removing someone stops their unclaimed prizes from being claimed here. Without
`SUPER_ADMIN` and `ALLOWED_ORGANIZERS`, anyone can organize.

## What the relayer pays for

Claims of USDC prizes of at least 0.5 USDC (and only for allowed organizers, see above), passkey account creation, and the winner's `approve` and CCTP transfer.
The gas budget on Base follows the prize's size, not what is transferred.

## Known limits

- Neither the app nor `smart-account-kit` has had a security audit. The
  OpenZeppelin account contracts have their own, of an earlier revision.
- A prize link is a bearer secret: whoever has it can claim.
- The winner's Base wallet is as safe as their email inbox.

## Before sharing a link

- Passkeys belong to a domain. Accounts created on `localhost` do not open on the
  new site: finish those on `localhost`.
- Prize links carry the domain too. Create the links you will send from the
  deployed site.
- The organizer's list of links lives in that browser. Do not clear its data
  while prizes are unclaimed.

## Error codes

Every error shows what happened, what to do, a code and a technical detail.
`H` passkey, `E` email wallet, `W` organizer wallet, `P` prize contract, `S` relayer,
`G` gas, `M` P2P.me sale, `N` network, `X` not recognized. The list is in
`web/src/pilot/errors.ts`.

## Organizer wallets

MetaMask, Varial (formerly Freighter), LOBSTR, xBull and Albedo
(`web/src/pilot/wallets.ts`). The account needs XLM, the USDC trustline and the
USDC for the prizes. MetaMask signs on Stellar mainnet only, through
`@metamask/connect-stellar` (version 0.3.0, young), and needs its browser
extension. Test each wallet with one small prize before relying on it.

## Countries

The winner picks where to be paid (`web/src/pilot/country.ts`): the eight in
P2P.me's `countries.js` (PEN, ARS, BRL, COP, BOB, ECU, VEN, NGN). India and
Indonesia are left out there. Only Peru has been used with real money.

## Big prizes

P2P.me limits each sale (the app reads the limit of the winner's account). The
whole prize travels to Base once, and the winner sells it in parts of at least
5 USDC; what is left stays in their wallet. The relayer gives gas in small
amounts, up to a budget that grows with the prize (51 sales at most). The cap is
`MAX_USDC` in `web/src/pilot/chain.ts`. Redeploy the relayer with the web.
