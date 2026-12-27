// Deploy a fresh Aterriza on testnet and write web/src/deployment.json, which
// the web app and the relayer read.
//
//   stellar contract build     (from the repo root, first)
//   pnpm run deploy            (from zk/)
//
// The CLI identity `organizer` deploys and starts as circle admin and credential
// issuer. Hand both over to the account you use in the web app with
// `pnpm run handoff <address>`.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Circle testnet USDC.
const USDC = "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA";
// Trustless Work escrow already installed on testnet, and the account seen
// receiving its 0.3% fee (not enforced by the escrow: confirm with them).
const TW_WASM = "7c3f7b2af92ad86092708b23babf80f9e1308d7f3ce18b703b9499192ecc934b";
const TW_FEE = process.env.TW_FEE ?? "GA6KH5VWPCHBOEF63X57SPX6T4H366YFFKKGCVDBTXT2N7JVL6PJCK7G";
const usdc = (n) => String(BigInt(n) * 10_000_000n);

const path = (p) => fileURLToPath(new URL(p, import.meta.url));
const stellar = (...args) =>
  execFileSync("stellar", args, { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] }).trim();
const net = ["--source-account", "organizer", "--network", "testnet"];
const deploy = (name, ...args) =>
  stellar("contract", "deploy", "--wasm", path(`../target/wasm32v1-none/release/aterriza_${name}.wasm`), ...net,
    ...(args.length ? ["--", ...args] : []));

const organizer = stellar("keys", "address", "organizer");
const prize = deploy("prize");
const credential = deploy("credential", "--issuer", organizer);
const market = deploy("market", "--config", JSON.stringify({
  admin: organizer,
  token: USDC,
  tw_wasm_hash: TW_WASM,
  tw_fee: TW_FEE,
  credential,
  // Small testnet amounts, so faucet USDC is enough for a demo.
  min_stake: usdc(5),
  penalty_bps: 100,
  order_max_basic: usdc(1),
  day_max_basic: usdc(2),
  order_max_verified: usdc(20),
  day_max_verified: usdc(50),
  accept_secs: 900,
  pay_secs: 1800,
  confirm_secs: 86400,
}));
const resolver = deploy("resolver", "--market", market);
stellar("contract", "invoke", "--id", market, ...net, "--", "set_resolver", "--resolver", resolver);

const deployment = { prize, credential, market, resolver, token: USDC };
writeFileSync(path("../web/src/deployment.json"), JSON.stringify(deployment, null, 2) + "\n");
console.log(deployment);
