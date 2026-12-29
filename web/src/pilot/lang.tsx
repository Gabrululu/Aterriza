// Spanish, Portuguese and English. Each text is written where it is used, in the
// three languages, so none can be forgotten.
import { useSyncExternalStore } from "react";

export const LANGS = { es: { label: "ES", name: "Español", locale: "es-PE" }, pt: { label: "PT", name: "Português", locale: "pt-BR" }, en: { label: "EN", name: "English", locale: "en-US" } };
export type Lang = keyof typeof LANGS;

const KEY = "aterriza-pilot-lang";

function first(): Lang {
  const saved = localStorage.getItem(KEY);
  const wanted = saved ?? navigator.language.slice(0, 2);
  return wanted in LANGS ? (wanted as Lang) : "es";
}

let current = first();
const titles = { es: "Aterriza · Tu premio en tu moneda local", pt: "Aterriza · Seu prêmio na sua moeda local", en: "Aterriza · Your prize in your local currency" };
function mark() {
  document.documentElement.lang = current;
  document.title = titles[current];
}
mark();
const listeners = new Set<() => void>();

export function setLang(next: Lang) {
  current = next;
  localStorage.setItem(KEY, next);
  mark();
  listeners.forEach((f) => f());
}

const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};

/** Call it once at the top of the app, so a change redraws every screen. */
export const useLang = () => useSyncExternalStore(subscribe, () => current);

export const tr = (es: string, pt: string, en: string): string => ({ es, pt, en })[current];
export const locale = () => LANGS[current].locale;

export function LangSelect() {
  const lang = useLang();
  return (
    <select className="lang" value={lang} aria-label={tr("Idioma", "Idioma", "Language")} onChange={(e) => setLang(e.target.value as Lang)}>
      {Object.entries(LANGS).map(([code, l]) => (
        <option key={code} value={code} title={l.name}>{l.label}</option>
      ))}
    </select>
  );
}
