// The organizer: pay prizes, register people, approve bodegas, settle complaints.
import { Keypair } from "@stellar/stellar-sdk";
import { useState } from "react";
import { config } from "../config";
import { useLive } from "../live";
import { ContractRefused } from "../chain";
import { Order, Shop, getBalance, getOrders, getShops, money, parseUsdc, short, usdc } from "../market";
import { COUNTRIES } from "../country";
import { UserError, t, tt } from "../i18n";
import { parseActivation, signActivation } from "../link";
import { bytes, rootOf } from "../private";
import { StrKey } from "@stellar/stellar-sdk";
import { Session, enableUsdc, read, send } from "../session";
import { Actions, Card, Copy, Feedback, Loading, Stale, useAction } from "../ui";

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
  // Read once: it is removed from the address bar after use.
  const [seed] = useState(() => parseActivation(window.location.hash));
  const { data, problem, reload } = useLive(async () => {
    const [balance, settings, issuer, members, shops, disputes, setupOpen, arbiters] = await Promise.all([
      getBalance(me).catch((e) => (e instanceof ContractRefused ? null : Promise.reject(e))),
      read<{ admin: string; min_stake: bigint }>(market, "config"),
      read<string>(credential, "issuer"),
      read<Uint8Array[]>(credential, "members"),
      getShops(),
      getOrders((o) => o.status === "Disputed"),
      // Older deployments do not have it.
      read<boolean>(market, "setup_open").catch(() => false),
      // null: the deployed market predates arbiters.
      read<string[]>(market, "arbiters").catch((e) => (e instanceof TypeError ? null : Promise.reject(e))),
    ]);
    const votes = await Promise.all(
      arbiters?.length
        ? disputes.map((o) => read<Map<string, boolean> | [string, boolean][]>(market, "votes", { id: o.id }).then((v) => new Map(v)))
        : [],
    );
    return { balance, settings, issuer, members: members.map(hex), shops, disputes, votes, setupOpen, arbiters };
  }, [me]);

  if (!data) return <Loading label={t("Cargando tu evento…", "Loading your event…")} problem={problem} retry={reload} />;
  const admin = data.settings.admin === me;
  const issuer = data.issuer === me;
  const common = { session, action, done: reload };
  const pending = data.shops.filter((s) => !s.active).length;
  const arbiter = !!data.arbiters?.includes(me);
  const named = !!data.arbiters?.length;

  return (
    <>
      <Stale problem={problem} />
      <Card tone="ink">
        <p className="label">{t("Disponible para premios", "Available for prizes")}</p>
        <p className="amount">{usdc(data.balance ?? 0n)}</p>
        {data.balance === null && session.kind !== "passkey" && (
          <button className="ghost" onClick={() => action.run(t("Activando los dólares digitales…", "Enabling digital dollars…"), () => enableUsdc(session).then(reload), t("Listo", "Done"))}>
            {t("Activar dólares digitales en mi billetera", "Enable digital dollars in my wallet")}
          </button>
        )}
      </Card>

      {seed && data.setupOpen && <Activate seed={seed} {...common} />}
      {(data.balance ?? 0n) === 0n && (
        <Card title={t("Carga dólares de prueba", "Add test dollars")}>
          {session.kind === "passkey" ? (
            <p>{t("El faucet no envía dólares a cuentas con huella (las que empiezan con C). Envíalos desde una billetera que ya tenga, o usa una billetera para organizar.", "The faucet does not send dollars to fingerprint accounts (starting with C). Send them from a wallet that has some, or organize with a wallet.")}</p>
          ) : (
            <p>{t("Los necesitas para crear premios. Copia tu dirección y pégala en el faucet de Circle, eligiendo Stellar Testnet.", "You need them to create prizes. Copy your address and paste it in Circle's faucet, choosing Stellar Testnet.")}</p>
          )}
          <Copy text={me} label={t("Copiar mi dirección", "Copy my address")} />
          {session.kind !== "passkey" && <a className="ghost" href="https://faucet.circle.com" target="_blank" rel="noreferrer">{t("Abrir el faucet", "Open the faucet")}</a>}
        </Card>
      )}

      {(named ? arbiter || admin : admin) && data.disputes.length > 0 && (
        <Disputes disputes={data.disputes} votes={data.votes} shops={data.shops} named={named} arbiter={arbiter} {...common} />
      )}

      <Prizes balance={data.balance ?? 0n} {...common} />

      {!(admin && issuer) && !(seed && data.setupOpen) && (
        <Roles admin={data.settings.admin} unclaimed={data.setupOpen} />
      )}

      {admin && (
        <Card title={t("Bodegas", "Shops")} step={pending ? `${pending} ${t("por aprobar", "to approve")}` : undefined}>
          {data.shops.length === 0 && <p className="hint">{t("Ninguna bodega se ha inscrito todavía.", "No shop has signed up yet.")}</p>}
          {data.shops.map((s) => (
            <article key={s.address}>
              <p className="line">
                <strong>{s.name}</strong>
                <span>{tt(COUNTRIES[s.country].name)} · {s.area} · {s.active ? t("activa", "active") : t("en espera", "waiting")} · {t("depósito", "deposit")} {usdc(s.stake)}</span>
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
      {data.arbiters && (admin || data.arbiters.length > 0) && <Arbiters current={data.arbiters} admin={admin} {...common} />}
      <Feedback action={action} />
    </>
  );
}

/** Take the organizer role with the one-time link, without any terminal. */
function Activate({ seed, session, action, done }: Common & { seed: Uint8Array }) {
  const activate = () =>
    action.run(t("Activando tu cuenta…", "Activating your account…"), async () => {
      await send(session, market, "activate", {
        admin: session.address,
        signature: signActivation(seed, market, session.address),
      });
      history.replaceState(null, "", `${window.location.pathname}#/organizador`);
      await done();
    }, t("Listo: ya administras el evento", "Done: you now manage the event"));

  return (
    <Card title={t("Activa tu evento", "Activate your event")} tone="pink">
      <p>{t("Con esta cuenta podrás aprobar bodegas, inscribir personas y resolver reclamos. El link sirve una sola vez.", "With this account you will approve shops, register people and settle complaints. The link works only once.")}</p>
      <button className="primary" disabled={action.busy !== null} onClick={activate}>
        {t("Administrar este evento", "Manage this event")} <span aria-hidden>↘</span>
      </button>
    </Card>
  );
}

/** For everyone else: what they can do here, and what only the event admin does. */
function Roles({ admin, unclaimed }: { admin: string; unclaimed: boolean }) {
  return (
    <Card title={t("Tú puedes repartir premios", "You can hand out prizes")}>
      <p>{t("No necesitas permiso: crea los premios y envía cada link a su ganador.", "You need no permission: create the prizes and send each link to its winner.")}</p>
      <p className="hint">
        {t("Aprobar bodegas e inscribir personas lo hace una sola cuenta, la que administra este evento.", "Approving shops and registering people is done by one account only: the event admin.")}{" "}
        {unclaimed
          ? t("Todavía no se ha activado: la activa quien instaló Aterriza, con su link privado.", "It is not activated yet: whoever installed Aterriza activates it with their private link.")
          : `${t("Es la cuenta", "It is account")} ${short(admin)}.`}
      </p>
    </Card>
  );
}

interface Common {
  session: Session;
  action: Actions;
  done(): Promise<void>;
}

/** Complaints: two of three arbiters decide, or the organizer while there are none. */
function Disputes({ disputes, votes, shops, named, arbiter, session, action, done }: Common & {
  disputes: Order[];
  votes: Map<string, boolean>[];
  shops: Shop[];
  named: boolean;
  arbiter: boolean;
}) {
  const choice = (payShop: boolean) =>
    payShop ? t("La bodega sí pagó", "The shop did pay") : t("Devolver los dólares al ganador", "Return the dollars to the winner");
  const decide = (id: number, payShop: boolean) =>
    action.run(t("Guardando la decisión…", "Saving the decision…"), async () => {
      if (named) await send(session, market, "vote", { id, arbiter: session.address, pay_shop: payShop });
      else await send(session, market, "resolve", { id, pay_shop: payShop });
      await done();
    }, named ? t("Voto guardado", "Vote saved") : t("Reclamo resuelto", "Complaint resolved"));

  return (
    <Card title={t("Reclamos por resolver", "Complaints to resolve")} tone="pink">
      {disputes.map((o, i) => {
        const cast = [...(votes[i]?.entries() ?? [])];
        const mine = votes[i]?.get(session.address);
        return (
          <article key={o.id}>
            <p className="line">
              <strong>{money(o.pen, shops.find((s) => s.address === o.merchant)?.country ?? "PE")}</strong>
              <span>{t("por", "for")} {usdc(o.amount)} · {shops.find((s) => s.address === o.merchant)?.name} · {t("el cliente dice que no le llegó", "the customer says it never arrived")}</span>
            </p>
            {cast.map(([who, payShop]) => (
              <p key={who} className="hint">{who === session.address ? t("Tu voto", "Your vote") : short(who)}: {choice(payShop)}</p>
            ))}
            {named && !arbiter ? (
              <p className="hint">{t("Lo deciden los árbitros: hacen falta 2 votos iguales.", "The arbiters decide: it takes 2 matching votes.")}</p>
            ) : (
              [true, false].map((payShop) => (
                <button key={String(payShop)} className="ghost" disabled={action.busy !== null || mine === payShop} onClick={() => decide(o.id, payShop)}>
                  {choice(payShop)}
                </button>
              ))
            )}
          </article>
        );
      })}
    </Card>
  );
}

function Arbiters({ current, admin, session, action, done }: Common & { current: string[]; admin: boolean }) {
  const [list, setList] = useState(["", "", ""]);
  const [sure, setSure] = useState(false);
  const typed = list.map((a) => a.trim().toUpperCase());
  const valid = (a: string) => StrKey.isValidEd25519PublicKey(a) || StrKey.isValidContract(a);
  const bad = typed.findIndex((a) => !valid(a));
  const missing = bad >= 0
    ? t(`Árbitro ${bad + 1}: pega su dirección completa (empieza con G o C).`, `Arbiter ${bad + 1}: paste the full address (starts with G or C).`)
    : new Set(typed).size < 3
      ? t("Las tres cuentas tienen que ser distintas.", "The three accounts must be different.")
      : typed.includes(session.address)
        ? t("Tu propia cuenta no puede ser árbitro.", "Your own account cannot be an arbiter.")
        : !sure
          ? t("Marca la casilla para confirmar.", "Tick the box to confirm.")
          : null;

  const save = () =>
    action.run(t("Nombrando árbitros…", "Naming the arbiters…"), async () => {
      await send(session, market, "set_arbiters", { arbiters: typed });
      await done();
    }, t("Árbitros nombrados", "Arbiters named"));

  return (
    <details className="card">
      <summary>{t("Árbitros de reclamos", "Complaint arbiters")} ({current.length})</summary>
      {current.length > 0 ? (
        <>
          <p>{t("Cada reclamo se decide con 2 votos iguales de estas cuentas. Quien organiza no puede cambiarlas.", "Each complaint is settled by 2 matching votes from these accounts. The organizer cannot change them.")}</p>
          {current.map((a) => <p key={a} className="hint">{short(a)}{a === session.address ? ` · ${t("tú", "you")}` : ""}</p>)}
        </>
      ) : admin ? (
        <>
          <p>{t("Nombra a tres personas de confianza para que decidan los reclamos con 2 votos de 3. Mientras no lo hagas, decides tú.", "Name three people you trust to settle complaints with 2 votes out of 3. Until you do, you decide.")}</p>
          {list.map((value, i) => (
            <label key={i}>
              {t("Árbitro", "Arbiter")} {i + 1}
              <input value={value} autoComplete="off" spellCheck={false} onChange={(e) => setList(list.map((v, j) => (j === i ? e.target.value : v)))} />
            </label>
          ))}
          <label className="check">
            <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} />
            <span>{t("Entiendo que no podré cambiarlos después.", "I understand I cannot change them later.")}</span>
          </label>
          <button className="ghost" disabled={action.busy !== null || missing !== null} onClick={save}>{t("Nombrar árbitros", "Name arbiters")}</button>
          {missing && <p className="why" role="status">{missing}</p>}
        </>
      ) : (
        <p>{t("Todavía no hay árbitros: decide quien organiza.", "There are no arbiters yet: the organizer decides.")}</p>
      )}
      <p className="hint">{t("¿Te van a nombrar? Envía tu dirección a quien organiza.", "Being named? Send your address to the organizer.")}</p>
      <Copy text={session.address} label={t("Copiar mi dirección", "Copy my address")} />
    </details>
  );
}

function Prizes({ balance, session, action, done }: Common & { balance: bigint }) {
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

  const n = Number(count);
  const d = Number(days);
  const missing = !Number.isInteger(n) || n < 1 || n > 20
    ? t("Ganadores: escribe un número del 1 al 20.", "Winners: type a number from 1 to 20.")
    : total === null || total <= 0n
      ? t("US$ cada uno: escribe un monto mayor que cero.", "US$ each: type an amount above zero.")
      : !(d >= 1 && d <= 90)
        ? t("Días de plazo: de 1 a 90.", "Days to claim: 1 to 90.")
        : total > balance
          ? t(`Necesitas ${usdc(total)} y tienes ${usdc(balance)}.`, `You need ${usdc(total)} and have ${usdc(balance)}.`)
          : null;

  const create = () =>
    action.run(t("Creando los premios…", "Creating the prizes…"), async () => {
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
      // Its own path, so the link preview says it is a prize (see vite.config.ts).
      const base = `${window.location.origin}/premio`;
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
      <button className="primary" disabled={action.busy !== null || missing !== null} onClick={create}>
        {t("Crear premios", "Create prizes")}{total ? ` ${t("por", "for")} ${usdc(total)}` : ""} <span aria-hidden>↘</span>
      </button>
      {missing && <p className="why" role="status">{missing}</p>}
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
      if (!codes.length) throw new UserError(t("La lista está vacía: pega al menos un código.", "The list is empty: paste at least one code."));
      const bad = codes.findIndex((c) => !/^[0-9a-f]{64}$/.test(c));
      if (bad >= 0) {
        const size = codes[bad].length;
        throw new UserError(t(`El código ${bad + 1} está mal: tiene ${size} caracteres y deben ser 64 (números y letras de la a a la f). Cópialo otra vez.`, `Code ${bad + 1} is wrong: it has ${size} characters and must have 64 (digits and letters a to f). Copy it again.`));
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
