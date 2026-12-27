// The winner opens the link: an account is created and the prize lands in it.
import { useEffect, useMemo, useState } from "react";
import { Prize, getPrize, getTokenInfo } from "../chain";
import { config, txUrl } from "../config";
import { soles, toCents, usdc } from "../format";
import { UserError, locale, t } from "../i18n";
import { ClaimLink, parseLink, signClaim } from "../link";
import { useRate } from "../rate";
import { Session, createPasskey, restoreSession, usePasskey } from "../session";
import { Card, Feedback, Steps, useAction } from "../ui";

const journey = () => [t("Reclama", "Claim"), t("Elige bodega", "Pick a shop"), t("Recibe soles", "Get soles")];

export default function Claim({ hash, onSession }: { hash: string; onSession(s: Session): void }) {
  // Read once: the secret is removed from the address bar after claiming.
  const link = useMemo<ClaimLink | null>(() => parseLink(hash), []);
  const [prize, setPrize] = useState<Prize | null>(null);
  const [missing, setMissing] = useState(false);
  const [receipt, setReceipt] = useState<string | null>(null);
  const action = useAction();
  const rate = useRate();

  useEffect(() => {
    if (!link) return setMissing(true);
    (async () => {
      const found = await getPrize(link.contractId, link.prizeId);
      // Prizes are paid in digital dollars (7 decimals), which the formatting assumes.
      if ((await getTokenInfo(found.token)).decimals !== 7) throw new Error("unexpected token");
      setPrize(found);
    })().catch(() => setMissing(true));
  }, [link]);

  if (missing) {
    return (
      <Card title={t("No encontramos este premio", "We could not find this prize")}>
        <p>{t("Revisa que hayas abierto el link completo, tal como te lo enviaron.", "Check that you opened the full link, exactly as you received it.")}</p>
        <a className="cta" href="#/premio"><i>↘</i> {t("Ya lo reclamé", "I already claimed it")}</a>
      </Card>
    );
  }
  if (!link || !prize) return <p className="loading">{t("Buscando tu premio…", "Looking for your prize…")}</p>;

  const amount = usdc(prize.amount);
  const inSoles = rate && <p className="approx">≈ {soles(toCents(prize.amount, rate.cents))} {t("hoy", "today")}</p>;
  const open = prize.status === "Open" && Date.now() / 1000 < prize.expiresAt;

  const claim = (existing: boolean) =>
    action.run(t("Guardando tu premio en tu cuenta…", "Saving the prize to your account…"), async () => {
      const restored = await restoreSession();
      const session = existing
        ? await usePasskey()
        : restored?.kind === "passkey"
          ? restored
          : await createPasskey(t("Ganador", "Winner"));
      const res = await fetch(`${config.claimRelayerUrl}/claim`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: link.prizeId, to: session.address, signature: signClaim(link, session.address) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data.error) throw new Error(data.error);
        throw new UserError(t("No se pudo reclamar el premio.", "The prize could not be claimed."));
      }
      // The secret in the link is spent; drop it from the address bar and history.
      history.replaceState(null, "", `${window.location.pathname}#/claim/done`);
      onSession(session);
      setReceipt(data.hash);
    });

  if (receipt !== null) {
    return (
      <>
        <Steps labels={journey()} at={1} />
        <Card tone="pink">
          <p className="badge">{t(`¡Ya es tuyo!`, `It's yours!`)}</p>
          <p className="amount">{amount}</p>
          {inSoles}
          <p>{t("Está guardado en tu cuenta. Cámbialo por soles cuando quieras.", "It is saved in your account. Swap it for soles whenever you like.")}</p>
          <a className="primary" href="#/premio">{t("Cambiar por soles", "Swap for soles")} <span aria-hidden>↘</span></a>
          <p className="hint">
            <a href={txUrl(receipt)} target="_blank" rel="noreferrer">{t("Ver comprobante", "See receipt")}</a>
          </p>
        </Card>
      </>
    );
  }

  const closed =
    prize.status === "Claimed"
      ? t("Este premio ya fue reclamado. Si fuiste tú, entra a tu cuenta.", "This prize was already claimed. If that was you, sign in to your account.")
      : prize.status === "Reclaimed"
        ? t("El organizador retiró este premio porque venció.", "The organizer took this prize back because it expired.")
        : t("Este premio venció. Habla con el organizador.", "This prize expired. Talk to the organizer.");

  return (
    <>
      <Steps labels={journey()} at={0} />
      <Card>
        <p className="badge">{open ? t("Tienes un premio", "You have a prize") : t("No disponible", "Not available")}</p>
        <p className="amount">{amount}</p>
        {inSoles}
        {open ? (
          <>
            <p>{t("En dólares digitales. Guárdalo con tu huella o tu rostro: no necesitas instalar nada.", "In digital dollars. Keep it with your fingerprint or face: nothing to install.")}</p>
            <button className="primary" onClick={() => claim(false)} disabled={action.busy !== null}>
              {t("Reclamar mi premio", "Claim my prize")} <span aria-hidden>↘</span>
            </button>
            <button className="ghost" onClick={() => claim(true)} disabled={action.busy !== null}>
              {t("Ya tengo cuenta en Aterriza", "I already have an Aterriza account")}
            </button>
            <p className="hint">
              {t("Tienes hasta el", "You have until")}{" "}
              {new Date(prize.expiresAt * 1000).toLocaleDateString(locale(), { day: "numeric", month: "long" })}.
            </p>
          </>
        ) : (
          <>
            <p>{closed}</p>
            <a className="primary" href="#/premio">{t("Entrar a mi cuenta", "Sign in to my account")}</a>
          </>
        )}
      </Card>
      <Feedback action={action} />
    </>
  );
}
