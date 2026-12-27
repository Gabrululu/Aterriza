import { useEffect, useState } from "react";
import Claim from "./pages/Claim";
import Home from "./pages/Home";
import Organizer from "./pages/Organizer";
import Shop from "./pages/Shop";
import { config } from "./config";
import { Session, restoreSession } from "./session";
import { Account, Card, SignIn } from "./ui";

const useHash = () => {
  const [hash, setHash] = useState(window.location.hash);
  useEffect(() => {
    const on = () => setHash(window.location.hash);
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return hash;
};

export default function App() {
  const hash = useHash();
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    restoreSession().then(setSession).finally(() => setReady(true));
  }, []);

  const claiming = hash.startsWith("#/claim/");
  const page = hash.startsWith("#/bodega") ? "shop" : hash.startsWith("#/organizador") ? "organizer" : "home";
  /** Set when the visitor scanned the QR at a shop's counter. */
  const scanned = /^#\/vender\/([CG][A-Z2-7]{55})$/.exec(hash)?.[1];

  let body;
  if (claiming) {
    body = <Claim hash={hash} onSession={setSession} />;
  } else if (!config.deployment.market) {
    body = (
      <Card>
        <p className="error">Faltan los contratos: corre <code>pnpm run deploy</code> en la carpeta zk.</p>
      </Card>
    );
  } else if (!ready) {
    body = <p className="hint">Cargando…</p>;
  } else if (!session) {
    const names = { home: "Ganador", shop: "Bodega", organizer: "Organizador" };
    body = <SignIn name={names[page]} onSession={setSession} />;
  } else {
    const Page = { home: Home, shop: Shop, organizer: Organizer }[page];
    body = (
      <>
        <Account session={session} onExit={() => setSession(null)} />
        <Page key={session.address} session={session} scanned={scanned} />
      </>
    );
  }

  return (
    <main>
      <header>Aterriza</header>
      {!claiming && (
        <nav>
          <a href="#/" className={page === "home" ? "on" : ""}>Cobrar en soles</a>
          <a href="#/bodega" className={page === "shop" ? "on" : ""}>Soy bodega</a>
          <a href="#/organizador" className={page === "organizer" ? "on" : ""}>Organizo un evento</a>
        </nav>
      )}
      {body}
      <footer>Red de prueba (testnet): no son fondos reales · Stellar Hacks: Full Orbit</footer>
    </main>
  );
}
