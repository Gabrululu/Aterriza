// The winner: see the balance, sell to a bodega, follow the sale, verify if needed.
import { useState } from "react";
import { config } from "../config";
import { useLive } from "../live";
import {
  Order, Shop, getBalance, getOrders, getShops, parseUsdc, soles, statusText, toCents, usdc,
} from "../market";
import { t } from "../i18n";
import { APPS, App, CASH, PHONE, appName, packPhone } from "../payments";
import { isRegistered, prove, registrationCode, seal } from "../private";
import { Rate, useRate } from "../rate";
import { Session, enableUsdc, read, send } from "../session";
import { Actions, Card, Copy, Feedback, Steps, useAction } from "../ui";

const { market, credential } = config.deployment;

export default function Home({ session, scanned }: { session: Session; scanned?: string }) {
  const me = session.address;
  const action = useAction();
  const rate = useRate();
  const { data, failed, reload } = useLive(async () => {
    const [balance, level, members, shops, orders, limits] = await Promise.all([
      getBalance(me).catch(() => null),
      read<number>(credential, "level", { account: me }),
      read<Uint8Array[]>(credential, "members"),
      getShops(),
      getOrders((o) => o.user === me),
      read<Record<string, bigint>>(market, "config"),
    ]);
    const codes = members.map((m) => Array.from(m, (b) => b.toString(16).padStart(2, "0")).join(""));
    return { balance, level, codes, shops, orders, limits };
  }, [me]);

  if (!data) return <p className="loading">{failed ? t("Sin conexión. Reintentando…", "Offline. Retrying…") : t("Cargando tu cuenta…", "Loading your account…")}</p>;

  const verified = data.level > 0;
  const max = verified ? data.limits.order_max_verified : data.limits.order_max_basic;
  const active = data.orders.filter((o) => o.status !== "Completed" && o.status !== "Refunded");
  const past = data.orders.filter((o) => !active.includes(o));
  const balance = data.balance ?? 0n;

  return (
    <>
      <Card tone="pink">
        <p className="label">{t("Tienes", "You have")}</p>
        <p className="amount">{usdc(balance)}</p>
        {rate && <p className="approx">≈ {soles(toCents(balance, rate.cents))} {t("hoy", "today")}</p>}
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

      {balance > 0n ? (
        <Sell session={session} shops={data.shops} scanned={scanned} max={max} balance={balance} rate={rate} action={action} done={reload} />
      ) : (
        active.length === 0 && (
          <Card title={t("Todavía no tienes dólares", "No dollars yet")}>
            <p>{t("Abre el link de tu premio y tócalo para reclamarlo. Luego vuelve aquí para cambiarlo por soles.", "Open your prize link and claim it. Then come back here to swap it for soles.")}</p>
          </Card>
        )
      )}

      {!verified && <Verify session={session} codes={data.codes} limits={data.limits} action={action} done={reload} />}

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
        <p>{text} {t("Nadie ve quién eres.", "Nobody sees who you are.")}</p>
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

function Sell({ session, shops, scanned, max, balance, rate, action, done }: Common & {
  shops: Shop[];
  scanned?: string;
  max: bigint;
  balance: bigint;
  rate: Rate | null;
}) {
  // Best price first; the scanned bodega is preselected.
  const open = shops.filter((s) => s.active).sort((a, b) => b.rate - a.rate);
  const most = balance < max ? balance : max;
  const [chosen, setChosen] = useState(scanned ?? "");
  const [text, setText] = useState("");
  const [method, setMethod] = useState(PHONE);
  const [app, setApp] = useState<App>("yape");
  const [phone, setPhone] = useState("");
  const shop = open.find((s) => s.address === chosen) ?? open[0];

  if (!shop) {
    return (
      <Card title={t("Cambiar por soles", "Swap for soles")}>
        <p>{t("Todavía no hay bodegas disponibles. Vuelve en un momento.", "No shops are available yet. Come back in a moment.")}</p>
      </Card>
    );
  }

  const way = shop.methods & method ? method : shop.methods & PHONE ? PHONE : CASH;
  let amount: bigint | null = null;
  try {
    amount = parseUsdc(text);
  } catch {
    amount = null;
  }
  const over = amount !== null && amount > most;
  const ready = amount !== null && amount > 0n && !over && (way === CASH || /^9\d{8}$/.test(phone));
  const plain = (v: bigint) => usdc(v).slice(4);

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
          details: seal(shop.box_key, way === PHONE ? packPhone(app, phone) : "cash"),
        });
        setText("");
        await done();
      },
      t("Pedido enviado. Espera a que la bodega lo acepte.", "Order sent. Wait for the shop to accept it."),
    );

  return (
    <Card title={t("Cambiar por soles", "Swap for soles")}>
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
              <strong>{soles(s.rate)}</strong>
              <small>{t("por dólar", "per dollar")}</small>
            </span>
          </label>
        ))}
      </fieldset>
      {rate && (
        <p className="hint">
          {t("Referencia del día", "Today's reference")}: {soles(rate.cents)} (<a href={rate.source.url} target="_blank" rel="noreferrer">{rate.source.name}</a>).
        </p>
      )}

      <fieldset className="segmented">
        <legend>{t("¿Cómo quieres cobrar?", "How do you want to get paid?")}</legend>
        {(shop.methods & PHONE) !== 0 &&
          APPS.map((a) => (
            <label key={a} className={way === PHONE && app === a ? "on" : ""}>
              <input type="radio" name="way" checked={way === PHONE && app === a} onChange={() => { setMethod(PHONE); setApp(a); }} />
              {appName(a)}
            </label>
          ))}
        {(shop.methods & CASH) !== 0 && (
          <label className={way === CASH ? "on" : ""}>
            <input type="radio" name="way" checked={way === CASH} onChange={() => setMethod(CASH)} />
            {t("Efectivo", "Cash")}
          </label>
        )}
      </fieldset>
      {way === PHONE && (
        <label>
          {app === "other"
            ? t("Tu número de celular", "Your mobile number")
            : `${t("Tu número de", "Your")} ${appName(app)}${t("", " number")}`}
          <input inputMode="numeric" maxLength={9} placeholder={t("9 dígitos", "9 digits")} value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, ""))} />
          {app === "other" && <span className="hint">{t("La app de tu banco u otra billetera que reciba pagos a tu celular.", "Your bank app or another wallet that receives payments to your number.")}</span>}
        </label>
      )}

      <div className="total">
        <span>{t("Vas a recibir", "You will get")}</span>
        <strong>{amount !== null ? soles(toCents(amount, shop.rate)) : "S/ 0.00"}</strong>
      </div>
      <button className="primary" disabled={action.busy !== null || !ready} onClick={sell}>
        {t("Pedir mis soles", "Request my soles")} <span aria-hidden>↘</span>
      </button>
      <p className="hint">{t("Tus dólares quedan retenidos hasta que confirmes que recibiste los soles. Tu número solo lo ve la bodega.", "Your dollars stay on hold until you confirm you got the soles. Only the shop sees your number.")}</p>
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
  const name = shops.find((s) => s.address === order.merchant)?.name ?? t("Bodega", "Shop");
  const finished = order.status === "Completed" || order.status === "Refunded";

  return (
    <article>
      <p className="line">
        <strong>{soles(order.pen)}</strong>
        <span>{usdc(order.amount)} · {name}</span>
      </p>
      {!finished && <Steps labels={[t("Pedido", "Ordered"), t("Aceptado", "Accepted"), t("Pagado", "Paid")]} at={STAGE[order.status] + 1} />}
      <p className="hint">{statusText(order.status)}</p>
      {(order.status === "Paid" || order.status === "Accepted" || order.status === "Disputed") && (
        <button className={order.status === "Paid" ? "primary" : "ghost"} disabled={off} onClick={() => call("confirm", t("Entregando los dólares a la bodega…", "Releasing the dollars to the shop…"), t("Venta terminada", "Sale complete"))}>
          {t("Ya recibí mis soles", "I got my soles")}
        </button>
      )}
      {order.status === "Paid" && (
        <button className="ghost" disabled={off} onClick={() => call("dispute", t("Avisando al organizador…", "Telling the organizer…"), t("El organizador revisará tu caso", "The organizer will review your case"))}>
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
