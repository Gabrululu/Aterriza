// End-to-end check on testnet: deploy the credential contract, register one
// person, prove it in zero knowledge and verify the proof on-chain.
//
//   stellar contract build            (from the repo root, first)
//   node testnet-check.mjs [issuerIdentity] [accountIdentity]
//
// Identities are Stellar CLI names; no secret key is read by this script.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { Address } from "@stellar/stellar-sdk";
import * as snarkjs from "snarkjs";
import { addressField, be32, hash, merkle, proofHex, randomSecret } from "./lib.mjs";

const [issuer = "organizer", account = "winner"] = process.argv.slice(2);
const path = (p) => fileURLToPath(new URL(p, import.meta.url));
const stellar = (...args) =>
  execFileSync("stellar", args, { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] }).trim();
const field = (a) => addressField(new Address(a).toScVal().toXDR());

const issuerAddress = stellar("keys", "address", issuer);
const accountAddress = stellar("keys", "address", account);

console.log("1/4 deploying the credential contract");
const contract = stellar(
  "contract", "deploy",
  "--wasm", path("../target/wasm32v1-none/release/aterriza_credential.wasm"),
  "--source-account", issuer, "--network", "testnet",
  "--", "--issuer", issuerAddress,
);
console.log("    contract:", contract);

const invoke = (source, ...args) =>
  stellar("contract", "invoke", "--id", contract, "--source-account", source, "--network", "testnet", "--", ...args);

console.log("2/4 building the proof");
const secret = randomSecret();
const { siblings } = merkle([hash(secret)], 0);
const input = { secret, index: 0, siblings, scope: await field(contract), account: await field(accountAddress) };
const started = Date.now();
const { proof, publicSignals } = await snarkjs.groth16.fullProve(input, path("build/human.wasm"), path("build/human.zkey"));
console.log(`    done in ${Date.now() - started} ms`);
const [root, nullifier] = publicSignals.map(be32);

console.log("3/4 publishing the member list");
invoke(issuer, "publish", "--root", root, "--members", JSON.stringify([be32(hash(secret))]));

console.log("4/4 verifying on-chain");
invoke(account, "verify", "--account", accountAddress, "--proof", JSON.stringify(proofHex(proof)), "--root", root, "--nullifier", nullifier);
console.log("    level:", invoke(account, "level", "--account", accountAddress));
process.exit(0);
