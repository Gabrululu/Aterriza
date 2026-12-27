// The organizer: pay prizes, register people, approve bodegas, settle complaints.
import { Keypair } from "@stellar/stellar-sdk";
import { useState } from "react";
import { config } from "../config";
import { useLive } from "../live";
import { getBalance, getOrders, getShops, parseUsdc, soles, usdc } from "../market";
import { UserError, t } from "../i18n";
import { bytes, rootOf } from "../private";
import { Session, enableUsdc, read, send } from "../session";
import { Actions, Card, Copy, Feedback, useAction } from "../ui";

const { market, credential, prize, token } = config.deployment;
const LINKS = "aterriza:links";

interface Link {
  id: number;
  url: string;
}

const savedLinks = (): Link[] => JSON.parse(localStorage.getItem(LINKS) ?? "[]");
const base64Url = (b: Uint8Array) =>
  btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

export default function Organizer({ session }: { session: Session }) {
  const me = session.address;
  const action = useAction();
  const { data, reload } = useLive(async () => {
    const [balance, settings, issuer, members, shops, disputes] = await Promise.all([
      getBalance(me).catch(() => null),
      read<{ admin: string; min_stake: bigint }>(market, "config"),
      read<string>(credential, "issuer"),
      read<Uint8Array[]>(credential, "members"),
      getShops(),
      getOrders((o) => o.status === "Disputed"),
    ]);
    return { balance, settings, issuer, members: members.map(hex), shops, disputes };
  }, [me]);

  if (!data) return <p className="loading">{t("Cargando tu evento…", "Loading your event…")}</p>;
  const admin = data.settings.admin === me;
  const issuer = data.issuer === me;
  const common = { session, action, done: reload };
  const pending = data.shops.filter((s) => !s.active).length;

  return (
    <>
      <Card tone="ink">
        <p className="label">{t("Disponible para premios", "Available for prizes")}</p>
        <p className="amount">{usdc(data.balance ?? 0n)}</p>
        {data.balance === null && session.kind !== "passkey" && (
          <button className="ghost" onClick={() => action.run(t("Activando los dólares digitales…", "Enabling digital dollars…"), () => enableUsdc(session).then(reload), t("Listo", "Done"))}>
            {t("Activar dólares digitales en mi billetera", "Enable digital dollars in my wallet")}
          </button>
        )}
      </Card>

      {(!admin || !issuer) && (
        <Card title={t("Esta cuenta aún no administra el evento", "This account does not manage the event yet")}>
          <p>{t("Puedes crear premios. Para aprobar bodegas e inscribir personas, quien instaló Aterriza debe darte el permiso.", "You can create prizes. To approve shops and register people, whoever installed Aterriza has to give you permission.")}</p>
          <details>
            <summary>{t("Instrucción para quien instaló Aterriza", "Instruction for whoever installed Aterriza")}</summary>
            <p className="hint">{t("En la carpeta zk del proyecto:", "In the zk folder of the project:")}</p>
            <code className="block">pnpm run handoff {me} 20</code>
            <Copy text={`pnpm run handoff ${me} 20`} label={t("Copiar", "Copy")} />
          </details>
        </Card>
      )}

      {admin && data.disputes.length > 0 && (
        <Card title={t("Reclamos por resolver", "Complaints to resolve")} tone="pink">
          {data.disputes.map((o) => (
            <article key={o.id}>
              <p className="line">
                <strong>{soles(o.pen)}</strong>
                <span>{t("por", "for")} {usdc(o.amount)} · {t("el cliente dice que no le llegó", "the customer says it never arrived")}</span>
              </p>
              {[true, false].map((payShop) => (
                <button
                  key={String(payShop)}
                  className="ghost"
                  disabled={action.busy !== null}
                  onClick={() =>
                    action.run(t("Resolviendo el reclamo…", "Resolving the complaint…"), async () => {
                      await send(session, market, "resolve", { id: o.id, pay_shop: payShop });
                      await reload();
                    }, t("Reclamo resuelto", "Complaint resolved"))
                  }
                >
                  {payShop ? t("La bodega sí pagó", "The shop did pay") : t("Devolver los dólares al ganador", "Return the dollars to the winner")}
                </button>
              ))}
            </article>
          ))}
        </Card>
      )}

      <Prizes {...common} />

      {admin && (
        <Card title={t("Bodegas", "Shops")} step={pending ? `${pending} ${t("por aprobar", "to approve")}` : undefined}>
          {data.shops.length === 0 && <p className="hint">{t("Ninguna bodega se ha inscrito todavía.", "No shop has signed up yet.")}</p>}
          {data.shops.map((s) => (
            <article key={s.address}>
              <p className="line">
                <strong>{s.name}</strong>
                <span>{s.area} · {s.active ? t("activa", "active") : t("en espera", "waiting")} · {t("depósito", "deposit")} {usdc(s.stake)}</span>
              </p>
              <p className="hint">{t("Ventas cumplidas", "Completed sales")}: {s.completed} · {t("fallidas", "failed")}: {s.failed}</p>
              {s.stake < data.settings.min_stake && (
                <button
                  className="primary"
                  disabled={action.busy !== null}
                  onClick={() =>
                    action.run(t("Poniendo el depósito de la bodega…", "Adding the shop's deposit…"), async () => {
                      await send(session, market, "add_stake", {
                        funder: me,
                        merchant: s.address,
                        amount: data.settings.min_stake - s.stake,
                      });
                      await reload();
                    }, t("Depósito puesto", "Deposit added"))
                  }
                >
                  {t("Poner su depósito", "Add its deposit")} ({usdc(data.settings.min_stake - s.stake)})
                </button>
              )}
              <button
                className={!s.active && s.stake >= data.settings.min_stake ? "primary" : "ghost"}
                disabled={action.busy !== null}
                onClick={() =>
                  action.run(t("Guardando…", "Saving…"), async () => {
                    await send(session, market, "set_active", { merchant: s.address, active: !s.active });
                    await reload();
                  }, s.active ? t("Bodega pausada", "Shop paused") : t("Bodega aprobada", "Shop approved"))
                }
              >
                {s.active ? t("Pausar", "Pause") : t("Aprobar", "Approve")}
              </button>
              {s.backer === me && s.stake > s.locked && (
                <button
                  className="ghost"
                  disabled={action.busy !== null}
                  onClick={() =>
                    action.run(t("Retirando…", "Withdrawing…"), async () => {
                      await send(session, market, "withdraw_stake", { merchant: s.address, amount: s.stake - s.locked });
                      await reload();
                    }, t("Depósito recuperado", "Deposit recovered"))
                  }
                >
                  {t("Recuperar depósito", "Recover deposit")}
                </button>
              )}
            </article>
          ))}
        </Card>
      )}

      {issuer && <Members key={data.members.join()} current={data.members} {...common} />}
      <Feedback action={action} />
    </>
  );
}

interface Common {
  session: Session;
  action: Actions;
  done(): Promise<void>;
}

function Prizes({ session, action, done }: Common) {
  const [count, setCount] = useState("3");
  const [amount, setAmount] = useState("1");
  const [days, setDays] = useState("7");
  const [links, setLinks] = useState(savedLinks);
  let total: bigint | null = null;
  try {
    total = parseUsdc(amount) * BigInt(count);
  } catch {
    total = null;
  }

  const create = () =>
    action.run(t("Creando los premios…", "Creating the prizes…"), async () => {
      const n = Number(count);
      const d = Number(days);
      if (!Number.isInteger(n) || n < 1 || n > 20) throw new UserError(t("Crea entre 1 y 20 premios a la vez.", "Create between 1 and 20 prizes at a time."));
      if (!(d >= 1 && d <= 90)) throw new UserError(t("El plazo va de 1 a 90 días.", "The deadline goes from 1 to 90 days."));
      // One throwaway key per prize; its secret half only exists inside the link.
      const keys = Array.from({ length: n }, () => Keypair.random());
      const { result } = await send(session, prize, "create_batch", {
        organizer: session.address,
        token,
        amount: parseUsdc(amount),
        claim_keys: keys.map((k) => k.rawPublicKey()),
        expires_at: BigInt(Math.floor(Date.now() / 1000) + d * 86_400),
      });
      const ids = result as number[];
      const base = `${window.location.origin}${window.location.pathname}`;
      const all = [
        ...ids.map((id, i) => ({
          id,
          url: `${base}#/claim/${prize}/${id}/${base64Url(keys[i].rawSecretKey())}`,
        })),
        ...savedLinks(),
      ].slice(0, 100);
      localStorage.setItem(LINKS, JSON.stringify(all));
      setLinks(all);
      await done();
    }, t("Premios creados. Envía un link a cada ganador.", "Prizes created. Send one link to each winner."));

  return (
    <Card title={t("Premios", "Prizes")}>
      <div className="row">
        <label>{t("Ganadores", "Winners")}<input inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value)} /></label>
        <label>{t("US$ cada uno", "US$ each")}<input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
        <label>{t("Días de plazo", "Days to claim")}<input inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} /></label>
      </div>
      <button className="primary" disabled={action.busy !== null} onClick={create}>
        {t("Crear premios", "Create prizes")}{total ? ` ${t("por", "for")} ${usdc(total)}` : ""} <span aria-hidden>↘</span>
      </button>
      {links.length > 0 && (
        <details open>
          <summary>{t("Links para enviar", "Links to send")} ({links.length})</summary>
          <p className="hint">{t("Quien abre un link se queda con el premio. Envía cada uno solo a su ganador.", "Whoever opens a link keeps the prize. Send each one only to its winner.")}</p>
          {links.map((l) => (
            <div key={l.url} className="linkrow">
              <span>{t("Premio", "Prize")} {l.id}</span>
              <Copy text={l.url} label={t("Copiar link", "Copy link")} className="chip" />
              <button
                className="link"
                onClick={() =>
                  action.run(t("Recuperando el premio…", "Recovering the prize…"), async () => {
                    await send(session, prize, "reclaim", { id: l.id });
                    await done();
                  }, t("Dólares recuperados", "Dollars recovered"))
                }
              >
                {t("Recuperar si venció", "Recover if expired")}
              </button>
            </div>
          ))}
        </details>
      )}
    </Card>
  );
}

function Members({ current, session, action, done }: Common & { current: string[] }) {
  const [text, setText] = useState(current.join("\n"));
  const publish = () =>
    action.run(t("Guardando la lista…", "Saving the list…"), async () => {
      const codes = [...new Set(text.toLowerCase().split(/\s+/).filter(Boolean))];
      if (!codes.length || codes.some((c) => !/^[0-9a-f]{64}$/.test(c))) {
        throw new UserError(t("Revisa la lista: pega un código completo por línea.", "Check the list: paste one full code per line."));
      }
      await send(session, credential, "publish", { root: bytes(rootOf(codes)), members: codes.map(bytes) });
      await done();
    }, t("Lista guardada", "List saved"));

  return (
    <details className="card">
      <summary>{t("Personas inscritas", "Registered people")} ({current.length})</summary>
      <p>{t("Pega el código que te envía cada persona, uno por línea. Inscríbela una sola vez, después de verla.", "Paste the code each person sends you, one per line. Register each person once, after seeing them.")}</p>
      <textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} />
      <button className="ghost" disabled={action.busy !== null} onClick={publish}>{t("Guardar lista", "Save list")}</button>
    </details>
  );
}
