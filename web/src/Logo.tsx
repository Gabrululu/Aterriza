import { useEffect, useRef } from "react";
import { CODES, COUNTRIES, CountryCode, setCountry, useCountry } from "./country";
import { setLang, t, tt, useLang } from "./i18n";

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

export function CountrySelect() {
  const country = useCountry();
  return (
    <select className="country" value={country} onChange={(e) => setCountry(e.target.value as CountryCode)} aria-label={t("País", "Country")}>
      {CODES.map((code) => (
        <option key={code} value={code}>
          {tt(COUNTRIES[code].name)}
        </option>
      ))}
    </select>
  );
}

/** Country and language behind one button, for the headers. */
export function PrefsMenu() {
  const country = useCountry();
  const lang = useLang();
  const menu = useRef<HTMLDetailsElement>(null);

  // A <details> stays open on its own: close it on outside taps and Escape.
  useEffect(() => {
    const close = (e: Event) => {
      const el = menu.current;
      if (!el?.open) return;
      if (e instanceof KeyboardEvent) {
        if (e.key !== "Escape") return;
        el.querySelector("summary")?.focus();
      } else if (el.contains(e.target as Node)) return;
      el.open = false;
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, []);

  return (
    <details className="menu" ref={menu}>
      <summary aria-label={`${t("País e idioma", "Country and language")}: ${tt(COUNTRIES[country].name)}, ${lang.toUpperCase()}`}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18" />
        </svg>
        {country} · {lang.toUpperCase()}
      </summary>
      <div className="panel">
        <p>{t("Idioma", "Language")}</p>
        <LangSwitch />
        <p>{t("País", "Country")}</p>
        <ul>
          {CODES.map((code) => (
            <li key={code}>
              <button
                className={code === country ? "on" : ""}
                aria-pressed={code === country}
                onClick={() => {
                  setCountry(code);
                  if (menu.current) menu.current.open = false;
                }}
              >
                <span>{tt(COUNTRIES[code].name)}</span>
                <small>{COUNTRIES[code].symbol}</small>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </details>
  );
}
