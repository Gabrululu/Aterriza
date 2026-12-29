// Aterriza relayer: pays the network fee for a short list of things.
//   POST /claim   a prize `claim` signed with the key in the winner's link
//   POST /        what smart-account-kit sends as relayerUrl: the creation of a
//                 passkey account (deploy.mjs), or a call a passkey account
//                 signed to one of our contracts (invoke.mjs)
//
// It cannot move anyone's funds: every call carries the signature the contract
// asks for, and the relayer never authorizes anything besides paying. The worst
// an abusive caller can do is spend its fees, which the limits below cap.
//
// Env:
//   RELAYER_SECRET     S... secret of a funded testnet account (required)
//   DEPLOYMENT_FILE    default ../web/src/deployment.json (written by zk/deploy.mjs)
//   RPC_URL            default https://soroban-testnet.stellar.org
//   NETWORK_PASSPHRASE default testnet
//   ALLOWED_ORIGIN     CORS origin of the web app, default http://localhost:5173
//   MAX_FEE_STROOPS    per-transaction fee ceiling, default 20000000 (2 XLM)
//   ACCOUNT_WASM_HASH  smart-account WASM we sponsor (default stellar-accounts v0.8.0)
//   WEBAUTHN_VERIFIER  WebAuthn verifier contract (default SDF testnet)
//   DEPLOYER_ADDRESS   the kit's shared sign-only deployer (default SDF testnet)
//   PORT               default 8787
//   ALLOWED_ORGANIZERS mainnet: comma-separated addresses whose prizes we pay claims
//                      for. Empty (and no SUPER_ADMIN) means any organizer.
//   SUPER_ADMIN        mainnet: G... address that approves organizers from the web.
//                      With it, only approved organizers (and ALLOWED_ORGANIZERS) are paid.
//   ORGANIZERS_FILE    the approved list (default: organizers.json next to GAS_BOOK_FILE)
//   MAX_PAID_PER_HOUR  transactions paid per hour, all callers together (default 120)
//   BASE_GAS_KEY       mainnet only, optional: 0x key of a small Base wallet that sends
//                      winners their gas (default: relayer/.gas-key, see new-gas-wallet.mjs)
//   GAS_BOOK_FILE      who already got gas (default relayer/.gas-book.json)

import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  Address, Contract, Keypair, Networks, Operation, StrKey, TransactionBuilder, nativeToScVal, rpc, scValToNative, xdr,
} from "@stellar/stellar-sdk";
import { HttpError, Queue, RateLimiter, checkPrize, clientIp, parseClaimBody } from "./validate.mjs";
import { validateDeploy } from "./deploy.mjs";
import { allowlist, isDeploy, validateInvoke } from "./invoke.mjs";
import { MIN_PRIZE, gasBook, gasSender } from "./gas.mjs";
import { isAddress, organizerStore, sessions, verifyProof } from "./admin.mjs";
import { walletReport } from "./wallets.mjs";

function need(name) {
  const v = process.env[name];
  if (!v) {
    console.error(`Missing env ${name}`);
    process.exit(1);
  }
  return v;
}

const secret = need("RELAYER_SECRET");
const deployment = JSON.parse(
  readFileSync(
    process.env.DEPLOYMENT_FILE ?? new URL("../web/src/deployment.json", import.meta.url),
    "utf8",
  ),
);
// On mainnet the pilot has the prize contract and USDC only.
const mainnet = process.env.NETWORK_PASSPHRASE === Networks.PUBLIC;
for (const name of mainnet ? ["prize", "token"] : ["prize", "market", "credential"]) {
  if (!StrKey.isValidContract(deployment[name])) {
    console.error(`deployment file has no valid ${name} contract: run \`pnpm run deploy\` in zk/`);
    process.exit(1);
  }
}
const contractId = deployment.prize;
const allowed = allowlist(deployment, { mainnet });
const organizers = (process.env.ALLOWED_ORGANIZERS ?? "").split(",").map((a) => a.trim()).filter(Boolean);
const superAdmin = (process.env.SUPER_ADMIN ?? "").trim();
if (superAdmin && !isAddress(superAdmin)) {
  console.error("SUPER_ADMIN must be a G... address");
  process.exit(1);
}
const store = superAdmin
  ? organizerStore(
      process.env.ORGANIZERS_FILE ??
        (process.env.GAS_BOOK_FILE
          ? join(dirname(process.env.GAS_BOOK_FILE), "organizers.json")
          : fileURLToPath(new URL("./.organizers.json", import.meta.url))),
    )
  : null;
const restricted = Boolean(superAdmin) || organizers.length > 0;
/** Whose prizes we pay for right now. Empty means anyone. */
const allowedOrganizers = () => (superAdmin ? [superAdmin, ...organizers, ...store.approved()] : organizers);
const relayer = Keypair.fromSecret(secret);
const RPC_URL = process.env.RPC_URL ?? "https://soroban-testnet.stellar.org";
const PASSPHRASE = process.env.NETWORK_PASSPHRASE ?? Networks.TESTNET;
const ORIGIN = process.env.ALLOWED_ORIGIN ?? "http://localhost:5173";
const MAX_FEE = BigInt(process.env.MAX_FEE_STROOPS ?? "20000000");
const PORT = Number(process.env.PORT ?? 8787);

const server = new rpc.Server(RPC_URL, { allowHttp: RPC_URL.startsWith("http://") });
const DEPLOY_CFG = {
  wasmHash:
    process.env.ACCOUNT_WASM_HASH ??
    "c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1",
  verifier:
    process.env.WEBAUTHN_VERIFIER ??
    deployment.webauthnVerifier ??
    "CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F",
  deployer:
    process.env.DEPLOYER_ADDRESS ?? "GAAH4OT36RRCCAGKARGPN2HLHT2NOBVFHO4GUHA6CF7UKQ4MMV24WQ4N",
};
const limiter = new RateLimiter(5, 60_000);
const deployLimiter = new RateLimiter(3, 60_000);
const invokeLimiter = new RateLimiter(30, 60_000);
// A ceiling no spread of addresses can get around.
const paidLimiter = new RateLimiter(Number(process.env.MAX_PAID_PER_HOUR ?? 120), 3_600_000);
const queue = new Queue();
const adminLimiter = new RateLimiter(60, 60_000);
const proofLimiter = new RateLimiter(5, 60_000);
const usedProofs = new Map();
const adminSessions = sessions();
const HOST = new URL(ORIGIN).host;

const gasFile = new URL("./.gas-key", import.meta.url);
const gasKey = process.env.BASE_GAS_KEY ?? (existsSync(gasFile) ? readFileSync(gasFile, "utf8").trim() : "");
// On a host without a permanent disk, point GAS_BOOK_FILE at a mounted volume.
const book = mainnet && gasKey ? gasBook(process.env.GAS_BOOK_FILE ?? new URL("./.gas-book.json", import.meta.url)) : null;
const fundGas = book && gasSender(gasKey, book);
const gasQueue = new Queue();
setInterval(() => {
  limiter.sweep();
  deployLimiter.sweep();
  invokeLimiter.sweep();
  adminLimiter.sweep();
  proofLimiter.sweep();
}, 60_000).unref();

async function simulateAndSend(tx) {
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) {
    throw new HttpError(400, `rejected: ${String(sim.error).slice(0, 200)}`);
  }

  const prepared = rpc.assembleTransaction(tx, sim).build();
  if (BigInt(prepared.fee) > MAX_FEE) throw new HttpError(503, `fee ${prepared.fee} stroops is above the relayer ceiling ${MAX_FEE} (MAX_FEE_STROOPS)`);
  if (!paidLimiter.allow("all")) throw new HttpError(429, "too many requests: hourly limit reached");
  prepared.sign(relayer);
  console.log(`  simulated, sending (fee ${prepared.fee} stroops)`);

  const sent = await server.sendTransaction(prepared);
  if (sent.status === "ERROR") throw new HttpError(502, "network rejected the transaction");
  console.log(`  sent ${sent.hash}, waiting`);

  for (let i = 0; i < 30; i++) {
    const res = await server.getTransaction(sent.hash);
    if (res.status === "SUCCESS") {
      console.log("  confirmed");
      return { hash: sent.hash, ledger: res.ledger };
    }
    if (res.status === "FAILED") throw new HttpError(502, `transaction failed: ${sent.hash}`);
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new HttpError(504, `timed out waiting for ${sent.hash}`);
}

async function baseTx(operation) {
  const account = await server.getAccount(relayer.publicKey());
  return new TransactionBuilder(account, { fee: "100000", networkPassphrase: PASSPHRASE })
    .addOperation(operation)
    .setTimeout(60)
    .build();
}

async function submitClaim({ id, to, signature }) {
  return simulateAndSend(
    await baseTx(
      new Contract(contractId).call(
        "claim",
        nativeToScVal(id, { type: "u32" }),
        new Address(to).toScVal(),
        xdr.ScVal.scvBytes(Buffer.from(signature, "hex")),
      ),
    ),
  );
}

/** On mainnet, pay only for claims of real USDC prizes. Returns the prize amount. */
async function prizeToPay(id) {
  const tx = await baseTx(new Contract(contractId).call("get", nativeToScVal(id, { type: "u32" })));
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim) || !sim.result) throw new HttpError(400, "rejected: no such prize");
  const prize = scValToNative(sim.result.retval);
  checkPrize(prize, { token: deployment.token, minAmount: MIN_PRIZE, organizers: allowedOrganizers() });
  return BigInt(prize.amount);
}

async function submitHostFunction({ func, auth }) {
  return simulateAndSend(await baseTx(Operation.invokeHostFunction({ func, auth })));
}

async function readBody(req, limit = 2048) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new HttpError(413, "body too large");
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new HttpError(400, "invalid JSON");
  }
}

const needAdmin = () => {
  if (!store) throw new HttpError(503, "this relayer has no super admin");
};
const prove = (xdr, action) => verifyProof(xdr, { passphrase: PASSPHRASE, host: HOST, action, used: usedProofs });

function organizerStatus(address) {
  if (!isAddress(address)) throw new HttpError(400, "not a Stellar address");
  return {
    open: !mainnet || !restricted,
    allowed: !mainnet || !restricted || allowedOrganizers().includes(address),
    pending: store?.status(address) === "pending",
    admin: address === superAdmin,
    canRequest: Boolean(store),
  };
}

const adminActions = {
  list: () => {},
  approve: (a) => store.approve(a),
  reject: (a) => store.reject(a),
  remove: (a) => store.remove(a),
};

async function adminAct({ token, action, address }) {
  needAdmin();
  adminSessions.check(token);
  if (!Object.hasOwn(adminActions, action)) throw new HttpError(400, "unknown action");
  if (action !== "list") {
    if (!isAddress(address)) throw new HttpError(400, "not a Stellar address");
    adminActions[action](address);
    console.log(`  admin ${action} ${address}`);
  }
  const wallets = await walletReport({ server, feeAddress: relayer.publicKey(), gas: fundGas });
  return { ...store.list(), fixed: organizers, wallets };
}

function send(res, status, body) {
  res.writeHead(status, {
    "content-type": "application/json",
    "access-control-allow-origin": ORIGIN,
    "access-control-allow-headers": "content-type, x-client-name, x-client-version",
    "access-control-allow-methods": "POST, GET, OPTIONS",
    vary: "origin",
  });
  res.end(JSON.stringify(body));
}

const http = createServer(async (req, res) => {
  try {
    if (req.method === "OPTIONS") return send(res, 204, {});
    console.log(`${new Date().toLocaleTimeString()} ${req.method} ${req.url}`);
    if (req.method === "GET" && req.url === "/health") {
      return send(res, 200, { ok: true, deployment });
    }
    if (req.method === "GET" && req.url.startsWith("/organizer?")) {
      if (!adminLimiter.allow(clientIp(req))) throw new HttpError(429, "too many requests");
      return send(res, 200, organizerStatus(new URL(req.url, "http://x").searchParams.get("address")));
    }
    if (req.method === "POST" && req.url === "/organizer/request") {
      if (!proofLimiter.allow(clientIp(req))) throw new HttpError(429, "too many requests");
      needAdmin();
      const { address, note } = prove((await readBody(req, 4096)).xdr, "access");
      store.request(address, note);
      return send(res, 200, organizerStatus(address));
    }
    if (req.method === "POST" && req.url === "/admin/session") {
      if (!proofLimiter.allow(clientIp(req))) throw new HttpError(429, "too many requests");
      needAdmin();
      const { address } = prove((await readBody(req, 4096)).xdr, "admin");
      if (address !== superAdmin) throw new HttpError(403, "not the admin");
      return send(res, 200, adminSessions.start(address));
    }
    if (req.method === "POST" && req.url === "/admin") {
      if (!adminLimiter.allow(clientIp(req))) throw new HttpError(429, "too many requests");
      return send(res, 200, await adminAct(await readBody(req)));
    }
    if (req.method === "POST" && req.url === "/claim") {
      if (!limiter.allow(clientIp(req))) throw new HttpError(429, "too many requests");
      const claim = parseClaimBody(await readBody(req));
      const amount = mainnet ? await prizeToPay(claim.id) : null;
      const result = await queue.run(() => submitClaim(claim));
      if (amount !== null) book?.claimed(claim.to, amount);
      return send(res, 200, result);
    }
    if (req.method === "POST" && req.url === "/gas") {
      if (!limiter.allow(clientIp(req))) throw new HttpError(429, "too many requests");
      if (!fundGas) throw new HttpError(503, "this relayer has no gas wallet");
      const { account } = await readBody(req);
      return send(res, 200, await gasQueue.run(() => fundGas(String(account))));
    }
    if (req.method === "POST" && (req.url === "/" || req.url === "/deploy")) {
      const ip = clientIp(req);
      const body = await readBody(req, 16384);
      let job;
      if (isDeploy(body)) {
        if (!deployLimiter.allow(ip)) throw new HttpError(429, "too many requests");
        job = validateDeploy(body, DEPLOY_CFG);
      } else {
        if (!invokeLimiter.allow(ip)) throw new HttpError(429, "too many requests");
        job = validateInvoke(body, allowed);
      }
      const result = await queue.run(() => submitHostFunction(job));
      if (job.functionName === "deposit_for_burn_with_hook") book?.sent(job.func);
      return send(res, 200, { success: true, hash: result.hash });
    }
    throw new HttpError(404, "not found");
  } catch (e) {
    if (e instanceof HttpError) {
      console.log(`${req.method} ${req.url} -> ${e.status} ${e.message}`);
      return send(res, e.status, { success: false, error: e.message });
    }
    console.error("unexpected:", e?.message ?? e);
    return send(res, 500, { error: "internal error" });
  }
});

http.listen(PORT, () => {
  console.log(`Aterriza relayer on :${PORT}, fee payer ${relayer.publicKey()}, prize ${deployment.prize}`);
  if (superAdmin) console.log(`Organizers approved by ${superAdmin}: ${store.approved().length}`);
  if (fundGas) console.log(`Gas for winners from ${fundGas.address} on Base`);
});
