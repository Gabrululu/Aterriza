// Short prize links: `#/c/<prizeId>/<secret>`. The contract is the deployed one and
// the 32-byte signing seed is derived from a 16-byte secret, so neither travels.
import { Keypair, hash } from "@stellar/stellar-sdk";
import { Buffer } from "buffer";
import { parseLink, type ClaimLink } from "../link";

const SHORT = /^#\/c\/(\d{1,10})\/([A-Za-z0-9_-]{22})$/;
const DOMAIN = Buffer.from("aterriza:link:v1");

const seedOf = (secret: string) => hash(Buffer.concat([DOMAIN, Buffer.from(secret.replace(/-/g, "+").replace(/_/g, "/"), "base64")]));

/** 128 random bits, 22 characters. */
export const newSecret = () =>
  Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export const claimKey = (secret: string) => Keypair.fromRawEd25519Seed(seedOf(secret));

export const isClaimHash = (h: string) => h.startsWith("#/c/") || h.startsWith("#/claim/");

/** Links made before the short format carry the seed itself and keep working. */
export const claimPath = (contractId: string, id: number, secret: string) =>
  secret.length === 22 ? `#/c/${id}/${secret}` : `#/claim/${contractId}/${id}/${secret}`;

export function readLink(h: string, contractId: string): ClaimLink | null {
  const m = SHORT.exec(h);
  if (!m) return parseLink(h);
  const prizeId = Number(m[1]);
  return prizeId > 0xffffffff ? null : { contractId, prizeId, seed: seedOf(m[2]) };
}
