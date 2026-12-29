import { test } from "node:test";
import assert from "node:assert/strict";
import { spendable, walletReport } from "./wallets.mjs";

const gas = (balance) => ({ address: "0xabc", perSend: 30_000_000_000_000n, cap: 50, today: () => 3, balance });

test("the reserve is not spendable", () => {
  assert.equal(spendable({ balance: 30_000_000n, numSubEntries: 1 }), 15_000_000n);
  assert.equal(spendable({ balance: 1n, numSubEntries: 0 }), 0n);
});

test("reports both balances and marks low ones", async () => {
  const server = { getAccountEntry: async () => ({ balance: 123_456_789n, numSubEntries: 0 }) };
  const r = await walletReport({ server, feeAddress: "G", gas: gas(async () => 300_000_000_000_000n) });
  assert.deepEqual(r.fee, { address: "G", xlm: "11.3456789", low: false });
  assert.deepEqual(r.gas, { address: "0xabc", eth: "0.0003", sends: 10, low: true, today: 3, cap: 50 });
});

test("an unreadable balance does not break the panel", async () => {
  const fail = async () => { throw new Error("offline"); };
  const r = await walletReport({ server: { getAccountEntry: fail }, feeAddress: "G", gas: gas(fail) });
  assert.deepEqual([r.fee.xlm, r.fee.low, r.gas.eth, r.gas.sends, r.gas.low], [null, false, null, null, false]);
  assert.equal((await walletReport({ server: { getAccountEntry: fail }, feeAddress: "G", gas: null })).gas, null);
});
