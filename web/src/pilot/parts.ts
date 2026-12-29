// Selling a big prize in parts: P2P.me limits how much each order can be.
// USDC amounts with 6 decimals, as on Base. No imports, so it can be checked on its own.

/** Smallest part, so a prize is not cut into crumbs (the relayer's gas budget counts on it). */
export const MIN_PART = 5_000_000n;

const min = (a: bigint, b: bigint) => (a < b ? a : b);

/** The smallest and largest part that can be sold now, out of `total`, with `limit` per order. */
export function partRange(total: bigint, limit: bigint): { least: bigint; most: bigint } {
  const step = min(MIN_PART, limit);
  if (total <= limit) return { least: min(step, total), most: total };
  // Never leave behind less than one smallest part.
  return { least: step, most: min(limit, total - step) };
}

/** The part to sell: what was asked (or the most possible), kept inside the rules. */
export function choosePart(total: bigint, limit: bigint, wanted?: bigint): bigint {
  const { least, most } = partRange(total, limit);
  if (wanted === undefined) return most;
  if (wanted >= total && total <= limit) return total;
  if (wanted > most) return most;
  return wanted < least ? least : wanted;
}

/** How many orders are still needed at least. */
export const partsLeft = (total: bigint, limit: bigint) => (limit > 0n ? Number((total + limit - 1n) / limit) : 0);
