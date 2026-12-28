// Two languages, side by side where each text is used: t("Hola", "Hello").
import { useSyncExternalStore } from "react";
import { COUNTRIES, CountryCode, getCountry } from "./country";

export type Lang = "es" | "en";

const KEY = "aterriza:lang";
const listeners = new Set<() => void>();
const isLang = (v: unknown): v is Lang => v === "es" || v === "en";

/** `?lang=en` wins, then the saved choice, then the browser's language. */
function initial(): Lang {
  const asked = new URLSearchParams(window.location.search).get("lang");
  if (isLang(asked)) {
    localStorage.setItem(KEY, asked);
    return asked;
  }
  const saved = localStorage.getItem(KEY);
  if (isLang(saved)) return saved;
  return navigator.language.toLowerCase().startsWith("es") ? "es" : "en";
}

let lang = initial();

/** "Bodega" is the Peruvian word; elsewhere in Spanish it is a "tienda". */
const local = (es: string) =>
  getCountry() === "PE" ? es : es.replace(/bodega/g, "tienda").replace(/Bodega/g, "Tienda");

export const t = (es: string, en: string) => (lang === "es" ? local(es) : en);

/** Pick from a [Spanish, English] pair. */
export const tt = ([es, en]: [string, string]) => (lang === "es" ? es : en);

/** The currency word of a country: "soles", "pesos", "reais"… */
export const moneyWord = (country: CountryCode = getCountry()) => tt(COUNTRIES[country].money);
export const locale = () => (lang === "es" ? "es-PE" : "en-US");

function describePage() {
  document.documentElement.lang = lang;
  document.title = t("Aterriza · Tu premio en tu moneda", "Aterriza · Your prize in your currency");
}
describePage();

export function setLang(next: Lang) {
  lang = next;
  localStorage.setItem(KEY, next);
  describePage();
  listeners.forEach((notify) => notify());
}

export const useLang = () =>
  useSyncExternalStore(
    (notify) => {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
    () => lang,
  );

/** An error whose message was written for the person reading it. */
export class UserError extends Error {
  code?: number;
}
