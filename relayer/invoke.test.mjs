import test from "node:test";
import assert from "node:assert/strict";
import { Address, StrKey, xdr } from "@stellar/stellar-sdk";
import { TOKEN_MESSENGER, allowlist, isDeploy, validateInvoke } from "./invoke.mjs";
import { HttpError } from "./validate.mjs";

const id = (n) => StrKey.encodeContract(Buffer.alloc(32, n));
const deployment = { market: id(1), credential: id(2), prize: id(3), token: id(4) };
const allowed = allowlist(deployment);
const account = id(9);
const gAccount = "GAAH4OT36RRCCAGKARGPN2HLHT2NOBVFHO4GUHA6CF7UKQ4MMV24WQ4N";

function call(contract = deployment.market, name = "sell", args = []) {
  return new xdr.InvokeContractArgs({
    contractAddress: new Address(contract).toScAddress(),
    functionName: name,
    args,
  });
}

function body({ contract, name, fnArgs, signer = account, sourceAccount = false } = {}) {
  const args = call(contract, name, fnArgs);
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

const address = (a) => new Address(a).toScVal();
const approve = (spender) => ({
  contract: deployment.token,
  name: "approve",
  fnArgs: [address(account), address(spender)],
});
const burn = (domain, token = deployment.token) => ({
  contract: TOKEN_MESSENGER,
  name: "deposit_for_burn_with_hook",
  fnArgs: [address(account), xdr.ScVal.scvVoid(), xdr.ScVal.scvU32(domain), xdr.ScVal.scvVoid(), address(token)],
});

test("pays for the P2P.me route: approval for CCTP and USDC to Base", () => {
  validateInvoke(body(approve(TOKEN_MESSENGER)), allowed);
  validateInvoke(body(burn(6)), allowed);
});

test("rejects other approvals, chains, tokens and token calls", () => {
  rejects(body(approve(id(7))));
  rejects(body(burn(0)));
  rejects(body(burn(6, id(7))));
  rejects(body({ contract: deployment.token, name: "transfer" }));
});

test("the mainnet pilot sponsors the prize contract, USDC and its own CCTP contract only", () => {
  const pilot = allowlist({ prize: id(3), token: id(4), tokenMessenger: id(5) });
  const mainnetBurn = { contract: id(5), name: "deposit_for_burn_with_hook", fnArgs: burn(6).fnArgs };
  validateInvoke(body(mainnetBurn), pilot);
  validateInvoke(body(approve(id(5))), pilot);
  assert.throws(() => validateInvoke(body(burn(6)), pilot), HttpError);
  assert.throws(() => validateInvoke(body(approve(TOKEN_MESSENGER)), pilot), HttpError);
  assert.throws(() => validateInvoke(body(), pilot), HttpError);
});

test("on mainnet the prize contract is not sponsored, the winner's calls are", () => {
  const live = allowlist({ prize: deployment.prize, token: deployment.token }, { mainnet: true });
  assert.throws(() => validateInvoke(body({ contract: deployment.prize, name: "create_batch" }), live), (e) => e.status === 403);
  assert.ok(live.get(deployment.token).has("approve"));
});
