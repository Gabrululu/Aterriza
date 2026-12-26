import test from "node:test";
import assert from "node:assert/strict";
import { Address, Keypair, hash, xdr } from "@stellar/stellar-sdk";
import { validateDeploy } from "./deploy.mjs";
import { HttpError } from "./validate.mjs";

const WASM = "c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1";
const DEPLOYER = "GAAH4OT36RRCCAGKARGPN2HLHT2NOBVFHO4GUHA6CF7UKQ4MMV24WQ4N";
const VERIFIER = "CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F";
const POLICY = "CAZ2WFUDXGX265LOEARFEOYYUL6F4BYWXZLGUAWZNJY3MRFPNLSZVS4S";
const cfg = { wasmHash: WASM, deployer: DEPLOYER, verifier: VERIFIER };

/** Builds what the kit sends, with knobs to break one thing at a time. */
function build(o = {}) {
  const credentialId = Buffer.from(o.credentialId ?? "credential-id-123");
  const keyData = Buffer.concat([Buffer.from([0x04]), Buffer.alloc(64, 1), credentialId]);
  const signer = xdr.ScVal.scvVec([
    xdr.ScVal.scvSymbol("External"),
    new Address(o.verifier ?? VERIFIER).toScVal(),
    xdr.ScVal.scvBytes(keyData),
  ]);
  const policies = xdr.ScVal.scvMap(
    o.policyKey
      ? [new xdr.ScMapEntry({ key: o.policyKey, val: xdr.ScVal.scvVoid() })]
      : [new xdr.ScMapEntry({ key: new Address(POLICY).toScVal(), val: xdr.ScVal.scvVoid() })],
  );
  const args = new xdr.CreateContractArgsV2({
    contractIdPreimage: xdr.ContractIdPreimage.contractIdPreimageFromAddress(
      new xdr.ContractIdPreimageFromAddress({
        address: new Address(o.deployer ?? DEPLOYER).toScAddress(),
        salt: o.salt ?? hash(credentialId),
      }),
    ),
    executable: xdr.ContractExecutable.contractExecutableWasm(
      Buffer.from(o.wasm ?? WASM, "hex"),
    ),
    constructorArgs: o.ctor ?? [xdr.ScVal.scvVec([signer]), policies],
  });
  const func = xdr.HostFunction.hostFunctionTypeCreateContractV2(args);
  const rootArgs = o.rootArgs ?? args;
  const entry = new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsAddress(
      new xdr.SorobanAddressCredentials({
        address: new Address(o.authAddr ?? DEPLOYER).toScAddress(),
        nonce: 1n,
        signatureExpirationLedger: 100,
        signature: xdr.ScVal.scvVoid(),
      }),
    ),
    rootInvocation: new xdr.SorobanAuthorizedInvocation({
      function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeCreateContractV2HostFn(rootArgs),
      subInvocations: o.sub ?? [],
    }),
  });
  return {
    func: func.toXDR("base64"),
    auth: o.noAuth ? [] : [entry.toXDR("base64")],
  };
}

const rejects = (body) => assert.throws(() => validateDeploy(body, cfg), HttpError);

test("accepts the deployment shape the kit produces", () => {
  const out = validateDeploy(build(), cfg);
  assert.equal(out.auth.length, 1);
});

test("rejects an unapproved WASM", () => rejects(build({ wasm: "11".repeat(32) })));
test("rejects an unapproved deployer", () => {
  const other = Keypair.random().publicKey();
  rejects(build({ deployer: other, authAddr: other }));
});
test("rejects an unapproved verifier", () => rejects(build({ verifier: POLICY })));
test("rejects a salt that does not match the credential", () => rejects(build({ salt: Buffer.alloc(32, 9) })));
test("rejects a missing auth entry", () => rejects(build({ noAuth: true })));
test("rejects auth from someone other than the deployer", () => {
  rejects(build({ authAddr: Keypair.random().publicKey() }));
});
test("rejects an auth entry that authorizes a different deployment", () => {
  const other = build({ credentialId: "another" });
  const otherArgs = xdr.HostFunction.fromXDR(other.func, "base64").createContractV2;
  rejects(build({ rootArgs: otherArgs }));
});
test("rejects a policy key that is not a contract", () => {
  rejects(build({ policyKey: new Address(Keypair.random().publicKey()).toScVal() }));
});
test("rejects wrong constructor shape", () => rejects(build({ ctor: [] })));
test("rejects garbage and non-deploy host functions", () => {
  rejects({ func: "AAAA", auth: [] });
  rejects({ func: 1, auth: [] });
  const invoke = xdr.HostFunction.hostFunctionTypeInvokeContract(
    new xdr.InvokeContractArgs({
      contractAddress: new Address(VERIFIER).toScAddress(),
      functionName: "transfer",
      args: [],
    }),
  );
  rejects({ func: invoke.toXDR("base64"), auth: [] });
});
