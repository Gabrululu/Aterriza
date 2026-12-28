// Amounts as people read them. Token units have 7 decimals.
import { COUNTRIES, CountryCode, getCountry } from "./country";
import { UserError, locale, t } from "./i18n";

const UNIT = 10_000_000n;

/** Digital dollars (USDC), always with at least two decimals. */
export const usdc = (amount: bigint) => {
  const frac = (amount % UNIT).toString().padStart(7, "0").replace(/0+$/, "");
  return `US$\u00a0${amount / UNIT}.${frac.padEnd(2, "0")}`;
};

/** Hundredths of the country's currency, as the contract stores prices. */
export const money = (cents: bigint | number, country: CountryCode = getCountry()) => {
  const { symbol, decimals } = COUNTRIES[country];
  const amount = (Number(cents) / 100).toLocaleString(locale(), {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return `${symbol}\u00a0${amount}`;
};

/** A typed price to hundredths. Currencies without decimals ignore separators. */
export function parsePrice(text: string, country: CountryCode): number {
  const clean =
    COUNTRIES[country].decimals === 0 ? text.replace(/[.,\s]/g, "") : text.trim().replace(",", ".");
  return Math.round(Number(clean) * 100);
}

export function parseUsdc(text: string): bigint {
  const m = /^\s*(\d{1,9})(?:[.,](\d{1,7}))?\s*$/.exec(text);
  if (!m) throw new UserError(t("Escribe un monto, por ejemplo 2.50", "Type an amount, for example 2.50"));
  return BigInt(m[1]) * UNIT + BigInt((m[2] ?? "").padEnd(7, "0"));
}

/** Hundredths paid for `amount` at `rate` hundredths per dollar, rounded down like the contract. */
export const toCents = (amount: bigint, rate: number) => (amount * BigInt(rate)) / UNIT;

/** A contract deadline (seconds) as a local day and time. */
export const until = (seconds: number) =>
  new Date(seconds * 1000).toLocaleString(locale(), { weekday: "short", hour: "numeric", minute: "2-digit" });
