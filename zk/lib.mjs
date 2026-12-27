// Off-chain half of the credential: identities, the issuer's Merkle tree,
// proofs, and their byte encoding for the Soroban contract.
// Runs in Node and, bundled, in the browser.
import { poseidon1, poseidon2 } from "poseidon-lite";

export const DEPTH = 16;
/** Scalar field of BN254: every circuit signal is smaller than this. */
export const FIELD = 21888242871839275222246405745257275088548364400416034343698204186575808495617n;

/** Poseidon over BN254 with the circomlib parameters, as the circuit uses it. */
export const hash = (...inputs) => (inputs.length === 1 ? poseidon1(inputs) : poseidon2(inputs));

export function randomSecret() {
  const bytes = crypto.getRandomValues(new Uint8Array(31));
  return BigInt("0x" + toHex(bytes));
}

/** Field element for an address: sha256 of its ScVal XDR, truncated to 31 bytes. */
export async function addressField(scValXdr) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", scValXdr));
  return BigInt("0x" + toHex(digest.slice(0, 31)));
}

/** Root and, for one leaf, its path in a fixed-depth tree padded with zeros. */
export function merkle(leaves, index) {
  if (leaves.length > 2 ** DEPTH) throw new Error("tree is full");
  let level = leaves.slice();
  let empty = 0n;
  let i = index ?? 0;
  const siblings = [];
  for (let d = 0; d < DEPTH; d++) {
    siblings.push(level[i ^ 1] ?? empty);
    const next = [];
    for (let j = 0; j < level.length; j += 2) {
      next.push(hash(level[j], level[j + 1] ?? empty));
    }
    empty = hash(empty, empty);
    level = next;
    i >>= 1;
  }
  return { root: level[0] ?? empty, siblings };
}

export function toHex(bytes) {
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export const be32 = (n) => BigInt(n).toString(16).padStart(64, "0");

// Soroban expects G1 as x || y and G2 as x.c1 || x.c0 || y.c1 || y.c0.
export const g1Hex = ([x, y]) => be32(x) + be32(y);
export const g2Hex = ([x, y]) => be32(x[1]) + be32(x[0]) + be32(y[1]) + be32(y[0]);

export const proofHex = (p) => ({ a: g1Hex(p.pi_a), b: g2Hex(p.pi_b), c: g1Hex(p.pi_c) });
