import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Address, StrKey, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { GAS_WEI, SALE_WEI, budget, gasBook } from "./gas.mjs";
import { HttpError } from "./validate.mjs";

const account = StrKey.encodeContract(Buffer.alloc(32, 1));
const recipient = "0x" + "ab".repeat(20);
const burn = (from, amount) => ({
  invokeContract: {
    args: [
      new Address(from).toScVal(),
      nativeToScVal(amount, { type: "i128" }),
      xdr.ScVal.scvU32(6),
      xdr.ScVal.scvBytes(Buffer.concat([Buffer.alloc(12), Buffer.from(recipient.slice(2), "hex")])),
    ],
  },
});
const file = () => join(mkdtempSync(join(tmpdir(), "gas-")), "book.json");
const refused = (fn) => assert.throws(fn, HttpError);

test("gas goes only to the wallet a claimed prize was sent to", () => {
  const path = file();
  const book = gasBook(path);
  book.claimed(account, 2_500_000_000n);
  book.sent(burn(account, 10_000_000n));
  // 1 USDC: two sales' worth, all at once
  assert.deepEqual(book.reserve(account), { to: recipient, wei: GAS_WEI });
  refused(() => book.reserve(account));
  refused(() => gasBook(path).reserve(account)); // survives a restart
});

test("no gas without a claim, or for dust", () => {
  const book = gasBook(file());
  book.sent(burn(account, 10_000_000n));
  refused(() => book.reserve(account));
  book.claimed(account, 2_500_000_000n);
  book.sent(burn(account, 1_000n));
  refused(() => book.reserve(account));
});

test("a failed payment can be retried", () => {
  const book = gasBook(file());
  book.claimed(account, 2_500_000_000n);
  book.sent(burn(account, 10_000_000n));
  const { wei } = book.reserve(account);
  book.release(account, wei);
  assert.equal(book.reserve(account).to, recipient);
});

test("a big prize gets more gas, a little at a time", () => {
  const book = gasBook(file());
  book.claimed(account, 2_500_000_000n);
  book.sent(burn(account, 2_500_000_000n)); // 250 USDC
  let total = 0n;
  for (;;) {
    let sent;
    try {
      sent = book.reserve(account);
    } catch {
      break;
    }
    assert.ok(sent.wei <= GAS_WEI);
    total += sent.wei;
  }
  assert.equal(total, 51n * SALE_WEI);
  assert.equal(budget(10_000_000_000n), 51n * SALE_WEI); // capped
});

test("sending again without a new prize adds no gas", () => {
  const book = gasBook(file());
  book.claimed(account, 2_500_000_000n);
  book.sent(burn(account, 10_000_000n));
  book.reserve(account);
  book.sent(burn(account, 10_000_000n));
  refused(() => book.reserve(account));
  book.claimed(account, 2_500_000_000n); // a second prize
  book.sent(burn(account, 10_000_000n));
  assert.equal(book.reserve(account).wei, GAS_WEI);
});

test("the budget follows the prize, not what the winner sends", () => {
  const book = gasBook(file());
  book.claimed(account, 10_000_000n); // won 1 USDC
  book.sent(burn(account, 1_000_000_000n)); // sends 100 of their own
  assert.equal(book.reserve(account).wei, budget(10_000_000n));
  refused(() => book.reserve(account));
});
