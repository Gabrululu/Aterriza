// Amounts as people read them. Token units have 7 decimals.
import { UserError, t } from "./i18n";

const UNIT = 10_000_000n;

/** Digital dollars (USDC), always with at least two decimals. */
export const usdc = (amount: bigint) => {
  const frac = (amount % UNIT).toString().padStart(7, "0").replace(/0+$/, "");
  return `US$\u00a0${amount / UNIT}.${frac.padEnd(2, "0")}`;
};

export const soles = (cents: bigint | number) => `S/\u00a0${(Number(cents) / 100).toFixed(2)}`;

export function parseUsdc(text: string): bigint {
  const m = /^\s*(\d{1,9})(?:[.,](\d{1,7}))?\s*$/.exec(text);
  if (!m) throw new UserError(t("Escribe un monto, por ejemplo 2.50", "Type an amount, for example 2.50"));
  return BigInt(m[1]) * UNIT + BigInt((m[2] ?? "").padEnd(7, "0"));
}

/** Céntimos paid for `amount` at `rate` céntimos per dollar, rounded down like the contract. */
export const toCents = (amount: bigint, rate: number) => (amount * BigInt(rate)) / UNIT;
