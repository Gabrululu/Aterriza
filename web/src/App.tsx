import { useEffect, useMemo, useState } from "react";
import { IndexedDBStorage, SmartAccountKit } from "smart-account-kit";
import { config, contractUrl, txUrl } from "./config";
import { Prize, formatAmount, getBalance, getPrize, getTokenInfo } from "./chain";
import { ClaimLink, parseLink, signClaim } from "./link";

const kit = new SmartAccountKit({
  rpcUrl: config.rpcUrl,
  networkPassphrase: config.networkPassphrase,
  accountWasmHash: config.accountWasmHash,
  webauthnVerifierAddress: config.webauthnVerifier,
  // Same relayer pays for the account creation and for the claim.
  relayerUrl: config.claimRelayerUrl,
  storage: new IndexedDBStorage(),
});

interface Loaded {
  prize: Prize;
  symbol: string;
  decimals: number;
}

interface Done {
  wallet: string;
  hash: string;
  balance: bigint;
}

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-6)}`;

function describeError(e: unknown): string {
  if (e instanceof Error) {
    if (e.name === "NotAllowedError") return "Cancelaste la huella o el rostro. Puedes intentarlo otra vez.";
    return e.message;
  }
  return "Algo salió mal. Intenta otra vez.";
}

export default function App() {
  const link = useMemo<ClaimLink | null>(() => parseLink(window.location.hash), []);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);

  useEffect(() => {
    if (!link) return;
    (async () => {
      try {
        const prize = await getPrize(link.contractId, link.prizeId);
        const info = await getTokenInfo(prize.token);
        setLoaded({ prize, ...info });
      } catch {
        setLoadError("No encontramos este premio. Revisa que el link esté completo.");
      }
    })();
  }, [link]);

  if (!link) {
    return (
      <Shell>
        <h1>Aterriza</h1>
        <p className="lead">Abre el link de tu premio para reclamarlo. Este link no es válido o está incompleto.</p>
      </Shell>
    );
  }

  const expired = loaded ? Date.now() / 1000 >= loaded.prize.expiresAt : false;
  const amount = loaded ? `${formatAmount(loaded.prize.amount, loaded.decimals)} ${loaded.symbol}` : "";

  async function claim() {
    if (!link || !loaded) return;
    setError(null);
    try {
      setBusy("Preparando tu cuenta…");
      const restored = await kit.connectWallet().catch(() => null);
      let wallet = restored?.contractId;

      if (!wallet) {
        setBusy("Crea tu llave con huella o rostro…");
        const created = await kit.createWallet("Aterriza", "Ganador", { autoSubmit: true });
        if (created.submitResult && !created.submitResult.success) {
          throw new Error(created.submitResult.error.message);
        }
        wallet = created.contractId;
      }

      setBusy("Reclamando tu premio…");
      const res = await fetch(`${config.claimRelayerUrl}/claim`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          id: link.prizeId,
          to: wallet,
          signature: signClaim(link, wallet),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "No se pudo reclamar el premio.");

      const balance = await getBalance(loaded.prize.token, wallet).catch(() => loaded.prize.amount);
      // The secret in the link is spent; drop it from the address bar and history.
      history.replaceState(null, "", window.location.pathname + window.location.search);
      setDone({ wallet, hash: data.hash, balance });
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(null);
    }
  }

  if (done && loaded) {
    return (
      <Shell>
        <p className="badge ok">Premio recibido</p>
        <h1>{amount}</h1>
        <p className="lead">Ya están en tu cuenta. Los cambias a soles cuando tú quieras.</p>
        <dl className="facts">
          <dt>Tu saldo</dt>
          <dd>{formatAmount(done.balance, loaded.decimals)} {loaded.symbol}</dd>
          <dt>Tu cuenta</dt>
          <dd><a href={contractUrl(done.wallet)} target="_blank" rel="noreferrer">{short(done.wallet)}</a></dd>
          <dt>Transacción</dt>
          <dd><a href={txUrl(done.hash)} target="_blank" rel="noreferrer">{short(done.hash)}</a></dd>
        </dl>
        <button className="primary" disabled>Cobrar en soles</button>
        <p className="hint">
          Próximamente: te llevamos a P2P.me para recibir soles por Yape o Plin. Mientras tanto tus fondos
          quedan seguros en tu cuenta, protegida por tu huella o rostro.
        </p>
      </Shell>
    );
  }

  return (
    <Shell>
      {loadError ? (
        <p className="error">{loadError}</p>
      ) : !loaded ? (
        <p className="lead">Buscando tu premio…</p>
      ) : (
        <>
          <p className={`badge ${loaded.prize.status === "Open" && !expired ? "ok" : "off"}`}>
            {loaded.prize.status === "Claimed"
              ? "Ya reclamado"
              : loaded.prize.status === "Reclaimed"
                ? "Devuelto al organizador"
                : expired
                  ? "Vencido"
                  : "Disponible"}
          </p>
          <h1>{amount}</h1>
          <p className="lead">
            Tienes un premio. No necesitas wallet ni cuenta en un exchange: tu huella o rostro crea tu cuenta.
          </p>
          {loaded.prize.status === "Open" && !expired && (
            <>
              <button className="primary" onClick={claim} disabled={busy !== null}>
                {busy ?? "Reclamar mi premio"}
              </button>
              <p className="hint">
                Vence el {new Date(loaded.prize.expiresAt * 1000).toLocaleDateString("es-PE")}. Red de prueba
                (testnet): no son fondos reales.
              </p>
            </>
          )}
          {error && <p className="error">{error}</p>}
        </>
      )}
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main>
      <header>Aterriza</header>
      <section className="card">{children}</section>
      <footer>Hecho para Stellar Hacks: Full Orbit</footer>
    </main>
  );
}
