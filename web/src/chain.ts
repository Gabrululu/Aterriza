import {
  Account, Address, Contract, TransactionBuilder, nativeToScVal, rpc, scValToNative, xdr,
} from "@stellar/stellar-sdk";
import { config } from "./config";

/** The network answered, and the contract said no. */
export class ContractRefused extends Error {}

const server = new rpc.Server(config.rpcUrl);
// Read-only simulations do not need a real account.
const READER = new Account("GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF", "0");

export async function readContract(contractId: string, method: string, ...args: xdr.ScVal[]) {
  const tx = new TransactionBuilder(READER, {
    fee: "100",
    networkPassphrase: config.networkPassphrase,
  })
    .addOperation(new Contract(contractId).call(method, ...args))
    .setTimeout(30)
    .build();
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim) || !sim.result) {
    throw new ContractRefused(rpc.Api.isSimulationError(sim) ? sim.error : "no result");
  }
  return scValToNative(sim.result.retval);
}

export type PrizeStatus = "Open" | "Claimed" | "Reclaimed";

export interface Prize {
  token: string;
  amount: bigint;
  expiresAt: number;
  status: PrizeStatus;
}

export async function getPrize(contractId: string, id: number): Promise<Prize> {
  const raw = await readContract(contractId, "get", nativeToScVal(id, { type: "u32" }));
  // A unit enum comes back as ["Open"].
  const status = (Array.isArray(raw.status) ? raw.status[0] : raw.status) as PrizeStatus;
  return {
    token: raw.token,
    amount: BigInt(raw.amount),
    expiresAt: Number(raw.expires_at),
    status,
  };
}

export async function getTokenInfo(token: string) {
  const [symbol, decimals] = await Promise.all([
    readContract(token, "symbol"),
    readContract(token, "decimals"),
  ]);
  // The native XLM contract reports its symbol as "native".
  const name = String(symbol);
  return { symbol: name === "native" ? "XLM" : name, decimals: Number(decimals) };
}

export async function getBalance(token: string, holder: string): Promise<bigint> {
  return BigInt(await readContract(token, "balance", new Address(holder).toScVal()));
}

export function formatAmount(amount: bigint, decimals: number): string {
  const base = 10n ** BigInt(decimals);
  const whole = amount / base;
  const frac = (amount % base).toString().padStart(decimals, "0").replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : `${whole}`;
}
