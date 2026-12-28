// Who is using the app: a passkey smart account or a browser wallet. Contract
// calls look the same for both.
import { UserError, t } from "./i18n";
import { IndexedDBStorage, SmartAccountKit } from "smart-account-kit";
import { Asset, BASE_FEE, Operation, TransactionBuilder, contract, rpc } from "@stellar/stellar-sdk";
import { config } from "./config";
import { coded, describeContractError } from "./errors";
import { wallets } from "./wallets";

export const kit = new SmartAccountKit({
  rpcUrl: config.rpcUrl,
  networkPassphrase: config.networkPassphrase,
  accountWasmHash: config.accountWasmHash,
  webauthnVerifierAddress: config.webauthnVerifier,
  // Our relayer pays for account creation and for the calls listed in relayer/invoke.mjs.
  relayerUrl: config.claimRelayerUrl,
  storage: new IndexedDBStorage(),
});

export interface Session {
  address: string;
  /** "passkey" or the id of a wallet in wallets.ts. */
  kind: string;
}

const KEY = "aterriza:session";

function remember(session: Session): Session {
  localStorage.setItem(KEY, JSON.stringify(session));
  return session;
}

export async function restoreSession(): Promise<Session | null> {
  const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as Session | null;
  if (!saved) return null;
  if (saved.kind !== "passkey") return saved;
  const restored = await kit.connectWallet().catch(() => null);
  return restored ? { address: restored.contractId, kind: "passkey" } : null;
}

export async function createPasskey(userName: string): Promise<Session> {
  const created = await kit.createWallet("Aterriza", userName, { autoSubmit: true });
  if (created.submitResult && !created.submitResult.success) {
    throw new Error(created.submitResult.error.message);
  }
  return remember({ address: created.contractId, kind: "passkey" });
}

export async function usePasskey(): Promise<Session> {
  try {
    const found = await kit.connectWallet({ fresh: true });
    if (!found) throw coded("H-03", ["No encontramos tu cuenta en este dispositivo.", "We could not find your account on this device."], ["Si es tu primera vez, toca «Crear mi cuenta».", "If this is your first time, tap \"Create my account\"."]);
    return remember({ address: found.contractId, kind: "passkey" });
  } catch (e) {
    // The passkey exists but its account was never deployed (the relayer was off
    // or rejected it): finish that deployment now.
    const pending = /not found on-chain for credential ([\w-]+)/.exec((e as Error).message)?.[1];
    if (!pending) throw e;
    return deployPending(pending);
  }
}

async function deployPending(credentialId: string): Promise<Session> {
  if (!(await kit.credentials.getAll()).some((c) => c.credentialId === credentialId)) {
    throw coded("H-04", ["Tu cuenta quedó a medio crear.", "Your account was left half created."], ["Toca «Crear mi cuenta».", "Tap \"Create my account\"."]);
  }
  const { contractId, submitResult } = await kit.credentials.deploy(credentialId, { autoSubmit: true });
  if (!submitResult?.success) {
    const reason = submitResult?.success === false ? submitResult.error.message : "sin respuesta";
    throw new UserError(`${t("No se pudo activar tu cuenta. Inténtalo otra vez", "Your account could not be activated. Try again")} (${reason}).`);
  }
  return remember({ address: contractId, kind: "passkey" });
}

export async function useWallet(id: string): Promise<Session> {
  const wallet = wallets.find((w) => w.id === id)!;
  return remember({ address: await wallet.connect(), kind: id });
}

export async function signOut() {
  localStorage.removeItem(KEY);
  await kit.disconnect().catch(() => undefined);
}

// ---------------------------------------------------------------- contracts

type Args = Record<string, unknown>;
type Method = (args?: Args) => Promise<contract.AssembledTransaction<unknown>>;

const specs = new Map<string, Promise<contract.Client>>();

async function client(contractId: string, session: Session | null) {
  const options = {
    contractId,
    rpcUrl: config.rpcUrl,
    networkPassphrase: config.networkPassphrase,
  };
  if (!session) {
    let cached = specs.get(contractId);
    if (!cached) specs.set(contractId, (cached = contract.Client.from(options)));
    return cached;
  }
  // Passkey calls only need simulating: the kit rebuilds the transaction and the
  // relayer is its real source.
  if (session.kind === "passkey") return contract.Client.from(options);
  const wallet = wallets.find((w) => w.id === session.kind)!;
  return contract.Client.from({
    ...options,
    publicKey: session.address,
    signTransaction: async (xdr: string) => ({
      signedTxXdr: await wallet.sign(xdr, session.address),
      signerAddress: session.address,
    }),
  });
}

/** Build and simulate a call. A failed simulation throws with its error code. */
async function assemble(c: contract.Client, method: string, args?: Args) {
  const fn = (c as unknown as Record<string, Method>)[method].bind(c);
  const tx = await (args ? fn(args) : fn());
  if (tx.simulation && rpc.Api.isSimulationError(tx.simulation)) {
    throw new Error(tx.simulation.error);
  }
  return tx;
}

/** Functions declared as returning `Result` give it back wrapped. */
function value(tx: contract.AssembledTransaction<unknown>): unknown {
  const result = tx.result as { unwrap?: () => unknown } | undefined;
  return typeof result?.unwrap === "function" ? result.unwrap() : tx.result;
}

export async function read<T>(contractId: string, method: string, args?: Args): Promise<T> {
  try {
    return value(await assemble(await client(contractId, null), method, args)) as T;
  } catch (e) {
    throw describeContractError(e, contractId);
  }
}

/** Sign and send a contract call as the current session. Returns the hash. */
export async function send(
  session: Session,
  contractId: string,
  method: string,
  args: Args,
): Promise<{ hash: string; result: unknown }> {
  try {
    const tx = await assemble(await client(contractId, session), method, args);
    const result = value(tx);
    if (session.kind === "passkey") {
      const sent = await kit.signAndSubmit(tx);
      if (!sent.success) throw new Error(sent.error.message);
      return { hash: sent.hash, result };
    }
    const sent = await tx.signAndSend();
    return { hash: sent.sendTransactionResponse?.hash ?? "", result };
  } catch (e) {
    throw describeContractError(e, contractId);
  }
}

/** Wallet accounts (G...) need a USDC trustline before they can receive it. */
export async function enableUsdc(session: Session) {
  const server = new rpc.Server(config.rpcUrl);
  const wallet = wallets.find((w) => w.id === session.kind)!;
  const tx = new TransactionBuilder(await server.getAccount(session.address), {
    fee: BASE_FEE,
    networkPassphrase: config.networkPassphrase,
  })
    .addOperation(Operation.changeTrust({ asset: new Asset("USDC", config.usdcIssuer) }))
    .setTimeout(120)
    .build();
  const signed = await wallet.sign(tx.toXDR(), session.address);
  const sent = await server.sendTransaction(
    TransactionBuilder.fromXDR(signed, config.networkPassphrase),
  );
  const done = await server.pollTransaction(sent.hash, { attempts: 15 });
  if (done.status !== "SUCCESS") throw new UserError(t("No se pudieron activar los dólares digitales en la billetera.", "Digital dollars could not be enabled in the wallet."));
}
