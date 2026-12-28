// The winner opens the link: an account is created and the prize lands in it.
import { useEffect, useMemo, useState } from "react";
import { ContractRefused, Prize, getBalance, getPrize, getTokenInfo } from "../chain";
import { config, txUrl } from "../config";
import { useCountry } from "../country";
import { money, toCents, usdc } from "../format";
import { UserError, locale, moneyWord, t } from "../i18n";
import { ClaimLink, parseLink, signClaim } from "../link";
import { useRate } from "../rate";
import { Session, createPasskey, enableUsdc, restoreSession, usePasskey, useWallet } from "../session";
import { Problem, describeContractError, friendly } from "../errors";
import { Card, Feedback, Loading, Steps, useAction } from "../ui";
import { wallets } from "../wallets";
import { short } from "../market";

const journey = () => [t("Reclama", "Claim"), t("Elige bodega", "Pick a shop"), t(`Recibe ${moneyWord()}`, `Get ${moneyWord()}`)];

export default function Claim({ hash, onSession }: { hash: string; onSession(s: Session): void }) {
  // Read once: the secret is removed from the address bar after claiming.
  const link = useMemo<ClaimLink | null>(() => parseLink(hash), []);
  const [prize, setPrize] = useState<Prize | null>(null);
  const [missing, setMissing] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [receipt, setReceipt] = useState<string | null>(null);
  const action = useAction();
  // Who is already signed in on this browser, and whether we are asking which account to use.
  const [saved, setSaved] = useState<Session | null>(null);
  const [choosing, setChoosing] = useState(false);
  useEffect(() => {
    restoreSession().then(setSaved, () => undefined);
  }, []);
  const rate = useRate(useCountry());

  useEffect(() => {
    if (!link) return setMissing(true);
    (async () => {
      const found = await getPrize(link.contractId, link.prizeId);
      // Prizes are paid in digital dollars (7 decimals), which the formatting assumes.
      if ((await getTokenInfo(found.token)).decimals !== 7) throw new Error("unexpected token");
      setPrize(found);
    })().catch((e: Error) => {
      // The contract answering "no" means the prize is not there; anything else is us.
      if (e instanceof ContractRefused) setMissing(true);
      else setProblem(friendly(e));
    });
  }, [link, attempt]);

  if (missing) {
    return (
      <Card title={t("No encontramos este premio", "We could not find this prize")}>
        <p>{t("Revisa que hayas abierto el link completo, tal como te lo enviaron.", "Check that you opened the full link, exactly as you received it.")}</p>
        <a className="cta" href="#/premio"><i>↘</i> {t("Ya lo reclamé", "I already claimed it")}</a>
      </Card>
    );
  }
  if (!link || !prize) {
    const retry = () => {
      setProblem(null);
      setAttempt((a) => a + 1);
    };
    return <Loading label={t("Buscando tu premio…", "Looking for your prize…")} problem={problem} retry={retry} />;
  }

  const amount = usdc(prize.amount);
  const inSoles = rate && <p className="approx">≈ {money(toCents(prize.amount, rate.cents))} {t("hoy", "today")}</p>;
  const open = prize.status === "Open" && Date.now() / 1000 < prize.expiresAt;
  const off = action.busy !== null;

  const claim = (account: () => Promise<Session>) =>
    action.run(t("Guardando tu premio en tu cuenta…", "Saving the prize to your account…"), async () => {
      const session = await account();
      // A wallet must accept digital dollars before it can receive them.
      if (session.kind !== "passkey") {
        const enabled = await getBalance(config.deployment.token, session.address).then(
          () => true,
          (e) => (e instanceof ContractRefused ? false : Promise.reject(e)),
        );
        if (!enabled) await enableUsdc(session);
      }
      const res = await fetch(`${config.claimRelayerUrl}/claim`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        signal: AbortSignal.timeout(60_000),
        body: JSON.stringify({ id: link.prizeId, to: session.address, signature: signClaim(link, session.address) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data.error) throw describeContractError(new Error(data.error), link.contractId);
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
          <p>{t(`Está guardado en tu cuenta. Cámbialo por ${moneyWord()} cuando quieras.`, `It is saved in your account. Swap it for ${moneyWord()} whenever you like.`)}</p>
          <a className="primary" href="#/premio">{t(`Cambiar por ${moneyWord()}`, `Swap for ${moneyWord()}`)} <span aria-hidden>↘</span></a>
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
            {saved ? (
              <>
                <button className="primary" onClick={() => claim(async () => saved)} disabled={off}>
                  {t("Reclamar en mi cuenta", "Claim to my account")} {short(saved.address)} <span aria-hidden>↘</span>
                </button>
                <button className="ghost" onClick={() => { setSaved(null); setChoosing(true); }} disabled={off}>
                  {t("Usar otra cuenta", "Use another account")}
                </button>
              </>
            ) : !choosing ? (
              <button className="primary" onClick={() => setChoosing(true)} disabled={off}>
                {t("Reclamar mi premio", "Claim my prize")} <span aria-hidden>↘</span>
              </button>
            ) : (
              <>
                <h2>{t("¿Ya tienes cuenta en Aterriza?", "Do you already have an Aterriza account?")}</h2>
                <button className="primary" onClick={() => claim(usePasskey)} disabled={off}>
                  {t("Sí, entrar y reclamar", "Yes, sign in and claim")} <span aria-hidden>↘</span>
                </button>
                <button className="ghost" onClick={() => claim(() => createPasskey(t("Ganador", "Winner")))} disabled={off}>
                  {t("No, crear mi cuenta", "No, create my account")}
                </button>
                <details>
                  <summary>{t("Recibir en mi billetera cripto", "Receive it in my crypto wallet")}</summary>
                  {wallets.map((w) => (
                    <button key={w.id} className="ghost" onClick={() => claim(() => useWallet(w.id))} disabled={off}>
                      {w.name}
                    </button>
                  ))}
                  <p className="hint">{t("Debe estar en testnet y tener XLM. La primera vez te pedirá aceptar los dólares digitales.", "It must be on testnet and hold XLM. The first time it will ask you to accept digital dollars.")}</p>
                </details>
              </>
            )}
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
