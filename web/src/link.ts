import { Address, Keypair } from "@stellar/stellar-sdk";
import { Buffer } from "buffer";

const DOMAIN = new TextEncoder().encode("aterriza:claim:v1");

export interface ClaimLink {
  contractId: string;
  prizeId: number;
  seed: Uint8Array;
}

function fromBase64Url(s: string): Uint8Array {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "=");
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

/** `#/claim/<contract>/<prizeId>/<seed>`; the fragment never leaves the browser. */
export function parseLink(hash: string): ClaimLink | null {
  const m = /^#\/claim\/(C[A-Z2-7]{55})\/(\d{1,10})\/([A-Za-z0-9_-]{43})$/.exec(hash);
  if (!m) return null;
  const prizeId = Number(m[2]);
  if (prizeId > 0xffffffff) return null;
  return { contractId: m[1], prizeId, seed: fromBase64Url(m[3]) };
}

/** Must match `PrizeContract::claim_message` in contracts/prize/src/lib.rs. */
export function claimMessage(contractId: string, prizeId: number, destination: string): Uint8Array {
  const parts = [
    DOMAIN,
    new Uint8Array(new Address(contractId).toScVal().toXDR()),
    new Uint8Array([prizeId >>> 24, (prizeId >>> 16) & 255, (prizeId >>> 8) & 255, prizeId & 255]),
    new Uint8Array(new Address(destination).toScVal().toXDR()),
  ];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

const ORGANIZER = new TextEncoder().encode("aterriza:organizer:v1");

/** `#/organizador/activar/<seed>`: the one-time link printed by the deployment. */
export function parseActivation(hash: string): Uint8Array | null {
  const m = /^#\/organizador\/activar\/([A-Za-z0-9_-]{43})$/.exec(hash);
  return m ? fromBase64Url(m[1]) : null;
}

/** Must match `MarketContract::activation_message`. */
export function signActivation(seed: Uint8Array, market: string, admin: string): Uint8Array {
  const message = Buffer.concat([
    Buffer.from(ORGANIZER),
    Buffer.from(new Address(market).toScVal().toXDR()),
    Buffer.from(new Address(admin).toScVal().toXDR()),
  ]);
  return Keypair.fromRawEd25519Seed(Buffer.from(seed)).sign(message);
}

export function signClaim(link: ClaimLink, destination: string): string {
  const kp = Keypair.fromRawEd25519Seed(Buffer.from(link.seed));
  const sig = kp.sign(Buffer.from(claimMessage(link.contractId, link.prizeId, destination)));
  return Array.from(sig, (b) => b.toString(16).padStart(2, "0")).join("");
}
