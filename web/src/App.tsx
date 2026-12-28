import { Suspense, lazy, useEffect, useState } from "react";
import { useCountry } from "./country";
import { t, useLang } from "./i18n";
import Landing from "./pages/Landing";
import Terms from "./pages/Terms";

// Account and chain code is large: load it only when someone goes into the app.
const AppShell = lazy(() => import("./AppShell"));

const useHash = () => {
  const [hash, setHash] = useState(window.location.hash);
  useEffect(() => {
    const on = () => {
      setHash(window.location.hash);
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return hash;
};

export default function App() {
  const hash = useHash();
  // Re-render everything when the language or the country changes.
  useLang();
  useCountry();
  if (hash === "" || hash === "#" || hash === "#/") return <Landing />;
  if (hash === "#/terminos") return <Terms />;
  return (
    <Suspense fallback={<p className="loading">{t("Cargando…", "Loading…")}</p>}>
      <AppShell hash={hash} />
    </Suspense>
  );
}
