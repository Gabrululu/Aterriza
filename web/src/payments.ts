// How someone gets paid. On-chain there are only two methods: to an account
// (bit 1) or in cash (bit 2). Which app, and its number or key, travel inside
// the details encrypted to the shop.
import { COUNTRIES, CountryCode } from "./country";
import { t, tt } from "./i18n";

/** Contract bit 1 (`METHOD_YAPE`): any transfer to a phone, account or key. */
export const DIGITAL = 1;
export const CASH = 2;

export function methodName(country: CountryCode, id: string) {
  if (id === "other") return t("Otra app", "Other app");
  if (id === "bank") return t("Transferencia", "Bank transfer");
  return COUNTRIES[country].methods.find((m) => m.id === id)?.name ?? t("Transferencia", "Transfer");
}

/** "Yape, Plin": the apps to mention for a country. */
export const methodList = (country: CountryCode) =>
  COUNTRIES[country].methods
    .filter((m) => m.id !== "other" && m.id !== "bank")
    .map((m) => m.name)
    .slice(0, 2)
    .join(", ");

export function methodHint(country: CountryCode, id: string) {
  const m = COUNTRIES[country].methods.find((x) => x.id === id);
  if (!m) return "";
  return m.input === "phone" ? t(`${m.digits} dígitos`, `${m.digits} digits`) : tt(m.hint!);
}

export function validAccount(country: CountryCode, id: string, value: string) {
  const m = COUNTRIES[country].methods.find((x) => x.id === id);
  if (!m) return false;
  return m.input === "phone" ? value.length === m.digits && /^\d+$/.test(value) : value.trim().length >= 4;
}

export const packAccount = (id: string, value: string) => `${id}|${value.replace(/\|/g, " ").trim()}`;

/** Older orders carry only the number, and were always Yape. */
export function unpackAccount(details: string): { id: string; value: string } {
  const at = details.indexOf("|");
  return at < 0 ? { id: "yape", value: details } : { id: details.slice(0, at), value: details.slice(at + 1) };
}
