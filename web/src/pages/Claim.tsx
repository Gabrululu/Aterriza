// The winner opens the link: a passkey account is created and the prize lands in it.
import { useEffect, useMemo, useState } from "react";
import { Prize, formatAmount, getBalance, getPrize, getTokenInfo } from "../chain";
import { config, contractUrl, txUrl } from "../config";
import { ClaimLink, parseLink, signClaim } from "../link";
import { short } from "../market";
import { Session, createPasskey, restoreSession } from "../session";
import { Card, Feedback, useAction } from "../ui";

interface Loaded {
  prize: Prize;
  symbol: string;
  decimals: number;
}

interface Done {
  account: string;
  hash: string;
  balance: bigint;
}

export default function Claim({ hash, onSession }: { hash: string; onSession(s: Session): void }) {
  // Read once: the secret is removed from the address bar after claiming.
  const link = useMemo<ClaimLink | null>(() => parseLink(hash), []);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [missing, setMissing] = useState(false);
  const [done, setDone] = useState<Done | null>(null);
  const action = useAction();

  useEffect(() => {
    if (!link) return setMissing(true);
    (async () => {
      const prize = await getPrize(link.contractId, link.prizeId);
      setLoaded({ prize, ...(await getTokenInfo(prize.token)) });
    })().catch(() => setMissing(true));
  }, [link]);

  if (missing) {
    return (
      <Card>
        <p className="error">No encontramos este premio. Revisa que el link esté completo.</p>
      </Card>
    );
  }
  if (!link || !loaded) return <p className="hint">Buscando tu premio…</p>;

  const { prize, symbol, decimals } = loaded;
  const amount = `${formatAmount(prize.amount, decimals)} ${symbol}`;
  const open = prize.status === "Open" && Date.now() / 1000 < prize.expiresAt;

  const claim = () =>
    action.run("Preparando tu cuenta…", async () => {
      const restored = await restoreSession();
      const session = restored?.kind === "passkey" ? restored : await createPasskey("Ganador");
      const res = await fetch(`${config.claimRelayerUrl}/claim`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          id: link.prizeId,
          to: session.address,
          signature: signClaim(link, session.address),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "No se pudo reclamar el premio.");
      const balance = await getBalance(prize.token, session.address).catch(() => prize.amount);
      // The secret in the link is spent; drop it from the address bar and history.
      history.replaceState(null, "", `${window.location.pathname}#/claim/done`);
      onSession(session);
      setDone({ account: session.address, hash: data.hash, balance });
    });

  if (done) {
    return (
      <Card>
        <p className="badge ok">Premio recibido</p>
        <h1>{amount}</h1>
        <p className="lead">Ya están en tu cuenta. Los cambias a soles cuando tú quieras.</p>
        <dl className="facts">
          <dt>Tu saldo</dt>
          <dd>{formatAmount(done.balance, decimals)} {symbol}</dd>
          <dt>Tu cuenta</dt>
          <dd><a href={contractUrl(done.account)} target="_blank" rel="noreferrer">{short(done.account)}</a></dd>
          <dt>Transacción</dt>
          <dd><a href={txUrl(done.hash)} target="_blank" rel="noreferrer">{short(done.hash)}</a></dd>
        </dl>
        <button className="primary" onClick={() => (window.location.hash = "#/")}>Cobrar en soles</button>
      </Card>
    );
  }

  return (
    <Card>
      <p className={`badge ${open ? "ok" : "off"}`}>
        {prize.status === "Claimed"
          ? "Ya reclamado"
          : prize.status === "Reclaimed"
            ? "Devuelto al organizador"
            : open
              ? "Disponible"
              : "Vencido"}
      </p>
      <h1>{amount}</h1>
      <p className="lead">
        Tienes un premio. No necesitas wallet ni cuenta en un exchange: tu huella o rostro crea tu cuenta.
      </p>
      {open && (
        <>
          <button className="primary" onClick={claim} disabled={action.busy !== null}>Reclamar mi premio</button>
          <p className="hint">Vence el {new Date(prize.expiresAt * 1000).toLocaleDateString("es-PE")}.</p>
        </>
      )}
      <Feedback action={action} />
    </Card>
  );
}
