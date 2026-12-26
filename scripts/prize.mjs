#!/usr/bin/env node
// Aterriza helper for the claim-link key and the claim signature.
//
//   node prize.mjs keygen [file]
//       Makes a one-time ed25519 key for a prize link. Prints the PUBLIC key
//       (hex) to pass to `create`. The secret stays in <file> (default
//       .link-key.json, git-ignored) and is what the winner's link carries.
//
//   node prize.mjs sign <contractId> <prizeId> <destination> [file]
//       Signs the exact claim message the contract verifies. Prints the
//       signature (hex) to pass to `claim`.
//
//   node prize.mjs link <appUrl> <contractId> <prizeId> [file]
//       Prints the claim link. The secret goes in the URL fragment (#...),
//       which browsers never send to any server.
//
// It never touches an account secret: the organizer and the relayer sign
// their own transactions with the Stellar CLI.

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { Address, Keypair } from "@stellar/stellar-sdk";

const DOMAIN = Buffer.from("aterriza:claim:v1");
const DEFAULT_FILE = ".link-key.json";

/** Must match `PrizeContract::claim_message` in contracts/prize/src/lib.rs. */
export function claimMessage(contractId, prizeId, destination) {
  const id = Buffer.alloc(4);
  id.writeUInt32BE(prizeId);
  return Buffer.concat([
    DOMAIN,
    new Address(contractId).toScVal().toXDR(),
    id,
    new Address(destination).toScVal().toXDR(),
  ]);
}

function keygen(file = DEFAULT_FILE) {
  if (existsSync(file)) {
    throw new Error(`${file} already exists; refusing to overwrite a link key`);
  }
  const kp = Keypair.random();
  writeFileSync(
    file,
    JSON.stringify({ secretSeedHex: Buffer.from(kp.rawSecretKey()).toString("hex") }, null, 2),
    { mode: 0o600 },
  );
  console.log(Buffer.from(kp.rawPublicKey()).toString("hex"));
}

function sign(contractId, prizeIdArg, destination, file = DEFAULT_FILE) {
  const prizeId = Number(prizeIdArg);
  if (!Number.isInteger(prizeId) || prizeId < 0) throw new Error("bad prize id");
  const { secretSeedHex } = JSON.parse(readFileSync(file, "utf8"));
  const kp = Keypair.fromRawEd25519Seed(Buffer.from(secretSeedHex, "hex"));
  const sig = kp.sign(claimMessage(contractId, prizeId, destination));
  console.log(Buffer.from(sig).toString("hex"));
}

function link(appUrl, contractId, prizeIdArg, file = DEFAULT_FILE) {
  const prizeId = Number(prizeIdArg);
  if (!appUrl || !contractId || !Number.isInteger(prizeId) || prizeId < 0) {
    throw new Error("usage: link <appUrl> <contractId> <prizeId> [file]");
  }
  const { secretSeedHex } = JSON.parse(readFileSync(file, "utf8"));
  const seed = Buffer.from(secretSeedHex, "hex").toString("base64url");
  console.log(`${appUrl.replace(/\/$/, "")}/#/claim/${contractId}/${prizeId}/${seed}`);
}

const [cmd, ...args] = process.argv.slice(2);
try {
  if (cmd === "keygen") keygen(...args);
  else if (cmd === "sign") sign(...args);
  else if (cmd === "link") link(...args);
  else if (cmd) throw new Error(`unknown command: ${cmd}`);
  else console.log("usage: node prize.mjs keygen | sign <contract> <id> <destination> | link <appUrl> <contract> <id>");
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
