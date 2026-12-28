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

/** Map of contract id to the set of function names the relayer pays for. */
export function allowlist(deployment) {
  return new Map(
    Object.entries(SPONSORED).map(([name, functions]) => [deployment[name], new Set(functions)]),
  );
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
