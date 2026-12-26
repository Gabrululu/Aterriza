// Validation for sponsoring the creation of a passkey smart account.
//
// The kit sends `{ func, auth }`: a createContractV2 host function plus one
// auth entry signed by the shared (public, sign-only) deployer. We only pay
// for deployments that look exactly like what the kit produces for ONE
// WebAuthn passkey, so the relayer cannot be used to deploy arbitrary code.
// These checks mirror the SDF relayer-proxy and are stricter on three points:
// the account WASM, the verifier and the deployer are pinned by configuration.

import { Address, hash, xdr } from "@stellar/stellar-sdk";
import { HttpError } from "./validate.mjs";

const same = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)) === 0;
const hex = (b) => Buffer.from(b).toString("hex");
const fail = (msg) => {
  throw new HttpError(403, msg);
};

function contractOf(scAddress, msg) {
  const a = Address.fromScAddress(scAddress);
  if (!a.toString().startsWith("C")) fail(msg);
  return a.toString();
}

/**
 * @param {{func: string, auth: string[]}} body
 * @param {{wasmHash: string, deployer: string, verifier: string}} cfg
 * @returns {{func: xdr.HostFunction, auth: xdr.SorobanAuthorizationEntry[]}}
 */
export function validateDeploy(body, cfg) {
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

  if (func.type !== "hostFunctionTypeCreateContractV2") {
    fail("only account deployments are sponsored here");
  }
  const deploy = func.createContractV2;

  if (deploy.executable.type !== "contractExecutableWasm") fail("deploy must use a WASM executable");
  if (hex(deploy.executable.wasmHash.toBytes()) !== cfg.wasmHash.toLowerCase()) fail("account WASM is not approved");

  const preimage = deploy.contractIdPreimage;
  if (preimage.type !== "contractIdPreimageFromAddress") fail("deploy must derive its id from an address");
  const deployer = Address.fromScAddress(preimage.fromAddress.address).toString();
  if (deployer !== cfg.deployer) fail("deployer is not approved");

  // constructor(signers: Vec<Signer>, policies: Map<Address, Val>)
  const args = deploy.constructorArgs;
  if (args.length !== 2 || args[0].type !== "scvVec" || args[1].type !== "scvMap") {
    fail("unexpected constructor shape");
  }
  const signers = args[0].vec ?? [];
  if (signers.length !== 1 || signers[0].type !== "scvVec") fail("exactly one initial signer is required");
  const signer = signers[0].vec ?? [];
  if (
    signer.length !== 3 ||
    signer[0].type !== "scvSymbol" ||
    signer[0].sym.toString() !== "External" ||
    signer[1].type !== "scvAddress" ||
    signer[2].type !== "scvBytes"
  ) {
    fail("initial signer must be an External signer");
  }
  if (contractOf(signer[1].address, "verifier must be a contract") !== cfg.verifier) {
    fail("verifier is not approved");
  }
  const keyData = signer[2].bytes.toBytes();
  if (keyData.length <= 65 || keyData[0] !== 0x04) fail("invalid WebAuthn key data");
  const credentialId = keyData.subarray(65);
  if (!same(hash(Buffer.from(credentialId)), preimage.fromAddress.salt.toBytes())) {
    fail("salt does not match the credential id");
  }
  for (const entry of args[1].map ?? []) {
    if (entry.key.type !== "scvAddress") fail("policy keys must be contract addresses");
    contractOf(entry.key.address, "policy keys must be contract addresses");
  }

  // One entry, signed by the deployer, authorizing exactly this deployment.
  if (auth.length !== 1) fail("deploy needs exactly one auth entry");
  const entry = auth[0];
  if (entry.credentials.type !== "sorobanCredentialsAddress") fail("deploy needs address credentials");
  if (Address.fromScAddress(entry.credentials.address.address).toString() !== deployer) {
    fail("auth entry is not from the deployer");
  }
  const root = entry.rootInvocation;
  if (
    root.subInvocations.length !== 0 ||
    root.function.type !== "sorobanAuthorizedFunctionTypeCreateContractV2HostFn" ||
    !same(root.function.createContractV2HostFn.toXDR(), deploy.toXDR())
  ) {
    fail("auth entry does not match the deployment");
  }

  return { func, auth };
}
