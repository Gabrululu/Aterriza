import { setLang, t, useLang } from "./i18n";

/** A prize coming down to land. */
export function Mark() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <path d="M3 14a13 11 0 0 1 26 0c-3-2.500-6-2.500-8.700 0-2.800-2.500-5.800-2.500-8.600 0-2.700-2.500-5.700-2.500-8.700 0z" />
      <path d="M3.500 14.500 14 24M28.500 14.500 18 24M16 13v10" fill="none" stroke="currentColor" strokeWidth="1.600" />
      <rect x="11" y="23" width="10" height="7" rx="1.500" />
    </svg>
  );
}

export function Logo() {
  return (
    <a href="#/" className="logo" aria-label={t("Aterriza, inicio", "Aterriza, home")}>
      <Mark />
      <span>aterriza</span>
    </a>
  );
}

export function LangSwitch() {
  const lang = useLang();
  return (
    <div className="lang" role="group" aria-label={t("Idioma", "Language")}>
      {(["es", "en"] as const).map((l) => (
        <button key={l} className={lang === l ? "on" : ""} aria-pressed={lang === l} onClick={() => setLang(l)}>
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
