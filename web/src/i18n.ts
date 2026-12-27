// Two languages, side by side where each text is used: t("Hola", "Hello").
import { useSyncExternalStore } from "react";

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

export const t = (es: string, en: string) => (lang === "es" ? es : en);
export const locale = () => (lang === "es" ? "es-PE" : "en-US");

function describePage() {
  document.documentElement.lang = lang;
  document.title = t("Aterriza · Tu premio en soles", "Aterriza · Your prize in soles");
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
