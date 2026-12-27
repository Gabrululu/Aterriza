import test from "node:test";
import assert from "node:assert/strict";
import { Address, StrKey, xdr } from "@stellar/stellar-sdk";
import { allowlist, isDeploy, validateInvoke } from "./invoke.mjs";
import { HttpError } from "./validate.mjs";

const id = (n) => StrKey.encodeContract(Buffer.alloc(32, n));
const deployment = { market: id(1), credential: id(2), prize: id(3) };
const allowed = allowlist(deployment);
const account = id(9);
const gAccount = "GAAH4OT36RRCCAGKARGPN2HLHT2NOBVFHO4GUHA6CF7UKQ4MMV24WQ4N";

function call(contract = deployment.market, name = "sell") {
  return new xdr.InvokeContractArgs({
    contractAddress: new Address(contract).toScAddress(),
    functionName: name,
    args: [],
  });
}

function body({ contract, name, signer = account, sourceAccount = false } = {}) {
  const args = call(contract, name);
  const credentials = sourceAccount
    ? xdr.SorobanCredentials.sorobanCredentialsSourceAccount()
    : xdr.SorobanCredentials.sorobanCredentialsAddress(
        new xdr.SorobanAddressCredentials({
          address: new Address(signer).toScAddress(),
          nonce: 1n,
          signatureExpirationLedger: 100,
          signature: xdr.ScVal.scvVoid(),
        }),
      );
  const entry = new xdr.SorobanAuthorizationEntry({
    credentials,
    rootInvocation: new xdr.SorobanAuthorizedInvocation({
      function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(args),
      subInvocations: [],
    }),
  });
  return {
    func: xdr.HostFunction.hostFunctionTypeInvokeContract(args).toXDR("base64"),
    auth: [entry.toXDR("base64")],
  };
}

const rejects = (input, status = 403) =>
  assert.throws(() => validateInvoke(input, allowed), (e) => e instanceof HttpError && e.status === status);

test("pays for a listed function signed by a smart account", () => {
  const out = validateInvoke(body(), allowed);
  assert.equal(out.functionName, "sell");
  assert.equal(out.contract, deployment.market);
  assert.equal(isDeploy(body()), false);
});

test("rejects other contracts and functions", () => {
  rejects(body({ contract: id(7) }));
  rejects(body({ name: "set_admin" }));
  rejects(body({ contract: deployment.prize, name: "sell" }));
});

test("never lends the relayer's own authority", () => {
  rejects(body({ sourceAccount: true }));
  rejects(body({ signer: gAccount }));
});

test("rejects malformed bodies", () => {
  rejects({}, 400);
  rejects({ func: "nope", auth: [] }, 400);
});
