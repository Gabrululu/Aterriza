// Cash-out through the winner's own P2P.me account: USDC leaves Stellar with
// Circle's CCTP and arrives on Base. Circle's Forwarding Service submits the
// Base side and takes its fee from the amount. Testnet only.
import { keccak_256 } from "@noble/hashes/sha3.js";
import { Address, rpc } from "@stellar/stellar-sdk";
import { readContract } from "./chain";
import { config } from "./config";
import { coded } from "./errors";
import { Session, send } from "./session";

// Keep in step with relayer/invoke.mjs, which only pays for this route.
const TOKEN_MESSENGER = "CDNG7HXAPBWICI2E3AUBP3YZWZELJLYSB6F5CC7WLDTLTHVM74SLRTHP";
const BASE_DOMAIN = 6;
const STANDARD_FINALITY = 2000; // Fast Transfer does not exist from Stellar.
const FORWARD_HOOK = "cctp-forward".padEnd(32, "\0"); // Forwarding Service, version 0.
const IRIS = "https://iris-api-sandbox.circle.com";
export const BASE_EXPLORER = "https://sepolia.basescan.org";

const { token } = config.deployment;
const server = new rpc.Server(config.rpcUrl);

export interface Transfer {
  hash: string;
  amount: string;
  fee: string;
  to: string;
  baseTx?: string;
}

/** An EVM address, or null. Mixed case must pass the EIP-55 checksum. */
export function parseEvm(input: string): string | null {
  const address = input.trim();
  if (!/^0x[0-9a-fA-F]{40}$/.test(address) || /^0x0{40}$/.test(address)) return null;
  const hex = address.slice(2);
  const lower = hex.toLowerCase();
  if (hex === lower || hex === hex.toUpperCase()) return address;
  const hash = keccak_256(new TextEncoder().encode(lower));
  const good = [...lower].every((c, i) => {
    const nibble = i % 2 ? hash[i >> 1] & 15 : hash[i >> 1] >> 4;
    return hex[i] === (nibble >= 8 ? c.toUpperCase() : c);
  });
  return good ? address : null;
}

/** CCTP carries six decimals; Stellar USDC has seven. The last one stays behind. */
export const sendable = (amount: bigint) => amount - (amount % 10n);

/** What Circle takes from `amount`, in Stellar units. */
export async function transferFee(amount: bigint): Promise<bigint> {
  const res = await fetch(`${IRIS}/v2/burn/USDC/fees/27/${BASE_DOMAIN}?forward=true`);
  const list = res.ok ? ((await res.json()) as { finalityThreshold: number; minimumFee: number; forwardFee: { high: number } }[]) : [];
  const fee = list.find((f) => f.finalityThreshold === STANDARD_FINALITY);
  if (!fee) throw coded("N-04", ["No pudimos saber cuánto cuesta el envío.", "We could not get the transfer fee."], ["Inténtalo en unos minutos.", "Try again in a few minutes."]);
  const protocol = (amount * BigInt(Math.ceil(fee.minimumFee * 100))) / 1_000_000n;
  return BigInt(fee.forwardFee.high) * 10n + protocol;
}

/** Two signatures: allow Circle's contract to take the amount, then send it. */
export async function sendToBase(session: Session, amount: bigint, fee: bigint, to: string): Promise<Transfer> {
  const allowance = BigInt(
    await readContract(token, "allowance", new Address(session.address).toScVal(), new Address(TOKEN_MESSENGER).toScVal()),
  );
  // Skipped when a previous attempt got this far.
  if (allowance < amount) {
    const { sequence } = await server.getLatestLedger();
    await send(session, token, "approve", {
      from: session.address,
      spender: TOKEN_MESSENGER,
      amount,
      expiration_ledger: sequence + 720, // about an hour
    });
  }
  const recipient = Buffer.alloc(32);
  recipient.set(Buffer.from(to.slice(2), "hex"), 12);
  const { hash } = await send(session, TOKEN_MESSENGER, "deposit_for_burn_with_hook", {
    caller: session.address,
    amount,
    destination_domain: BASE_DOMAIN,
    mint_recipient: recipient,
    burn_token: token,
    destination_caller: Buffer.alloc(32),
    max_fee: fee,
    min_finality_threshold: STANDARD_FINALITY,
    hook_data: Buffer.from(FORWARD_HOOK),
  });
  const transfer = { hash, amount: amount.toString(), fee: fee.toString(), to };
  save(session.address, [transfer, ...transfers(session.address)].slice(0, 10));
  return transfer;
}

// The history lives in this browser; the chains are the record.
const key = (owner: string) => `aterriza:cctp:${owner}`;

export const transfers = (owner: string): Transfer[] => JSON.parse(localStorage.getItem(key(owner)) ?? "[]");
const save = (owner: string, list: Transfer[]) => localStorage.setItem(key(owner), JSON.stringify(list));

/** Ask Circle where a transfer is. Returns the Base transaction once it exists. */
export async function arrival(owner: string, hash: string): Promise<{ baseTx?: string; failed: boolean }> {
  // 404 until Circle has seen the Stellar transaction.
  const res = await fetch(`${IRIS}/v2/messages/27?transactionHash=${hash}`);
  if (!res.ok) return { failed: false };
  const message = ((await res.json()) as { messages?: { forwardState?: string; forwardTxHash?: string }[] }).messages?.[0];
  const failed = message?.forwardState === "FAILED";
  const baseTx = failed ? undefined : message?.forwardTxHash;
  if (baseTx) save(owner, transfers(owner).map((t) => (t.hash === hash ? { ...t, baseTx } : t)));
  return { baseTx, failed };
}
