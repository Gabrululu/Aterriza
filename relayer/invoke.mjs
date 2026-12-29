// Validation for paying the fee of a contract call made by a passkey account.
//
// The kit sends `{ func, auth }`. We pay only for the listed functions of our
// own contracts, and only when every authorization is a signature from a smart
// account. That second rule matters: the relayer is the transaction source, so
// an entry with "source account" credentials would borrow its authority.
//
// Who may do what is decided by the contracts, not here: the list only limits
// what the relayer's fees can be spent on.

import { Address, xdr } from "@stellar/stellar-sdk";
import { HttpError } from "./validate.mjs";

export const SPONSORED = {
  market: [
    "activate", "join", "add_stake", "withdraw_stake", "set_box_key", "set_rate", "set_active", "resolve", "set_arbiters", "vote",
    "sell", "accept", "cancel", "reject", "mark_paid", "confirm", "give_up", "dispute", "expire",
  ],
  credential: ["verify", "publish"],
  prize: ["create_batch", "reclaim"],
};

// The P2P.me route (web/src/cctp.ts): USDC to Base through Circle's CCTP.
export const TOKEN_MESSENGER = "CDNG7HXAPBWICI2E3AUBP3YZWZELJLYSB6F5CC7WLDTLTHVM74SLRTHP";
const BASE_DOMAIN = 6;

/** Map of contract id to the set of function names the relayer pays for. */
export function allowlist(deployment, { mainnet = false } = {}) {
  // The mainnet pilot deploys the prize contract only, and its organizers sign and
  // pay with their own wallet: sponsoring prize calls would only spend our fees.
  const allowed = new Map(
    Object.entries(SPONSORED)
      .filter(([name]) => deployment[name] && !(mainnet && name === "prize"))
      .map(([name, functions]) => [deployment[name], new Set(functions)]),
  );
  if (deployment.token) {
    allowed.set(deployment.token, new Set(["approve"]));
    allowed.messenger = deployment.tokenMessenger ?? TOKEN_MESSENGER;
    allowed.set(allowed.messenger, new Set(["deposit_for_burn_with_hook"]));
    allowed.token = deployment.token;
  }
  return allowed;
}

// Token and CCTP are not our contracts, so their arguments are checked too.
function checkCctp(call, contract, token, messenger) {
  const address = (value) => (value?.type === "scvAddress" ? Address.fromScAddress(value.address).toString() : "");
  const args = call.args;
  if (contract === token && address(args[1]) !== messenger) {
    throw new HttpError(403, "only approvals for the CCTP route are sponsored");
  }
  if (contract === messenger) {
    const domain = args[2]?.type === "scvU32" ? args[2].u32 : undefined;
    if (domain !== BASE_DOMAIN || address(args[4]) !== token) {
      throw new HttpError(403, "only USDC to Base is sponsored");
    }
  }
}

export function validateInvoke(body, allowed) {
  if (!body || typeof body.func !== "string" || !Array.isArray(body.auth) || body.auth.length > 4) {
    throw new HttpError(400, "expected { func, auth }");
  }
  let func;
  let auth;
  try {
    func = xdr.HostFunction.fromXDR(body.func, "base64");
    auth = body.auth.map((e) => xdr.SorobanAuthorizationEntry.fromXDR(e, "base64"));
  } catch {
    throw new HttpError(400, "func/auth contain invalid XDR");
  }
  if (func.type !== "hostFunctionTypeInvokeContract") {
    throw new HttpError(403, "only contract calls are sponsored here");
  }
  const call = func.invokeContract;
  const contract = Address.fromScAddress(call.contractAddress).toString();
  const functionName = call.functionName.toString();
  if (!allowed.get(contract)?.has(functionName)) {
    throw new HttpError(403, "this call is not sponsored");
  }
  if (contract === allowed.token || contract === allowed.messenger) checkCctp(call, contract, allowed.token, allowed.messenger);
  for (const entry of auth) {
    const credentials = entry.credentials;
    if (credentials.type === "sorobanCredentialsSourceAccount") {
      throw new HttpError(403, "source-account authorization is not sponsored");
    }
    const signer = (credentials.address ?? credentials.addressV2)?.address;
    if (!signer || !Address.fromScAddress(signer).toString().startsWith("C")) {
      throw new HttpError(403, "only smart accounts are sponsored");
    }
  }
  return { func, auth, contract, functionName };
}

/** A deployment and a call arrive at the same endpoint. */
export function isDeploy(body) {
  try {
    return xdr.HostFunction.fromXDR(body.func, "base64").type === "hostFunctionTypeCreateContractV2";
  } catch {
    return false;
  }
}
