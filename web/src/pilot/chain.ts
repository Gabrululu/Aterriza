// Mainnet side of the pilot. It has its own settings and passkey storage, so the
// deployed testnet app is not touched.
import { Account, Networks, TransactionBuilder, Contract, nativeToScVal, rpc, scValToNative, contract, Address, xdr } from "@stellar/stellar-sdk";
import { IndexedDBStorage, SmartAccountKit } from "smart-account-kit";
import { createPublicClient, erc20Abi, formatUnits, http, parseAbi, stringToHex } from "viem";
import { network } from "../p2p-test/cash-out.js";
import { tr } from "./lang";
import { at } from "./errors";

export interface Deployment {
  prize: string;
  token: string;
  tokenMessenger: string;
  accountWasmHash: string;
  webauthnVerifier: string;
  /** Who runs the relayer; receives the per-person fee. */
  operator: string;
}

// Written by scripts/mainnet-deploy.ps1; absent until then.
const files = import.meta.glob<Deployment>("./mainnet.json", { eager: true, import: "default" });
export const deployment: Deployment | undefined = files["./mainnet.json"];

export const RPC_URL = "https://mainnet.sorobanrpc.com";
export const RELAYER_URL: string = import.meta.env.VITE_RELAYER_URL || "http://localhost:8787";
export const MAX_USDC = 250; // unaudited account kit, real money: raise with care

const server = new rpc.Server(RPC_URL);
const READER = new Account("GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF", "0");

async function read(contractId: string, method: string, ...args: xdr.ScVal[]) {
  const tx = new TransactionBuilder(READER, { fee: "100", networkPassphrase: Networks.PUBLIC })
    .addOperation(new Contract(contractId).call(method, ...args))
    .setTimeout(30)
    .build();
  const sim = await server.simulateTransaction(tx);
  // The contract's own error number travels in the message.
  if (rpc.Api.isSimulationError(sim) || !sim.result) throw new Error(rpc.Api.isSimulationError(sim) ? sim.error : "La red no pudo leer el contrato.");
  return scValToNative(sim.result.retval);
}

export interface Prize {
  amount: bigint;
  expiresAt: number;
  status: "Open" | "Claimed" | "Reclaimed";
  token: string;
}

export async function getPrize(contractId: string, id: number): Promise<Prize> {
  const raw = await read(contractId, "get", nativeToScVal(id, { type: "u32" }));
  return {
    amount: BigInt(raw.amount),
    expiresAt: Number(raw.expires_at),
    status: Array.isArray(raw.status) ? raw.status[0] : raw.status,
    token: raw.token,
  };
}

export const usdcBalance = async (holder: string): Promise<bigint> =>
  BigInt(await read(deployment!.token, "balance", new Address(holder).toScVal()));

/** 7-decimal Stellar units as text. */
export const stellarUsdc = (v: bigint) => formatUnits(v, 7);

// ---------------------------------------------------------------- passkey account

export const kit = deployment
  ? new SmartAccountKit({
      rpcUrl: RPC_URL,
      networkPassphrase: Networks.PUBLIC,
      accountWasmHash: deployment.accountWasmHash,
      webauthnVerifierAddress: deployment.webauthnVerifier,
      relayerUrl: RELAYER_URL,
      storage: new IndexedDBStorage("aterriza-pilot"),
    })
  : null;

export async function restorePasskey(): Promise<string | null> {
  return (await kit!.connectWallet().catch(() => null))?.contractId ?? null;
}

export async function createPasskey(): Promise<string> {
  const created = await kit!.createWallet("Aterriza", tr("Ganador", "Vencedor", "Winner"), { autoSubmit: true });
  if (created.submitResult && !created.submitResult.success) throw new Error(created.submitResult.error.message);
  return created.contractId;
}

export async function usePasskey(): Promise<string> {
  try {
    const found = await kit!.connectWallet({ fresh: true }).catch(at("entrar"));
    if (found) return found.contractId;
    throw new Error("No encontré tu cuenta en este dispositivo.");
  } catch (e) {
    // The passkey exists but the account was never deployed (relayer off): finish it.
    const pending = /not found on-chain for credential ([\w-]+)/.exec((e as Error).message)?.[1];
    if (!pending) throw e;
    const { contractId, submitResult } = await kit!.credentials.deploy(pending, { autoSubmit: true });
    if (!submitResult?.success) throw new Error("No se pudo activar tu cuenta. Inténtalo otra vez.");
    return contractId;
  }
}

/** One passkey signature; the relayer pays the XLM. */
export async function sendWithPasskey(contractId: string, method: string, args: Record<string, unknown>): Promise<string> {
  const client = await contract.Client.from({ contractId, rpcUrl: RPC_URL, networkPassphrase: Networks.PUBLIC });
  const tx = await (client as unknown as Record<string, (a: unknown) => Promise<contract.AssembledTransaction<unknown>>>)[method](args);
  if (tx.simulation && rpc.Api.isSimulationError(tx.simulation)) throw new Error(tx.simulation.error);
  const sent = await kit!.signAndSubmit(tx);
  if (!sent.success) throw new Error(sent.error.message);
  return sent.hash;
}

export const latestLedger = async () => (await server.getLatestLedger()).sequence;
export const allowance = async (owner: string, spender: string) =>
  BigInt(await read(deployment!.token, "allowance", new Address(owner).toScVal(), new Address(spender).toScVal()));

// ---------------------------------------------------------------- Base

export const base = createPublicClient({ chain: network.chain, transport: http(network.rpc) });

export const baseUsdc = (holder: `0x${string}`) =>
  base.readContract({ address: network.usdc as `0x${string}`, abi: erc20Abi, functionName: "balanceOf", args: [holder] });

/** P2P.me's current sell price of a USDC in that currency, 6 decimals. No account needed. */
export async function sellPrice(currency: string): Promise<bigint> {
  const price = await base.readContract({
    address: network.diamond as `0x${string}`,
    abi: parseAbi([
      "struct Price { uint256 buyPrice; uint256 sellPrice; int256 buyPriceOffset; uint256 baseSpread; }",
      "function getPriceConfig(bytes32 currency) view returns (Price)",
    ]),
    functionName: "getPriceConfig",
    args: [stringToHex(currency, { size: 32 })],
  });
  return price.sellPrice;
}

/** Local money for an amount in Stellar units. */
export const local = (units: bigint, price: bigint) => (Number((units / 10n) * price) / 1e12).toFixed(2);

/** Free P2P.me merchants for that currency right now, or null if we could not ask. */
export async function merchantsAvailable(currency: string): Promise<number | null> {
  try {
    const res = await fetch(network.subgraph, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        query: "query($c: Bytes!) { circles(where: { currency: $c }) { metrics { circleStatus scoreState { availableMerchantsCount } } } }",
        variables: { c: stringToHex(currency, { size: 32 }) },
      }),
    });
    const { data } = await res.json();
    return (data.circles as { metrics: { circleStatus: string; scoreState: { availableMerchantsCount: string } } }[])
      .filter((c) => ["active", "bootstrap", "paused"].includes(c.metrics.circleStatus))
      .reduce((n, c) => n + Number(c.metrics.scoreState.availableMerchantsCount), 0);
  } catch {
    return null;
  }
}
