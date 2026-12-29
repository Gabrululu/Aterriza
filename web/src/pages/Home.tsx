// The winner: see the balance, sell to a bodega, follow the sale, verify if needed.
import { useEffect, useState } from "react";
import { config } from "../config";
import { ContractRefused } from "../chain";
import { useLive } from "../live";
import {
  Order, Shop, getBalance, getOrders, getShops, money, parseUsdc, statusText, toCents, until, usdc,
} from "../market";
import { COUNTRIES, CountryCode, setCountry, useCountry } from "../country";
import { moneyWord, t, tt } from "../i18n";
import { CASH, DIGITAL, methodHint, methodName, packAccount, validAccount } from "../payments";
import { isRegistered, prove, registrationCode, seal } from "../private";
import { Rate, useRate } from "../rate";
import { Session, enableUsdc, read, send } from "../session";
import { Actions, Card, Copy, Feedback, Loading, Stale, Steps, useAction } from "../ui";
import { P2pSend, P2pTransfers } from "./P2p";

const { market, credential } = config.deployment;

export default function Home({ session, scanned }: { session: Session; scanned?: string }) {
  const me = session.address;
  const action = useAction();
  const country = useCountry();
  const rate = useRate(country);
  const [route, setRoute] = useState<"shop" | "p2p">("shop");
  const { data, problem, reload } = useLive(async () => {
    const [balance, level, members, shops, orders, limits] = await Promise.all([
      getBalance(me).catch((e) => (e instanceof ContractRefused ? null : Promise.reject(e))),
      read<number>(credential, "level", { account: me }),
      read<Uint8Array[]>(credential, "members"),
      getShops(),
      getOrders((o) => o.user === me),
      read<Record<string, bigint>>(market, "config"),
    ]);
    const codes = members.map((m) => Array.from(m, (b) => b.toString(16).padStart(2, "0")).join(""));
    return { balance, level, codes, shops, orders, limits };
  }, [me]);

  // A scanned QR is at a shop's counter: show that shop's country.
  const scannedCountry = data?.shops.find((s) => s.address === scanned)?.country;
  useEffect(() => {
    if (scannedCountry) setCountry(scannedCountry);
  }, [scannedCountry]);

  if (!data) return <Loading label={t("Cargando tu cuenta…", "Loading your account…")} problem={problem} retry={reload} />;

  const verified = data.level > 0;
  const max = verified ? data.limits.order_max_verified : data.limits.order_max_basic;
  const active = data.orders.filter((o) => o.status !== "Completed" && o.status !== "Refunded");
  const past = data.orders.filter((o) => !active.includes(o));
  const balance = data.balance ?? 0n;

  return (
    <>
      <Stale problem={problem} />
      <Card tone="pink">
        <p className="label">{t("Tienes", "You have")}</p>
        <p className="amount">{usdc(balance)}</p>
        {rate && <p className="approx">≈ {money(toCents(balance, rate.cents))} {t("hoy", "today")}</p>}
        {data.balance === null && session.kind !== "passkey" && (
          <button className="ghost" onClick={() => action.run(t("Activando los dólares digitales…", "Enabling digital dollars…"), () => enableUsdc(session).then(reload), t("Listo", "Done"))}>
            {t("Activar dólares digitales en mi billetera", "Enable digital dollars in my wallet")}
          </button>
        )}
      </Card>

      {active.length > 0 && (
        <Card title={t("En camino", "On the way")}>
          {active.map((o) => (
            <MyOrder key={o.id} order={o} session={session} shops={data.shops} action={action} done={reload} />
          ))}
        </Card>
      )}

      {/* The P2P.me route is offered in the pilot country only. */}
      {balance > 0n && country === "PE" && (
        <fieldset className="segmented">
          <legend>{t("¿Dónde quieres cambiarlos?", "Where do you want to swap them?")}</legend>
          {([["shop", t("En una bodega", "At a shop")], ["p2p", t("En P2P.me", "On P2P.me")]] as const).map(([id, label]) => (
            <label key={id} className={route === id ? "on" : ""}>
              <input type="radio" name="route" checked={route === id} onChange={() => { setRoute(id); action.clear(); }} />
              {label}
            </label>
          ))}
        </fieldset>
      )}

      {balance > 0n && country === "PE" && route === "p2p" ? (
        <P2pSend session={session} balance={balance} action={action} done={reload} />
      ) : balance > 0n ? (
        <Sell key={country} country={country} session={session} shops={data.shops} scanned={scanned} max={max} balance={balance} rate={rate} action={action} done={reload} />
      ) : (
        active.length === 0 && (
          <Card title={t("Todavía no tienes dólares", "No dollars yet")}>
            <p>{t(`Abre el link de tu premio y tócalo para reclamarlo. Luego vuelve aquí para cambiarlo por ${moneyWord()}.`, `Open your prize link and claim it. Then come back here to swap it for ${moneyWord()}.`)}</p>
          </Card>
        )
      )}

      <P2pTransfers key={data.balance?.toString()} owner={me} />

      {verified ? (
        <p className="verified">
          <span aria-hidden="true">✓</span> {t("Inscripción confirmada: puedes vender hasta", "Registration confirmed: you can sell up to")} {usdc(data.limits.order_max_verified)} {t("por vez.", "at a time.")}
        </p>
      ) : (
        <Verify session={session} codes={data.codes} limits={data.limits} action={action} done={reload} />
      )}

      {past.length > 0 && (
        <details className="card">
          <summary>{t("Ventas anteriores", "Past sales")} ({past.length})</summary>
          {past.map((o) => (
            <MyOrder key={o.id} order={o} session={session} shops={data.shops} action={action} done={reload} />
          ))}
        </details>
      )}
      <Feedback action={action} />
    </>
  );
}

interface Common {
  session: Session;
  action: Actions;
  done(): Promise<void>;
}

function Verify({ session, codes, limits, action, done }: Common & { codes: string[]; limits: Record<string, bigint> }) {
  const code = registrationCode();
  const listed = isRegistered(codes);
  const verify = () =>
    action.run(
      t("Confirmando en tu equipo que estás en la lista…", "Proving on your device that you are on the list…"),
      async () => {
        const proof = await prove(credential, session.address, codes);
        await send(session, credential, "verify", { account: session.address, ...proof });
        await done();
      },
      t("Ya puedes vender montos más grandes", "You can now sell larger amounts"),
    );
  const [basic, high] = [usdc(limits.order_max_basic), usdc(limits.order_max_verified)];
  const text = t(
    `Hoy puedes vender hasta ${basic} por vez. Si confirmas que estás inscrito, hasta ${high}.`,
    `Today you can sell up to ${basic} at a time. Once you confirm you are registered, up to ${high}.`,
  );

  if (listed) {
    return (
      <Card title={t("Puedes vender más", "You can sell more")} tone="blue">
        <p>{text}</p>
        <p className="hint">
          {t(`Se comprueba que eres una de las ${codes.length} personas inscritas, sin revelar cuál.`, `It checks that you are one of the ${codes.length} registered people, without revealing which.`)}
          {codes.length < 5 && ` ${t("Con tan pocas inscritas, es más fácil adivinarlo.", "With so few registered, it is easier to guess.")}`}
        </p>
        <button className="primary" disabled={action.busy !== null} onClick={verify}>
          {t("Confirmar mi inscripción", "Confirm my registration")} <span aria-hidden>↘</span>
        </button>
      </Card>
    );
  }
  return (
    <details className="card">
      <summary>{t("¿Quieres vender montos más grandes?", "Want to sell larger amounts?")}</summary>
      <p>{text}</p>
      <p>{t("Envía este código al organizador para que te inscriba. No tiene datos tuyos.", "Send this code to the organizer to be registered. It contains no personal data.")}</p>
      <code className="block">{code}</code>
      <Copy text={code} label={t("Copiar mi código", "Copy my code")} />
    </details>
  );
}

function Sell({ country, session, shops, scanned, max, balance, rate, action, done }: Common & {
  country: CountryCode;
  shops: Shop[];
  scanned?: string;
  max: bigint;
  balance: bigint;
  rate: Rate | null;
}) {
  // Best price first; the scanned bodega is preselected.
  const open = shops.filter((s) => s.active && s.country === country).sort((a, b) => b.rate - a.rate);
  const most = balance < max ? balance : max;
  const [chosen, setChosen] = useState(scanned ?? "");
  const [text, setText] = useState("");
  const [method, setMethod] = useState(DIGITAL);
  const apps = COUNTRIES[country].methods;
  const [app, setApp] = useState(apps[0].id);
  const [account, setAccount] = useState("");
  const [own, setOwn] = useState(false);
  const shop = open.find((s) => s.address === chosen) ?? open[0];

  if (!shop) {
    return (
      <Card title={t(`Cambiar por ${moneyWord()}`, `Swap for ${moneyWord()}`)}>
        <p>
          {t("Todavía no hay bodegas en", "There are no shops yet in")} {tt(COUNTRIES[country].name)}.{" "}
          {t("Elige otro país arriba o invita a una a inscribirse.", "Pick another country above or invite one to sign up.")}
        </p>
      </Card>
    );
  }

  const way = shop.methods & method ? method : shop.methods & DIGITAL ? DIGITAL : CASH;
  const phoneInput = apps.find((m) => m.id === app)!.input === "phone";
  let amount: bigint | null = null;
  try {
    amount = parseUsdc(text);
  } catch {
    amount = null;
  }
  const over = amount !== null && amount > most;
  const ready = amount !== null && amount > 0n && !over && (way === CASH || (validAccount(country, app, account) && own));
  const plain = (v: bigint) => usdc(v).slice(4);
  const chosenApp = apps.find((m) => m.id === app)!;
  // Why the button is off, in the order the form is filled in.
  const missing = !text.trim()
    ? t("Escribe cuántos dólares quieres cambiar.", "Type how many dollars you want to swap.")
    : amount === null
      ? t("Ese monto no se entiende. Usa números, por ejemplo 2.50.", "That amount is not clear. Use numbers, for example 2.50.")
      : amount === 0n
        ? t("El monto tiene que ser mayor que cero.", "The amount has to be above zero.")
        : over
          ? t(`Pasa el máximo de ${usdc(most)} por esta vez.`, `Above the ${usdc(most)} maximum for this sale.`)
          : way === DIGITAL && !validAccount(country, app, account)
            ? phoneInput
              ? t(`Escribe tu celular de ${chosenApp.digits} dígitos (llevas ${account.length}).`, `Type your ${chosenApp.digits}-digit mobile number (${account.length} so far).`)
              : t("Escribe los datos donde quieres recibir.", "Type where you want to receive it.")
            : way === DIGITAL && !own
              ? t("Marca la casilla: la cuenta tiene que ser tuya.", "Tick the box: the account has to be yours.")
              : null;

  const sell = () =>
    action.run(
      t("Enviando tu pedido a la bodega…", "Sending your order to the shop…"),
      async () => {
        await send(session, market, "sell", {
          user: session.address,
          merchant: shop.address,
          amount: amount!,
          min_pen: toCents(amount!, shop.rate),
          method: way,
          // Only the chosen shop can read this.
          details: seal(shop.box_key, way === DIGITAL ? packAccount(app, account) : "cash"),
        });
        setText("");
        await done();
      },
      t("Pedido enviado. Espera a que la bodega lo acepte.", "Order sent. Wait for the shop to accept it."),
    );

  return (
    <Card title={t(`Cambiar por ${moneyWord()}`, `Swap for ${moneyWord()}`)}>
      <label>
        {t("¿Cuántos dólares?", "How many dollars?")}
        <span className="money">
          <b>US$</b>
          <input inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} placeholder="0.00" />
          <button type="button" className="chip" onClick={() => setText(plain(most))}>{t("Máximo", "Max")}</button>
        </span>
      </label>
      <p className={over ? "warn" : "hint"}>{t("Puedes vender hasta", "You can sell up to")} {usdc(most)} {t("esta vez.", "this time.")}</p>

      <fieldset>
        <legend>{t("¿En qué bodega?", "Which shop?")}</legend>
        {open.map((s) => (
          <label key={s.address} className={`option ${s.address === shop.address ? "on" : ""}`}>
            <input type="radio" name="shop" checked={s.address === shop.address} onChange={() => setChosen(s.address)} />
            <span>
              <strong>{s.name}</strong>
              <small>{s.area} · {s.completed} {s.completed === 1 ? t("venta cumplida", "completed sale") : t("ventas cumplidas", "completed sales")}</small>
            </span>
            <span className="price">
              <strong>{money(s.rate, country)}</strong>
              <small>{t("por dólar", "per dollar")}</small>
            </span>
          </label>
        ))}
      </fieldset>
      {rate && (
        <p className="hint">
          {t("Referencia del día", "Today's reference")}: {money(rate.cents)} (<a href={rate.source.url} target="_blank" rel="noreferrer">{rate.source.name}</a>).
        </p>
      )}

      <fieldset className="segmented">
        <legend>{t("¿Cómo quieres cobrar?", "How do you want to get paid?")}</legend>
        {(shop.methods & DIGITAL) !== 0 &&
          apps.map((m) => {
            const on = way === DIGITAL && app === m.id;
            return (
              <label key={m.id} className={on ? "on" : ""}>
                <input type="radio" name="way" checked={on} onChange={() => { setMethod(DIGITAL); setApp(m.id); setAccount(""); }} />
                {methodName(country, m.id)}
              </label>
            );
          })}
        {(shop.methods & CASH) !== 0 && (
          <label className={way === CASH ? "on" : ""}>
            <input type="radio" name="way" checked={way === CASH} onChange={() => setMethod(CASH)} />
            {t("Efectivo", "Cash")}
          </label>
        )}
      </fieldset>
      {way === DIGITAL && (
        <label>
          {phoneInput ? t("Tu número de celular", "Your mobile number") : t("Tus datos para recibir", "Where to receive it")} · {methodName(country, app)}
          <input
            inputMode={phoneInput ? "numeric" : "text"}
            maxLength={phoneInput ? apps.find((m) => m.id === app)!.digits : 60}
            placeholder={methodHint(country, app)}
            value={account}
            onChange={(e) => setAccount(phoneInput ? e.target.value.replace(/\D/g, "") : e.target.value)}
          />
        </label>
      )}

      {way === DIGITAL && (
        <label className="check">
          <input type="checkbox" checked={own} onChange={(e) => setOwn(e.target.checked)} />
          <span>{t("La cuenta donde voy a recibir está a mi nombre.", "The account I will be paid into is in my name.")}</span>
        </label>
      )}

      <div className="total">
        <span>{t("Vas a recibir", "You will get")}</span>
        <strong>{money(amount !== null ? toCents(amount, shop.rate) : 0n, country)}</strong>
      </div>
      <button className="primary" disabled={action.busy !== null || !ready} onClick={sell}>
        {t(`Pedir mis ${moneyWord()}`, `Request my ${moneyWord()}`)} <span aria-hidden>↘</span>
      </button>
      {!ready && missing && <p className="why" role="status">{missing}</p>}
      <p className="hint">{t(`Tus dólares quedan retenidos hasta que confirmes que recibiste los ${moneyWord()}. Tus datos de cobro solo los ve la bodega.`, `Your dollars stay on hold until you confirm you got the ${moneyWord()}. Only the shop sees your payment details.`)}</p>
    </Card>
  );
}

const STAGE: Record<Order["status"], number> = { Open: 0, Accepted: 1, Paid: 2, Disputed: 2, Completed: 4, Refunded: 4 };

function MyOrder({ order, session, shops, action, done }: Common & { order: Order; shops: Shop[] }) {
  const call = (method: string, label: string, ok: string) =>
    action.run(label, async () => {
      await send(session, market, method, { id: order.id });
      await done();
    }, ok);
  const off = action.busy !== null;
  const late = Date.now() / 1000 > order.deadline;
  const seller = shops.find((s) => s.address === order.merchant);
  const name = seller?.name ?? t("Bodega", "Shop");
  const cc = seller?.country ?? "PE";
  const finished = order.status === "Completed" || order.status === "Refunded";

  return (
    <article>
      <p className="line">
        <strong>{money(order.pen, cc)}</strong>
        <span>{usdc(order.amount)} · {name}</span>
      </p>
      {!finished && <Steps labels={[t("Pedido", "Ordered"), t("Aceptado", "Accepted"), t("Pagado", "Paid")]} at={STAGE[order.status] + 1} />}
      <p className="hint">
        {statusText(order.status)}
        {!late && order.status === "Open" && ` · ${t("la bodega tiene hasta", "the shop has until")} ${until(order.deadline)}`}
        {!late && order.status === "Accepted" && ` · ${t("debe pagarte antes de", "it must pay you before")} ${until(order.deadline)}`}
      </p>
      {(order.status === "Paid" || order.status === "Accepted" || order.status === "Disputed") && (
        <button className={order.status === "Paid" ? "primary" : "ghost"} disabled={off} onClick={() => call("confirm", t("Entregando los dólares a la bodega…", "Releasing the dollars to the shop…"), t("Venta terminada", "Sale complete"))}>
          {t(`Ya recibí mis ${moneyWord(cc)}`, `I got my ${moneyWord(cc)}`)}
        </button>
      )}
      {order.status === "Paid" && (
        <button className="ghost" disabled={off} onClick={() => call("dispute", t("Enviando tu reclamo…", "Sending your complaint…"), t("Tu caso quedó en revisión", "Your case is under review"))}>
          {t("No me llegó", "Nothing arrived")}
        </button>
      )}
      {order.status === "Open" && (
        <button className="ghost" disabled={off} onClick={() => call("cancel", t("Cancelando…", "Cancelling…"), t("Pedido cancelado", "Order cancelled"))}>{t("Cancelar pedido", "Cancel order")}</button>
      )}
      {order.status === "Accepted" && late && (
        <button className="ghost" disabled={off} onClick={() => call("expire", t("Devolviendo tus dólares…", "Returning your dollars…"), t("Tus dólares volvieron", "Your dollars are back"))}>
          {t("La bodega no pagó a tiempo: recuperar mis dólares", "The shop did not pay in time: take my dollars back")}
        </button>
      )}
    </article>
  );
}
