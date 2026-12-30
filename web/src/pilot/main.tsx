// Mainnet pilot: organizer and winner screens. Built on its own (vite.pilot.config.ts).
import "../polyfill";
import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/anton/latin-400.css";
import "@fontsource-variable/dm-sans";
import "../styles.css";
import "./pilot.css";
import { deployment } from "./chain";
import { Landing } from "./Landing";
import { Organizer } from "./Organizer";
import { isClaimHash } from "./short-link";
import { Card, Logo, Toasts, useRun } from "./ui";
import { Winner } from "./Winner";
import { Terms } from "./Terms";
import { LangSelect, tr, useLang } from "./lang";

function App() {
  const [hash, setHash] = useState(location.hash);
  useLang();
  const { busy, problem, run, clear } = useRun();
  useEffect(() => {
    const change = () => {
      setHash(location.hash);
      clear();
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, [clear]);

  if (hash === "" || hash === "#" || hash === "#/") return <Landing />;
  const organizer = hash.startsWith("#/organizador");
  const claiming = isClaimHash(hash);
  const terms = hash.startsWith("#/terminos");
  return (
    <div className="app">
      <header className="top">
        <Logo />
        {!claiming && (
          <nav className="tabs">
            <a href="#/premio" className={organizer || terms ? "" : "on"}>{tr("Mi premio", "Meu prêmio", "My prize")}</a>
            <a href="#/organizador" className={organizer ? "on" : ""}>{tr("Organizador", "Organizador", "Organizer")}</a>
          </nav>
        )}
        <div className="top-right">
          <span className="net">MAINNET</span>
          <LangSelect />
        </div>
      </header>
      <main>
        {terms ? (
          <Terms />
        ) : !deployment ? (
          <Card title={tr("Falta desplegar", "Falta implantar", "Not deployed yet")}>
            <p><code>.\scripts\mainnet-deploy.ps1</code></p>
          </Card>
        ) : organizer ? (
          <Organizer run={run} busy={busy} />
        ) : (
          <Winner key={hash} hash={hash} run={run} busy={busy} />
        )}
      </main>
      <footer className="note">{tr("Piloto en mainnet. Hecho en Perú 🇵🇪", "Piloto na mainnet. Feito no Peru 🇵🇪", "Mainnet pilot. Made in Peru 🇵🇪")} · <a href="#/terminos">{tr("Términos", "Termos", "Terms")}</a></footer>
      <Toasts busy={busy} problem={problem} clear={clear} />
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
