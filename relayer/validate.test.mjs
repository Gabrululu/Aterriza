import test from "node:test";
import assert from "node:assert/strict";
import { Keypair } from "@stellar/stellar-sdk";
import { HttpError, Queue, RateLimiter, parseClaimBody } from "./validate.mjs";

const G = Keypair.random().publicKey();
const C = "CBHCDHHT6ZM26QO2UP5CMNRNKLSBABSCOU5F2A4JGY7JECWNPCOYQSDS";
const SIG = "ab".repeat(64);

test("accepts a valid claim for a G and a C destination", () => {
  assert.equal(parseClaimBody({ id: 0, to: G, signature: SIG }).to, G);
  assert.equal(parseClaimBody({ id: 7, to: C, signature: SIG.toUpperCase() }).signature, SIG);
});

test("rejects bad ids, addresses and signatures", () => {
  for (const bad of [
    { id: -1, to: G, signature: SIG },
    { id: 1.5, to: G, signature: SIG },
    { id: 2 ** 32, to: G, signature: SIG },
    { id: "1", to: G, signature: SIG },
    { id: 0, to: "nope", signature: SIG },
    { id: 0, to: G, signature: "ab" },
    { id: 0, to: G, signature: "zz".repeat(64) },
    null,
    "x",
  ]) {
    assert.throws(() => parseClaimBody(bad), HttpError);
  }
});

test("ignores extra fields so callers cannot smuggle parameters", () => {
  const out = parseClaimBody({ id: 0, to: G, signature: SIG, fee: 99, contract: "X" });
  assert.deepEqual(Object.keys(out).sort(), ["id", "signature", "to"]);
});

test("rate limiter blocks after max and recovers after the window", () => {
  const l = new RateLimiter(2, 1000);
  assert.ok(l.allow("a", 0));
  assert.ok(l.allow("a", 1));
  assert.ok(!l.allow("a", 2));
  assert.ok(l.allow("b", 2));
  assert.ok(l.allow("a", 1500));
});

test("queue runs jobs one at a time, in order, even after a failure", async () => {
  const q = new Queue();
  const order = [];
  const a = q.run(async () => { await new Promise((r) => setTimeout(r, 20)); order.push("a"); });
  const b = q.run(async () => { order.push("b"); throw new Error("boom"); });
  const c = q.run(async () => { order.push("c"); });
  await a;
  await assert.rejects(b);
  await c;
  assert.deepEqual(order, ["a", "b", "c"]);
});
