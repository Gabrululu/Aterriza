// How someone gets their soles. On-chain there are only two methods: to a phone
// number, or cash. In Peru, Yape, Plin and bank apps pay each other by phone
// number, so which app the person uses travels inside the encrypted details.
import { t } from "./i18n";

/** Contract bit 1 (`METHOD_YAPE`): any payment to a mobile number. */
export const PHONE = 1;
export const CASH = 2;

export type App = "yape" | "plin" | "other";

export const APPS: App[] = ["yape", "plin", "other"];

export const appName = (app: App) =>
  app === "yape" ? "Yape" : app === "plin" ? "Plin" : t("Otra app", "Other app");

export const packPhone = (app: App, phone: string) => `${app}|${phone}`;

/** Older orders carry only the number, and were always Yape. */
export function unpackPhone(details: string): { app: App; phone: string } {
  const [first, second] = details.split("|");
  if (second === undefined) return { app: "yape", phone: first };
  return { app: APPS.includes(first as App) ? (first as App) : "other", phone: second };
}
