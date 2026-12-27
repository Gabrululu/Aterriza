// The bodega: sign up, take orders, pay in soles, show the QR at the counter.
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { config } from "../config";
import { useLive } from "../live";
import {
  Order, Shop as Merchant, getBalance, getOrders, getShop, parseUsdc, soles, statusText, usdc,
} from "../market";
import { UserError, t } from "../i18n";
import { CASH, PHONE, appName, unpackPhone } from "../payments";
import { bytes, shopKeys, unseal } from "../private";
import { Rate, useRate } from "../rate";
import { Session, enableUsdc, send } from "../session";
import { Actions, Card, Copy, Feedback, Steps, useAction } from "../ui";

const { market } = config.deployment;
const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

const signup = () => [t("Inscríbete", "Sign up"), t("Te aprueban", "Get approved"), t("Recibe pedidos", "Take orders")];

export default function Shop({ session }: { session: Session }) {
  const me = session.address;
  const action = useAction();
  const rate = useRate();
  const { data, reload } = useLive(async () => {
    const [shop, balance, orders] = await Promise.all([
      // "Not found" just means this account has not applied yet.
      getShop(me).catch((e: { code?: number }) => (e.code === 6 ? null : Promise.reject(e))),
      getBalance(me).catch(() => null),
      getOrders((o) => o.merchant === me),
    ]);
    return { shop, balance, orders };
  }, [me]);

  if (!data) return <p className="loading">{t("Cargando tu bodega…", "Loading your shop…")}</p>;
  const { shop, balance, orders } = data;
  const common = { session, action, done: reload };

  const trustline = balance === null && session.kind !== "passkey" && (
    <button className="ghost" onClick={() => action.run(t("Activando los dólares digitales…", "Enabling digital dollars…"), () => enableUsdc(session).then(reload), t("Listo", "Done"))}>
      {t("Activar dólares digitales en mi billetera", "Enable digital dollars in my wallet")}
    </button>
  );

  if (!shop) {
    return (
      <>
        <Steps labels={signup()} at={0} />
        {trustline && <Card>{trustline}</Card>}
        <Join {...common} rate={rate} />
        <Feedback action={action} />
      </>
    );
  }

  const myKey = shopKeys(me).publicKey.toString("hex");
  const active = orders.filter((o) => o.status !== "Completed" && o.status !== "Refunded");
  const past = orders.filter((o) => !active.includes(o));

  return (
    <>
      {!shop.active && <Steps labels={signup()} at={1} />}
      <Card title={shop.name} tone="blue">
        <p className="badge">{shop.active ? t("Recibiendo pedidos", "Taking orders") : t("Falta que el organizador te apruebe", "Waiting for the organizer to approve you")}</p>
        <p className="label">{t("Dólares en tu cuenta", "Dollars in your account")}</p>
        <p className="amount">{usdc(balance ?? 0n)}</p>
        <p className="hint">{t("Pagas", "You pay")} {soles(shop.rate)} {t("por cada dólar", "per dollar")} · {shop.completed} {t("ventas cumplidas", "completed sales")}</p>
        {trustline}
      </Card>

      {hex(shop.box_key) !== myKey && (
        <Card>
          <p className="warn">{t("Este equipo no puede leer los números de celular de tus pedidos.", "This device cannot read the phone numbers in your orders.")}</p>
          <button
            className="ghost"
            onClick={() =>
              action.run(t("Preparando este equipo…", "Setting up this device…"), async () => {
                await send(session, market, "set_box_key", { merchant: me, box_key: bytes(myKey) });
                await reload();
              }, t("Este equipo ya puede leer los pedidos nuevos", "This device can now read new orders"))
            }
          >
            {t("Usar este equipo desde ahora", "Use this device from now on")}
          </button>
        </Card>
      )}

      <Card title={active.length ? t("Pedidos por atender", "Orders to handle") : t("Pedidos", "Orders")}>
        {active.length === 0 && <p className="hint">{t("No tienes pedidos pendientes. Aparecen aquí solos.", "No pending orders. They show up here on their own.")}</p>}
        {active.map((o) => <Incoming key={o.id} order={o} {...common} />)}
      </Card>

      <Counter address={me} />
      {past.length > 0 && (
        <details className="card">
          <summary>{t("Pedidos terminados", "Finished orders")} ({past.length})</summary>
          {past.map((o) => <Incoming key={o.id} order={o} {...common} />)}
        </details>
      )}
      <Settings shop={shop} {...common} rate={rate} />
      <Feedback action={action} />
    </>
  );
}

interface Common {
  session: Session;
  action: Actions;
  done(): Promise<void>;
}

/** "3.45" soles per dollar to céntimos. */
function parseRate(text: string): number {
  const rate = Math.round(Number(text.replace(",", ".")) * 100);
  if (!Number.isFinite(rate) || rate <= 0 || rate > 1_000_000) throw new UserError(t("Escribe tu precio, por ejemplo 3.45", "Type your price, for example 3.45"));
  return rate;
}

/** Tells the shop how its price compares with the day's reference. */
function Compare({ text, rate }: { text: string; rate: Rate | null }) {
  if (!rate) return null;
  const mine = Number(text.replace(",", ".")) * 100;
  const gap = mine > 0 ? ((mine - rate.cents) / rate.cents) * 100 : 0;
  return (
    <p className={Math.abs(gap) > 5 ? "warn" : "hint"}>
      {t("Referencia del día", "Today's reference")}: {soles(rate.cents)} (<a href={rate.source.url} target="_blank" rel="noreferrer">{rate.source.name}</a>).
      {mine > 0 && Math.abs(gap) >= 0.3 && ` ${t("Tu precio está", "Your price is")} ${Math.abs(gap).toFixed(1)}% ${gap < 0 ? t("por debajo", "below") : t("por encima", "above")}.`}
    </p>
  );
}

function Join({ session, action, done, rate }: Common & { rate: Rate | null }) {
  const [name, setName] = useState("");
  const [area, setArea] = useState("");
  const [typed, setTyped] = useState<string | null>(null);
  const [mobile, setMobile] = useState(true);
  const [cash, setCash] = useState(true);
  // Until the shop types its own, suggest the day's reference.
  const price = typed ?? (rate ? (rate.cents / 100).toFixed(2) : "");

  const join = () =>
    action.run(t("Inscribiendo tu bodega…", "Signing up your shop…"), async () => {
      const methods = (mobile ? PHONE : 0) | (cash ? CASH : 0);
      if (!name.trim() || !area.trim() || !methods) throw new UserError(t("Completa el nombre, la zona y cómo pagas.", "Fill in the name, the area and how you pay."));
      await send(session, market, "join", {
        merchant: session.address,
        name: name.trim(),
        area: area.trim(),
        rate: parseRate(price),
        methods,
        box_key: shopKeys(session.address).publicKey,
        stake: 0n,
      });
      await done();
    }, t("Bodega inscrita", "Shop signed up"));

  return (
    <Card title={t("Inscribe tu bodega", "Sign up your shop")}>
      <p>{t("No necesitas tener dólares para empezar.", "You do not need any dollars to start.")}</p>
      <label>{t("Nombre de la bodega", "Shop name")}<input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="Bodega Rosario" /></label>
      <label>{t("Barrio o distrito", "Neighborhood or district")}<input value={area} maxLength={40} onChange={(e) => setArea(e.target.value)} placeholder="San Martín de Porres" /></label>
      <label>
        {t("¿Cuántos soles pagas por 1 dólar?", "How many soles do you pay for 1 dollar?")}
        <span className="money"><b>S/</b><input inputMode="decimal" value={price} onChange={(e) => setTyped(e.target.value)} /></span>
      </label>
      <Compare text={price} rate={rate} />
      <fieldset className="segmented">
        <legend>{t("¿Cómo pagas?", "How do you pay?")}</legend>
        <label className={mobile ? "on" : ""}><input type="checkbox" checked={mobile} onChange={(e) => setMobile(e.target.checked)} />{t("Al celular", "To a phone")}</label>
        <label className={cash ? "on" : ""}><input type="checkbox" checked={cash} onChange={(e) => setCash(e.target.checked)} />{t("Efectivo", "Cash")}</label>
      </fieldset>
      <p className="hint">{t("Al celular: con tu Yape o Plin puedes pagar a clientes de Yape, Plin y apps de banco.", "To a phone: from your Yape or Plin you can pay Yape, Plin and bank app users.")}</p>
      <button className="primary" disabled={action.busy !== null} onClick={join}>{t("Inscribir mi bodega", "Sign up my shop")} <span aria-hidden>↘</span></button>
    </Card>
  );
}

function Incoming({ order, session, action, done }: Common & { order: Order }) {
  const call = (method: string, label: string, ok: string) =>
    action.run(label, async () => {
      await send(session, market, method, { id: order.id });
      await done();
    }, ok);
  const off = action.busy !== null;
  const details = unseal(session.address, order.details);
  const pay = details && order.method === PHONE ? unpackPhone(details) : null;

  return (
    <article>
      <p className="line">
        <strong>{t("Pagas", "You pay")} {soles(order.pen)}</strong>
        <span>{t("recibes", "you get")} {usdc(order.amount)} · {order.method === CASH ? t("Efectivo", "Cash") : pay ? appName(pay.app) : t("Al celular", "To a phone")}</span>
      </p>
      <p className="hint">{order.status === "Accepted" ? t("Te toca pagar", "Your turn to pay") : order.status === "Paid" ? t("Esperando que el cliente confirme", "Waiting for the customer to confirm") : order.status === "Open" ? t("Pedido nuevo", "New order") : statusText(order.status)}</p>
      {order.status === "Open" && (
        <>
          <button className="primary" disabled={off} onClick={() => call("accept", t("Aceptando el pedido…", "Accepting the order…"), t("Pedido aceptado. Ahora paga.", "Order accepted. Now pay."))}>{t("Aceptar pedido", "Accept order")}</button>
          <button className="ghost" disabled={off} onClick={() => call("reject", t("Rechazando…", "Declining…"), t("Pedido rechazado", "Order declined"))}>{t(`No puedo`, `I can't`)}</button>
        </>
      )}
      {order.status === "Accepted" && (
        <>
          <div className="pay">
            <small>{order.method === CASH ? t("Entrega en efectivo en tu bodega", "Hand over cash at your shop") : pay ? `${t("Paga a este número", "Pay this number")} · ${appName(pay.app)}` : t("Paga a este número", "Pay this number")}</small>
            <strong>{order.method === CASH ? soles(order.pen) : pay?.phone ?? t("No se puede leer en este equipo", "Cannot be read on this device")}</strong>
          </div>
          <button className="primary" disabled={off} onClick={() => call("mark_paid", t("Avisando al cliente…", "Telling the customer…"), t("Cliente avisado", "Customer notified"))}>{t("Ya pagué", "I paid")}</button>
          <button className="ghost" disabled={off} onClick={() => call("give_up", t("Devolviendo los dólares…", "Returning the dollars…"), t("Pedido devuelto", "Order returned"))}>{t(`No puedo pagar`, `I can't pay`)}</button>
        </>
      )}
    </article>
  );
}

function Settings({ shop, session, action, done, rate }: Common & { shop: Merchant; rate: Rate | null }) {
  const [price, setPrice] = useState((shop.rate / 100).toFixed(2));
  const [amount, setAmount] = useState("");
  const me = session.address;
  const mine = shop.stake === 0n || shop.backer === me;
  const run = (label: string, method: string, args: () => Record<string, unknown>, ok: string) =>
    action.run(label, async () => {
      await send(session, market, method, args());
      await done();
    }, ok);

  return (
    <details className="card">
      <summary>{t("Mi precio y depósito de respaldo", "My price and security deposit")}</summary>
      <label>
        {t("Soles por 1 dólar", "Soles per 1 dollar")}
        <span className="money"><b>S/</b><input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} /></span>
      </label>
      <Compare text={price} rate={rate} />
      <button className="ghost" onClick={() => run(t("Guardando tu precio…", "Saving your price…"), "set_rate", () => ({ merchant: me, rate: parseRate(price) }), t("Precio actualizado", "Price updated"))}>
        {t("Guardar precio", "Save price")}
      </button>
      <p className="hint">
        {t("El depósito de respaldo protege a tus clientes si un pago falla. Hay", "The security deposit protects your customers if a payment fails. It holds")} {usdc(shop.stake)}
        {shop.backer !== me && shop.stake > 0n ? t(" (lo puso el organizador)", " (added by the organizer)") : ""}, {t("con", "with")} {usdc(shop.locked)} {t("en uso", "in use")}.
      </p>
      {mine && (
        <>
          <label>
            {t("Monto", "Amount")}
            <span className="money"><b>US$</b><input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></span>
          </label>
          <button className="ghost" onClick={() => run(t("Depositando…", "Depositing…"), "add_stake", () => ({ funder: me, merchant: me, amount: parseUsdc(amount) }), t("Depósito agregado", "Deposit added"))}>
            {t("Agregar depósito", "Add deposit")}
          </button>
          <button className="ghost" onClick={() => run(t("Retirando…", "Withdrawing…"), "withdraw_stake", () => ({ merchant: me, amount: parseUsdc(amount) }), t("Depósito retirado", "Deposit withdrawn"))}>
            {t("Retirar depósito", "Withdraw deposit")}
          </button>
        </>
      )}
    </details>
  );
}

/** The QR a customer scans at the counter: the web app with this shop chosen. */
function Counter({ address }: { address: string }) {
  const url = `${window.location.origin}${window.location.pathname}#/vender/${address}`;
  const [image, setImage] = useState("");
  useEffect(() => {
    QRCode.toDataURL(url, { width: 480, margin: 1 }).then(setImage);
  }, [url]);

  return (
    <details className="card">
      <summary>{t("Mi QR para el mostrador", "My counter QR")}</summary>
      <div className="poster">
        <h3>{t("Cambia tus dólares aquí", "Swap your dollars here")}</h3>
        {image && <img className="qr" src={image} alt={t("Código QR para vender dólares en esta bodega", "QR code to sell dollars at this shop")} />}
        <p>{t("Escanea y cobra en soles con Aterriza", "Scan and get soles with Aterriza")}</p>
      </div>
      <button className="ghost" onClick={() => window.print()}>{t("Imprimir", "Print")}</button>
      <Copy text={url} label={t("Copiar el link", "Copy the link")} />
    </details>
  );
}
