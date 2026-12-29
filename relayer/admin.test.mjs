import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Account, Keypair, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { organizerStore, sessions, verifyProof } from "./admin.mjs";

const host = "aterriza.example";
const key = Keypair.random();

function proof({ signer = key, source = key, name = `${host} access`, value = "ETH Lima", seq = "-1", seconds = 300, passphrase = Networks.PUBLIC } = {}) {
  const tx = new TransactionBuilder(new Account(source.publicKey(), seq), { fee: "100", networkPassphrase: passphrase })
    .addOperation(Operation.manageData({ name, value }))
    .setTimeout(seconds)
    .build();
  tx.sign(signer);
  return tx.toXDR();
}
const check = (xdr, used = new Map()) => verifyProof(xdr, { passphrase: Networks.PUBLIC, host, action: "access", used });

test("a signed proof gives the address and note", () => {
  assert.deepEqual(check(proof()), { address: key.publicKey(), note: "ETH Lima" });
});

test("refuses forged, foreign, sendable or expired proofs", () => {
  for (const bad of [
    proof({ signer: Keypair.random() }),
    proof({ name: "evil.example access" }),
    proof({ name: `${host} admin` }),
    proof({ seq: "41" }),
    proof({ seconds: 3600 }),
    proof({ passphrase: Networks.TESTNET }),
    "not xdr",
  ]) {
    assert.throws(() => check(bad), /invalid signature/);
  }
});

test("a proof works once", () => {
  const used = new Map();
  const xdr = proof();
  check(xdr, used);
  assert.throws(() => check(xdr, used), /already used/);
});

test("request, approve, remove, and it survives a restart", () => {
  const file = join(mkdtempSync(join(tmpdir(), "org-")), "organizers.json");
  const store = organizerStore(file);
  const a = key.publicKey();
  store.request(a, "ETH Lima");
  assert.equal(store.status(a), "pending");
  assert.deepEqual(store.approved(), []);
  store.approve(a);
  assert.deepEqual(organizerStore(file).approved(), [a]);
  assert.equal(organizerStore(file).list().approved[0].note, "ETH Lima");
  store.remove(a);
  assert.equal(organizerStore(file).status(a), "none");
});

test("a damaged file is not silently replaced", () => {
  const file = join(mkdtempSync(join(tmpdir(), "org-")), "organizers.json");
  writeFileSync(file, "{broken");
  assert.throws(() => organizerStore(file), /cannot read/);
});

test("admin sessions expire", () => {
  const s = sessions();
  const { token } = s.start("G", 1000);
  assert.equal(s.check(token, 1001), "G");
  assert.throws(() => s.check(token, 1000 + 3601), /expired/);
  assert.throws(() => s.check("nope"), /expired/);
});
