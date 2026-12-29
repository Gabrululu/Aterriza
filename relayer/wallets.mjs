// The two balances the relayer spends from, for the admin's panel: XLM for the
// Stellar fees and ETH on Base for the winners' gas. Addresses only, no keys.

const STROOPS = 10_000_000n;
const BASE_RESERVE = 5_000_000n; // 0.5 XLM, locked per account entry
export const LOW_XLM = 5n * STROOPS;
export const LOW_SENDS = 20;

/** Stroops the account can actually spend. */
export const spendable = ({ balance, numSubEntries }) => {
  const free = BigInt(balance) - BigInt(2 + Number(numSubEntries)) * BASE_RESERVE;
  return free > 0n ? free : 0n;
};

const decimal = (v, places) => {
  const unit = 10n ** BigInt(places);
  const rest = (v % unit).toString().padStart(places, "0").replace(/0+$/, "");
  return rest ? `${v / unit}.${rest}` : `${v / unit}`;
};

/** A balance that cannot be read comes back as null: the panel still opens. */
export async function walletReport({ server, feeAddress, gas }) {
  const read = (promise) => promise.catch((e) => (console.log(`  balance unavailable: ${e.shortMessage ?? e.message}`), null));
  const [entry, wei] = await Promise.all([
    read(server.getAccountEntry(feeAddress)),
    gas ? read(gas.balance()) : null,
  ]);
  const stroops = entry && spendable(entry);
  const sends = wei === null ? null : Number(wei / gas.perSend);
  return {
    fee: { address: feeAddress, xlm: entry ? decimal(stroops, 7) : null, low: Boolean(entry) && stroops < LOW_XLM },
    gas: gas
      ? { address: gas.address, eth: wei === null ? null : decimal(wei, 18), sends, low: sends !== null && sends < LOW_SENDS, today: gas.today(), cap: gas.cap }
      : null,
  };
}
