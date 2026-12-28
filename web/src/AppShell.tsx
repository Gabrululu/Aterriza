import { useEffect, useState } from "react";
import { Logo, PrefsMenu } from "./Logo";
import { config } from "./config";
import { moneyWord, t } from "./i18n";
import Claim from "./pages/Claim";
import Home from "./pages/Home";
import Organizer from "./pages/Organizer";
import Shop from "./pages/Shop";
import { Session, restoreSession } from "./session";
import { Account, Card, SignIn } from "./ui";

const pages = () => ({
  home: {
    name: t("Ganador", "Winner"),
    title: t("Cobra tu premio", "Cash your prize"),
    lead: t(`Entra para ver tus dólares y cambiarlos por ${moneyWord()} en una bodega.`, `Sign in to see your dollars and swap them for ${moneyWord()} at a corner shop.`),
    Page: Home,
  },
  shop: {
    name: t("Bodega", "Shop"),
    title: t("Tu bodega", "Your shop"),
    lead: t(`Recibe pedidos, paga en ${moneyWord()} y quédate con los dólares.`, `Take orders, pay in ${moneyWord()} and keep the dollars.`),
    Page: Shop,
  },
  organizer: {
    name: t("Organizador", "Organizer"),
    title: t("Reparte premios", "Hand out prizes"),
    lead: t("Paga los premios de tu evento y cuida que todo salga bien.", "Pay your event prizes and make sure everything goes well."),
    Page: Organizer,
  },
});

export default function AppShell({ hash }: { hash: string }) {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    restoreSession().then(setSession).finally(() => setReady(true));
  }, []);

  const claiming = hash.startsWith("#/claim/");
  const page = hash.startsWith("#/bodega") ? "shop" : hash.startsWith("#/organizador") ? "organizer" : "home";
  /** Set when the visitor scanned the QR at a shop's counter. */
  const scanned = /^#\/vender\/([CG][A-Z2-7]{55})$/.exec(hash)?.[1];
  const { name, title, lead, Page } = pages()[page];

  let body;
  if (claiming) {
    body = <Claim hash={hash} onSession={setSession} />;
  } else if (!config.deployment.market) {
    body = (
      <Card>
        <p>{t("Aterriza todavía no está listo en este sitio. Vuelve en un momento.", "Aterriza is not ready on this site yet. Come back in a moment.")}</p>
      </Card>
    );
  } else if (!ready) {
    body = <p className="loading">{t("Cargando…", "Loading…")}</p>;
  } else if (!session) {
    body = <SignIn key={page} name={name} title={title} lead={lead} onSession={setSession} />;
  } else {
    body = (
      <>
        <Account session={session} onExit={() => setSession(null)} />
        <Page key={session.address} session={session} scanned={scanned} />
      </>
    );
  }

  return (
    <div className="app">
      <header className="top">
        <Logo />
        {!claiming && (
          <nav className="tabs">
            <a href="#/premio" className={page === "home" ? "on" : ""}>{t("Mi premio", "My prize")}</a>
            <a href="#/bodega" className={page === "shop" ? "on" : ""}>{t("Bodega", "Shop")}</a>
            <a href="#/organizador" className={page === "organizer" ? "on" : ""}>{t("Organizador", "Organizer")}</a>
          </nav>
        )}
        <PrefsMenu />
      </header>
      <main>{body}</main>
      <footer className="note">
        {t("Versión de prueba: no es dinero real.", "Test version: this is not real money.")}{" "}
        <a href="#/terminos">{t("Términos y responsabilidades", "Terms and responsibilities")}</a>
      </footer>
    </div>
  );
}
