// What stays on this device: the identity secret behind the ZK proof, and each
// shop's key for reading the payment details sent to it.
import { UserError, t } from "./i18n";
import { Address } from "@stellar/stellar-sdk";
import { Buffer } from "buffer";
import { DEPTH, addressField, be32, hash, merkle, proofHex, randomSecret } from "aterriza-zk/lib";
import wasmUrl from "../../zk/build/human.wasm?url";
import zkeyUrl from "../../zk/build/human.zkey?url";
import nacl from "tweetnacl";

const ID_KEY = "aterriza:identity";

function identitySecret(): bigint {
  let saved = localStorage.getItem(ID_KEY);
  if (!saved) localStorage.setItem(ID_KEY, (saved = randomSecret().toString()));
  return BigInt(saved);
}

/** The public code a person gives the organizer to be registered. */
export const registrationCode = () => be32(hash(identitySecret()));

export const isRegistered = (members: string[]) => members.includes(registrationCode());

/** Root of the tree the organizer publishes for this member list. */
export const rootOf = (members: string[]) =>
  be32(merkle(members.map((m) => BigInt(`0x${m}`))).root);

const field = (address: string) => addressField(new Uint8Array(new Address(address).toScVal().toXDR()));

/** Prove "I am one of `members`" for `account`, without saying which one. */
export async function prove(credentialId: string, account: string, members: string[]) {
  const index = members.indexOf(registrationCode());
  if (index < 0) throw new UserError(t("Tu código todavía no está en la lista del organizador.", "Your code is not on the organizer's list yet."));
  const { siblings } = merkle(members.map((m) => BigInt(`0x${m}`)), index);
  if (siblings.length !== DEPTH) throw new UserError(t("La lista de personas tiene un problema. Avisa al organizador.", "There is a problem with the list of people. Tell the organizer."));

  // Heavy and only needed here.
  const { groth16 } = await import("snarkjs");
  const { proof, publicSignals } = await groth16.fullProve(
    {
      secret: identitySecret(),
      index,
      siblings,
      scope: await field(credentialId),
      account: await field(account),
    },
    wasmUrl,
    zkeyUrl,
  );
  const [root, nullifier] = publicSignals.map((s) => be32(s));
  const p = proofHex(proof);
  return {
    proof: { a: bytes(p.a), b: bytes(p.b), c: bytes(p.c) },
    root: bytes(root),
    nullifier: bytes(nullifier),
  };
}

export const bytes = (hex: string) => Buffer.from(hex, "hex");

const boxStorage = (shop: string) => `aterriza:box:${shop}`;

/** This device's key pair for a shop, created on first use. */
export function shopKeys(shop: string) {
  const saved = localStorage.getItem(boxStorage(shop));
  const pair = saved ? nacl.box.keyPair.fromSecretKey(bytes(saved)) : nacl.box.keyPair();
  if (!saved) localStorage.setItem(boxStorage(shop), Buffer.from(pair.secretKey).toString("hex"));
  return { publicKey: Buffer.from(pair.publicKey), secretKey: pair.secretKey };
}

/** Encrypt to the shop's key: ephemeral public key, nonce, ciphertext. */
export function seal(shopPublicKey: Uint8Array, text: string): Buffer {
  const ephemeral = nacl.box.keyPair();
  const nonce = nacl.randomBytes(nacl.box.nonceLength);
  const sealed = nacl.box(
    new TextEncoder().encode(text),
    nonce,
    new Uint8Array(shopPublicKey),
    ephemeral.secretKey,
  );
  return Buffer.concat([ephemeral.publicKey, nonce, sealed]);
}

export function unseal(shop: string, data: Uint8Array): string | null {
  const all = new Uint8Array(data);
  const opened = nacl.box.open(
    all.slice(56),
    all.slice(32, 56),
    all.slice(0, 32),
    shopKeys(shop).secretKey,
  );
  return opened ? new TextDecoder().decode(opened) : null;
}
