// Deploy the whole Aterriza market on testnet and run it end to end:
// a ZK-verified winner sells USDC to a bodega, once successfully and once with
// the bodega giving up (refund).
//
//   stellar contract build                  (from the repo root, first)
//   pnpm run testnet-sale                   (from zk/)
//
// Uses Stellar CLI identities `organizer` (event and circle admin), `winner`
// and `bodega`; no secret key is read by this script.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { Address } from "@stellar/stellar-sdk";
import * as snarkjs from "snarkjs";
import { addressField, be32, hash, merkle, proofHex, randomSecret } from "./lib.mjs";

const USDC = "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA"; // Circle testnet USDC
const USDC_ASSET = "USDC:GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";
// Trustless Work escrow already installed on testnet.
const TW_WASM = "7c3f7b2af92ad86092708b23babf80f9e1308d7f3ce18b703b9499192ecc934b";
// Receiver of the Trustless Work 0.3% fee seen in its testnet releases.
// The escrow contract does not enforce it: confirm with Trustless Work.
const TW_FEE = process.env.TW_FEE ?? "GA6KH5VWPCHBOEF63X57SPX6T4H366YFFKKGCVDBTXT2N7JVL6PJCK7G";

const UNIT = 10_000_000n;
const STAKE = 5n * UNIT;
const SALE = 2n * UNIT;

const path = (p) => fileURLToPath(new URL(p, import.meta.url));
const wasm = (name) => path(`../target/wasm32v1-none/release/aterriza_${name}.wasm`);
const stellar = (...args) =>
  execFileSync("stellar", args, { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] }).trim();
const invoke = (id, source, ...args) =>
  stellar("contract", "invoke", "--id", id, "--source-account", source, "--network", "testnet", "--", ...args);
const read = (...args) => JSON.parse(invoke(...args));
const deploy = (name, ...args) =>
  stellar("contract", "deploy", "--wasm", wasm(name), "--source-account", "organizer", "--network", "testnet", "--", ...args);
const step = (text) => console.log(`\n=== ${text}`);

function identity(name) {
  try {
    return stellar("keys", "address", name);
  } catch {
    stellar("keys", "generate", name, "--network", "testnet", "--fund");
    return stellar("keys", "address", name);
  }
}

step("accounts");
const organizer = identity("organizer");
const winner = identity("winner");
const bodega = identity("bodega");
for (const name of ["winner", "bodega"]) {
  stellar("tx", "new", "change-trust", "--source-account", name, "--line", USDC_ASSET, "--network", "testnet");
}
const usdc = (who) => BigInt(read(USDC, "organizer", "balance", "--id", who));
const needed = SALE * 2n + (usdc(bodega) < STAKE ? STAKE : 0n);
if (usdc(winner) < needed) {
  console.log(`\nThe winner account needs test USDC. Get 20 USDC (Stellar Testnet) at
  https://faucet.circle.com
  address: ${winner}
Then run this script again.`);
  process.exit(1);
}
if (usdc(bodega) < STAKE) {
  stellar("tx", "new", "payment", "--source-account", "winner", "--destination", bodega,
    "--asset", USDC_ASSET, "--amount", String(STAKE), "--network", "testnet");
}

step("contracts");
const credential = deploy("credential", "--issuer", organizer);
const config = {
  admin: organizer,
  token: USDC,
  tw_wasm_hash: TW_WASM,
  tw_fee: TW_FEE,
  credential,
  min_stake: String(STAKE),
  penalty_bps: 100,
  order_max_basic: String(50n * UNIT),
  day_max_basic: String(100n * UNIT),
  order_max_verified: String(250n * UNIT),
  day_max_verified: String(500n * UNIT),
  accept_secs: 900,
  pay_secs: 1800,
  confirm_secs: 86400,
};
// This script keeps the CLI identity as admin, so the activation key is never used.
const market = deploy("market", "--config", JSON.stringify(config), "--setup_key", "00".repeat(32));
const resolver = deploy("resolver", "--market", market);
invoke(market, "organizer", "set_resolver", "--resolver", resolver);
console.log({ credential, market, resolver });

step("the organizer registers the winner; the winner proves it in zero knowledge");
const secret = randomSecret();
const { siblings } = merkle([hash(secret)], 0);
const field = (a) => addressField(new Address(a).toScVal().toXDR());
const { proof, publicSignals } = await snarkjs.groth16.fullProve(
  { secret, index: 0, siblings, scope: await field(credential), account: await field(winner) },
  path("build/human.wasm"),
  path("build/human.zkey"),
);
const [root, nullifier] = publicSignals.map(be32);
invoke(credential, "organizer", "publish", "--root", root, "--members", JSON.stringify([be32(hash(secret))]));
invoke(credential, "winner", "verify", "--account", winner, "--proof", JSON.stringify(proofHex(proof)), "--root", root, "--nullifier", nullifier);

step("the bodega joins the circle with a stake and the admin approves it");
invoke(market, "bodega", "join",
  "--merchant", bodega,
  "--name", "Bodega de prueba",
  "--area", "Rimac",
  "--rate", "340",
  "--methods", "3",
  // Placeholder key: the web app will use the bodega's real encryption key.
  "--box_key", randomBytes(32).toString("hex"),
  "--stake", String(STAKE));
invoke(market, "organizer", "set_active", "--merchant", bodega, "--active", "true");

const sell = () =>
  read(market, "winner", "sell",
    "--user", winner,
    "--merchant", bodega,
    "--amount", String(SALE),
    "--min_pen", "680",
    "--method", "1",
    // Placeholder for the encrypted Yape number.
    "--details", randomBytes(48).toString("hex"));

step("sale 1: accept (opens a Trustless Work escrow), pay, confirm");
const first = sell();
invoke(market, "bodega", "accept", "--id", String(first));
const escrow1 = read(market, "organizer", "order", "--id", String(first)).escrow;
invoke(market, "bodega", "mark_paid", "--id", String(first));
invoke(market, "winner", "confirm", "--id", String(first));

step("sale 2: the bodega accepts and gives up, the winner is refunded");
const second = sell();
invoke(market, "bodega", "accept", "--id", String(second));
const escrow2 = read(market, "organizer", "order", "--id", String(second)).escrow;
invoke(market, "bodega", "give_up", "--id", String(second));

step("result");
const result = {
  credential,
  market,
  resolver,
  escrows: [escrow1, escrow2],
  orders: [first, second].map((id) => read(market, "organizer", "order", "--id", String(id)).status),
  usdc: { winner: String(usdc(winner)), bodega: String(usdc(bodega)) },
  bodega: read(market, "organizer", "merchant", "--merchant", bodega),
};
console.log(result);
writeFileSync(path("../deployment.testnet.json"), JSON.stringify(result, null, 2) + "\n");
process.exit(0);
