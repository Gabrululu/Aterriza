// Stellar mainnet -> the winner's wallet on Base, through Circle's CCTP, signed with Varial (formerly Freighter).
// The older @stellar/freighter-api package keeps working with Varial.
// Circle's Forwarding Service mints on Base and takes its fee from the amount.
import { getNetwork, requestAccess, signTransaction } from "@stellar/freighter-api";
import { Address, Asset, BASE_FEE, Contract, Networks, TransactionBuilder, nativeToScVal, rpc, scValToNative, xdr } from "@stellar/stellar-sdk";
import { Buffer } from "buffer";

const RPC_URL = "https://mainnet.sorobanrpc.com";
const HORIZON = "https://horizon.stellar.org";
const IRIS = "https://iris-api.circle.com";
const USDC_ISSUER = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const USDC = new Asset("USDC", USDC_ISSUER).contractId(Networks.PUBLIC);
const TOKEN_MESSENGER = "CAE2G5Z77UP7GYPYGFOWFGW7C7J6I4YP2AFGSADRKQY62SYUFLPNFTXL";
const BASE_DOMAIN = 6;
const STANDARD_FINALITY = 2000; // Fast Transfer does not exist from Stellar.
const FORWARD_HOOK = "cctp-forward".padEnd(32, "\0"); // Forwarding Service, version 0.

const server = new rpc.Server(RPC_URL);
const address = (a: string) => new Address(a).toScVal();
const i128 = (v: bigint) => nativeToScVal(v, { type: "i128" });
const u32 = (v: number) => nativeToScVal(v, { type: "u32" });
const bytes = (b: Buffer) => xdr.ScVal.scvBytes(b);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function connectVarial(): Promise<string> {
  const { address: account, error } = await requestAccess();
  if (error || !account) throw new Error("Varial no respondió. Desbloquéalo y acepta la conexión.");
  const net = await getNetwork();
  if (net.networkPassphrase !== Networks.PUBLIC) throw new Error("Cambia Varial a Mainnet (Public Network).");
  return account;
}

/** Balances as Horizon reports them. */
export async function stellarBalances(account: string): Promise<{ usdc: string; xlm: string }> {
  const res = await fetch(`${HORIZON}/accounts/${account}`);
  if (!res.ok) throw new Error("No pude leer la cuenta de Stellar.");
  const { balances } = (await res.json()) as { balances: { asset_type: string; asset_code?: string; asset_issuer?: string; balance: string }[] };
  return {
    usdc: balances.find((b) => b.asset_code === "USDC" && b.asset_issuer === USDC_ISSUER)?.balance ?? "0",
    xlm: balances.find((b) => b.asset_type === "native")?.balance ?? "0",
  };
}

/** What Circle takes, in Stellar units (7 decimals). */
export async function transferFee(amount: bigint): Promise<bigint> {
  const res = await fetch(`${IRIS}/v2/burn/USDC/fees/27/${BASE_DOMAIN}?forward=true`);
  const list = res.ok ? ((await res.json()) as { finalityThreshold: number; minimumFee: number; forwardFee: { high: number } }[]) : [];
  const fee = list.find((f) => f.finalityThreshold === STANDARD_FINALITY);
  if (!fee) throw new Error("No pude saber cuánto cuesta el envío. Inténtalo en unos minutos.");
  return BigInt(fee.forwardFee.high) * 10n + (amount * BigInt(Math.ceil(fee.minimumFee * 100))) / 1_000_000n;
}

/** Turns a transaction into a signed one. */
export type Sign = (xdr: string, address: string) => Promise<string>;

const signWithVarial: Sign = async (tx, address) => {
  const signed = await signTransaction(tx, { networkPassphrase: Networks.PUBLIC, address });
  if (signed.error || !signed.signedTxXdr) throw new Error("No se firmó en Varial.");
  return signed.signedTxXdr;
};

/** Simulates, asks the wallet to sign, sends and waits. `onSent` gets the hash as soon as it exists. */
export async function call(account: string, contract: string, method: string, args: xdr.ScVal[], onSent: (hash: string) => void = () => {}, sign: Sign = signWithVarial) {
  const tx = new TransactionBuilder(await server.getAccount(account), { fee: BASE_FEE, networkPassphrase: Networks.PUBLIC })
    .addOperation(new Contract(contract).call(method, ...args))
    .setTimeout(180)
    .build();
  const prepared = await server.prepareTransaction(tx);
  const signed = await sign(prepared.toXDR(), account);
  const sent = await server.sendTransaction(TransactionBuilder.fromXDR(signed, Networks.PUBLIC));
  if (sent.status !== "PENDING") throw new Error(`Stellar rechazó la transacción (${sent.status}).`);
  onSent(sent.hash);
  for (let i = 0; i < 60; i++) {
    await sleep(2000);
    const result = await server.getTransaction(sent.hash).catch(() => null);
    if (result?.status === "SUCCESS") return { hash: sent.hash, value: result.returnValue && scValToNative(result.returnValue) };
    if (result?.status === "FAILED") throw new Error("La transacción falló en Stellar.");
  }
  throw new Error(`Stellar aún no confirma. Revisa ${sent.hash} en stellar.expert antes de repetir.`);
}

export interface Transfer {
  hash: string;
  amount: string;
  baseTx?: string;
}

/** Two Varial signatures: allow Circle's contract to take the amount, then send it. */
export async function sendToBase(account: string, amount: bigint, fee: bigint, to: string, onSent: (hash: string) => void) {
  const { sequence } = await server.getLatestLedger();
  await call(account, USDC, "approve", [address(account), address(TOKEN_MESSENGER), i128(amount), u32(sequence + 720)]);
  const recipient = Buffer.alloc(32);
  recipient.set(Buffer.from(to.slice(2), "hex"), 12);
  await call(
    account,
    TOKEN_MESSENGER,
    "deposit_for_burn_with_hook",
    [
      address(account), // caller
      i128(amount),
      u32(BASE_DOMAIN),
      bytes(recipient), // mint_recipient
      address(USDC), // burn_token
      bytes(Buffer.alloc(32)), // destination_caller: anyone
      i128(fee),
      u32(STANDARD_FINALITY),
      bytes(Buffer.from(FORWARD_HOOK)),
    ],
    onSent,
  );
}

/** Where the transfer is, according to Circle. */
export async function arrival(hash: string): Promise<{ baseTx?: string; failed: boolean }> {
  const res = await fetch(`${IRIS}/v2/messages/27?transactionHash=${hash}`);
  if (!res.ok) return { failed: false }; // 404 until Circle has seen the Stellar transaction
  const message = ((await res.json()) as { messages?: { forwardState?: string; forwardTxHash?: string }[] }).messages?.[0];
  const failed = message?.forwardState === "FAILED";
  return { baseTx: failed ? undefined : message?.forwardTxHash, failed };
}
