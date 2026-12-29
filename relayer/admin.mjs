// Who may organize prizes on this relayer. A super admin (SUPER_ADMIN) approves
// the addresses that ask, from the web, so the list changes without a redeploy.
//
// Wallets prove who they are by signing a transaction that can never be sent: its
// sequence number is 0. The signature is checked here and nothing reaches Stellar.

import { randomBytes } from "node:crypto";
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { Keypair, StrKey, TransactionBuilder } from "@stellar/stellar-sdk";
import { HttpError } from "./validate.mjs";

const MAX_PENDING = 200;
const MAX_APPROVED = 500;
const PROOF_SECONDS = 900; // the web asks for 5 minutes; the rest is for wrong clocks
const SESSION_SECONDS = 3600;

export const isAddress = (a) => typeof a === "string" && StrKey.isValidEd25519PublicKey(a);

/**
 * The address that signed `xdr` for `action` on this website, and the note it
 * attached. `used` remembers proofs until they expire, so none works twice.
 */
export function verifyProof(xdr, { passphrase, host, action, used, now = Date.now() / 1000 }) {
  const no = (why) => new HttpError(401, `invalid signature: ${why}`);
  let tx;
  try {
    tx = TransactionBuilder.fromXDR(String(xdr), passphrase);
  } catch {
    throw no("not a transaction");
  }
  if (!tx.source || tx.sequence !== "0" || !isAddress(tx.source)) throw no("not a proof");
  const [op] = tx.operations;
  if (tx.operations.length !== 1 || op.type !== "manageData" || (op.source && op.source !== tx.source)) throw no("not a proof");
  if (op.name !== `${host} ${action}`) throw no("made for another website or action");
  const until = Number(tx.timeBounds?.maxTime ?? 0);
  if (!(until > now && until <= now + PROOF_SECONDS)) throw no("expired");
  const key = Keypair.fromPublicKey(tx.source);
  const hash = tx.hash();
  if (!tx.signatures.some((s) => key.verify(hash, typeof s.signature === "function" ? s.signature() : s.signature))) throw no("not signed by that address");
  const id = Buffer.from(hash).toString("hex");
  for (const [old, expires] of used) if (expires <= now) used.delete(old);
  if (used.has(id)) throw no("already used");
  used.set(id, until);
  return { address: tx.source, note: cleanNote(op.value) };
}

const cleanNote = (value) =>
  Buffer.from(value ?? []).toString("utf8").replace(/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "").trim().slice(0, 64);

/** Approved and waiting organizers, kept in a JSON file. */
export function organizerStore(file) {
  let data = { approved: {}, pending: {} };
  try {
    data = { ...data, ...JSON.parse(readFileSync(file, "utf8")) };
  } catch (e) {
    // Only a missing file means "nobody yet". A damaged one must not be overwritten.
    if (e.code !== "ENOENT") throw new Error(`cannot read the organizers file: ${e.message}`);
  }
  const save = () => {
    const tmp = `${file instanceof URL ? file.pathname : file}.tmp`;
    const target = file instanceof URL ? file.pathname : file;
    writeFileSync(tmp, JSON.stringify(data, null, 1));
    renameSync(tmp, target);
  };
  const rows = (group) => Object.entries(group).map(([address, info]) => ({ address, ...info })).sort((a, b) => a.at - b.at);

  return {
    approved: () => Object.keys(data.approved),
    status: (address) => (data.approved[address] ? "approved" : data.pending[address] ? "pending" : "none"),
    list: () => ({ approved: rows(data.approved), pending: rows(data.pending) }),
    request(address, note) {
      if (data.approved[address]) return;
      if (!data.pending[address] && Object.keys(data.pending).length >= MAX_PENDING) {
        throw new HttpError(429, "too many requests waiting for the admin");
      }
      data.pending[address] = { note, at: Date.now() };
      save();
    },
    approve(address) {
      if (!data.approved[address] && Object.keys(data.approved).length >= MAX_APPROVED) throw new HttpError(429, "organizer list is full");
      data.approved[address] = { note: data.pending[address]?.note ?? data.approved[address]?.note ?? "", at: Date.now() };
      delete data.pending[address];
      save();
    },
    reject(address) {
      delete data.pending[address];
      save();
    },
    remove(address) {
      delete data.approved[address];
      save();
    },
  };
}

/** Short-lived tokens, so the admin signs once and not on every click. */
export function sessions() {
  const open = new Map();
  return {
    start(address, now = Date.now() / 1000) {
      for (const [t, s] of open) if (s.until <= now) open.delete(t);
      const token = randomBytes(32).toString("hex");
      open.set(token, { address, until: now + SESSION_SECONDS });
      return { token, expiresIn: SESSION_SECONDS };
    },
    check(token, now = Date.now() / 1000) {
      const session = open.get(String(token));
      if (!session || session.until <= now) throw new HttpError(401, "admin session expired");
      return session.address;
    },
  };
}
