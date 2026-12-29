// Gas on Base for winners, so they never need to get ETH themselves. The organizer's
// per-person fee repays it. thirdweb does not sponsor mainnet gas on its free plan.
//
// ETH is sent only to the Base wallet that a prize winner's smart account sent
// its USDC to, through this relayer. Each claimed prize gives a budget that grows
// with its size (a big prize is sold in several orders) and is sent in small
// amounts, only when the wallet runs low.

import { readFileSync, writeFileSync } from "node:fs";
import { scValToNative } from "@stellar/stellar-sdk";
import { createPublicClient, createWalletClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";
import { HttpError } from "./validate.mjs";

export const MIN_PRIZE = 5_000_000n; // 0.5 USDC in Stellar units
export const SALE_WEI = 15_000_000_000_000n; // 0.000015 ETH; one cash-out used about 0.000012
export const GAS_WEI = 2n * SALE_WEI; // the most sent at once
const PART = 50_000_000n; // 5 USDC in Stellar units, the smallest part the app sells
const DAILY_CAP = 50;

/** One sale per part of the prize (50 at most: a 250 USDC prize in 5 USDC parts), plus one to spare. */
export const budget = (amount) => {
  const parts = (amount + PART - 1n) / PART;
  return ((parts < 50n ? parts : 50n) + 1n) * SALE_WEI;
};

/** Who claimed a prize here, where they sent it, and how much gas they can still get. */
export function gasBook(file) {
  // `open`: per account, the claimed prize amount not yet turned into a gas budget.
  let book = { claimed: [], sent: {}, days: {}, open: {}, due: {} };
  try {
    book = { ...book, ...JSON.parse(readFileSync(file, "utf8")) };
  } catch {
    // first run
  }
  const save = () => writeFileSync(file, JSON.stringify(book, null, 1));
  const today = () => new Date().toISOString().slice(0, 10);

  return {
    cap: DAILY_CAP,
    /** Gas sends made today. */
    today: () => book.days[today()] ?? 0,
    /** `amount` is the prize's, read from the contract: it caps the gas budget. */
    claimed(account, amount) {
      if (!book.claimed.includes(account)) book.claimed.push(account);
      book.open[account] = String(BigInt(book.open[account] ?? 0) + BigInt(amount));
      save();
    },
    /** `func` is a relayed deposit_for_burn_with_hook that already succeeded. */
    sent(func) {
      const args = func.invokeContract.args;
      const account = scValToNative(args[0]);
      const amount = BigInt(scValToNative(args[1]));
      const recipient = `0x${Buffer.from(scValToNative(args[3])).subarray(12).toString("hex")}`;
      if (amount >= MIN_PRIZE && book.claimed.includes(account)) {
        book.sent[account] = recipient;
        // Books written before `open` existed only listed the accounts.
        const older = book.fresh?.includes(account);
        const open = BigInt(book.open[account] ?? (older ? amount : 0));
        if (open > 0n) {
          delete book.open[account];
          if (older) book.fresh = book.fresh.filter((a) => a !== account);
          // Sending more than was won earns no extra gas.
          book.due[account] = String(BigInt(book.due[account] ?? 0) + budget(amount < open ? amount : open));
        }
        save();
      }
    },
    /** Reserves the payment so two requests cannot both get it. */
    reserve(account) {
      const recipient = book.sent[account];
      if (!recipient) throw new HttpError(403, "no prize from this account reached Base through this relayer");
      const due = BigInt(book.due[account] ?? 0);
      if (due <= 0n) throw new HttpError(403, "gas was already sent once");
      if ((book.days[today()] ?? 0) >= DAILY_CAP) throw new HttpError(429, "daily gas limit reached");
      const wei = due < GAS_WEI ? due : GAS_WEI;
      book.due[account] = String(due - wei);
      book.days[today()] = (book.days[today()] ?? 0) + 1;
      save();
      return { to: recipient, wei };
    },
    release(account, wei) {
      book.due[account] = String(BigInt(book.due[account] ?? 0) + wei);
      book.days[today()] -= 1;
      save();
    },
  };
}

/** Returns a function that funds the winner of `account`, using the gas wallet's key. */
export function gasSender(privateKey, book, rpcUrl = "https://mainnet.base.org") {
  const wallet = createWalletClient({ account: privateKeyToAccount(privateKey), chain: base, transport: http(rpcUrl) });
  const chain = createPublicClient({ chain: base, transport: http(rpcUrl) });
  const fund = async (account) => {
    const { to, wei } = book.reserve(account);
    let hash;
    try {
      hash = await wallet.sendTransaction({ to, value: wei });
    } catch (e) {
      book.release(account, wei); // nothing left the gas wallet
      throw new HttpError(503, `could not send gas: ${e.shortMessage ?? e.message}`);
    }
    await chain.waitForTransactionReceipt({ hash });
    return { hash };
  };
  fund.address = wallet.account.address;
  fund.perSend = GAS_WEI;
  fund.cap = book.cap;
  fund.today = book.today;
  fund.balance = () => chain.getBalance({ address: fund.address });
  return fund;
}
