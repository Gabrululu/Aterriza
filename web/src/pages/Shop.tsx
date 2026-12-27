// The shop: apply, take orders, pay soles, show the QR at the counter.
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { config } from "../config";
import { useLive } from "../live";
import {
  CASH, Order, Shop as Merchant, YAPE, getBalance, getOrders, getShop, parseUsdc, soles, statusText, usdc,
} from "../market";
import { bytes, shopKeys, unseal } from "../private";
import { Session, enableUsdc, send } from "../session";
import { Actions, Card, Feedback, useAction } from "../ui";

const { market } = config.deployment;
const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

export default function Shop({ session }: { session: Session }) {
  const me = session.address;
  const action = useAction();
  const { data, reload } = useLive(async () => {
    const [shop, balance, orders] = await Promise.all([
      // "Not found" just means this account has not applied yet.
      getShop(me).catch((e: { code?: number }) => (e.code === 6 ? null : Promise.reject(e))),
      getBalance(me).catch(() => null),
      getOrders((o) => o.merchant === me),
    ]);
    return { shop, balance, orders };
  }, [me]);

  if (!data) return <p className="hint">Cargando…</p>;
  const { shop, balance, orders } = data;
  const common = { session, action, done: reload };

  const trustline = balance === null && session.kind !== "passkey" && (
    <button onClick={() => action.run("Activando USDC…", () => enableUsdc(session).then(reload))}>
      Activar USDC en mi wallet
    </button>
  );

  if (!shop) {
    return (
      <>
        {trustline && <Card>{trustline}</Card>}
        <Join {...common} />
        <Feedback action={action} />
      </>
    );
  }

  const myKey = shopKeys(me).publicKey.toString("hex");

  return (
    <>
      <Card title={shop.name}>
        <p className={`badge ${shop.active ? "ok" : "off"}`}>
          {shop.active ? "Recibiendo pedidos" : "Esperando aprobación del organizador"}
        </p>
        <dl className="facts">
          <dt>Tu saldo</dt>
          <dd>{usdc(balance ?? 0n)}</dd>
          <dt>Garantía</dt>
          <dd>{usdc(shop.stake)}{shop.backer !== me && shop.stake > 0n ? " (la puso el organizador)" : ""}</dd>
          <dt>En uso</dt>
          <dd>{usdc(shop.locked)}</dd>
          <dt>Cumplidos / fallidos</dt>
          <dd>{shop.completed} / {shop.failed}</dd>
        </dl>
        {trustline}
        {hex(shop.box_key) !== myKey && (
          <>
            <p className="error">Este equipo no puede leer los números de Yape de tus pedidos.</p>
            <button
              onClick={() =>
                action.run("Actualizando tu clave…", async () => {
                  await send(session, market, "set_box_key", { merchant: me, box_key: bytes(myKey) });
                  await reload();
                })
              }
            >
              Usar este equipo
            </button>
          </>
        )}
      </Card>

      <Card title="Pedidos">
        {orders.length === 0 && <p className="hint">Aún no tienes pedidos.</p>}
        {orders.map((o) => <Incoming key={o.id} order={o} {...common} />)}
      </Card>
      <Feedback action={action} />

      <Settings shop={shop} {...common} />
      <Counter address={me} />
    </>
  );
}

interface Common {
  session: Session;
  action: Actions;
  done(): Promise<void>;
}

/** "3.70" soles per USDC to céntimos. */
function parseRate(text: string): number {
  const rate = Math.round(Number(text.replace(",", ".")) * 100);
  if (!Number.isFinite(rate) || rate <= 0 || rate > 1_000_000) throw new Error("Escribe el cambio, por ejemplo 3.70");
  return rate;
}

function Join({ session, action, done }: Common) {
  const [name, setName] = useState("");
  const [area, setArea] = useState("");
  const [rate, setRate] = useState("3.70");
  const [yape, setYape] = useState(true);
  const [cash, setCash] = useState(true);

  const join = () =>
    action.run("Inscribiendo tu bodega…", async () => {
      const methods = (yape ? YAPE : 0) | (cash ? CASH : 0);
      if (!name.trim() || !area.trim() || !methods) throw new Error("Completa el nombre, la zona y cómo pagas.");
      await send(session, market, "join", {
        merchant: session.address,
        name: name.trim(),
        area: area.trim(),
        rate: parseRate(rate),
        methods,
        box_key: shopKeys(session.address).publicKey,
        stake: 0n,
      });
      await done();
    });

  return (
    <Card title="Inscribe tu bodega">
      <p className="lead">No necesitas tener USDC: el organizador puede poner tu garantía.</p>
      <label>Nombre<input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} /></label>
      <label>Zona<input value={area} maxLength={40} onChange={(e) => setArea(e.target.value)} /></label>
      <label>Soles que pagas por 1 USDC<input inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} /></label>
      <label className="check"><input type="checkbox" checked={yape} onChange={(e) => setYape(e.target.checked)} /> Pago por Yape</label>
      <label className="check"><input type="checkbox" checked={cash} onChange={(e) => setCash(e.target.checked)} /> Pago en efectivo</label>
      <button className="primary" disabled={action.busy !== null} onClick={join}>Inscribirme</button>
    </Card>
  );
}

function Incoming({ order, session, action, done }: Common & { order: Order }) {
  const call = (method: string, label: string) =>
    action.run(label, async () => {
      await send(session, market, method, { id: order.id });
      await done();
    });
  const off = action.busy !== null;
  const details = unseal(session.address, order.details);

  return (
    <article>
      <p>
        <strong>#{order.id} · paga {soles(order.pen)}</strong> y recibes {usdc(order.amount)}
      </p>
      <p className="hint">{statusText[order.status]} · {order.method === YAPE ? "Yape" : "Efectivo"}</p>
      {order.status === "Open" && (
        <>
          <button className="primary" disabled={off} onClick={() => call("accept", "Aceptando…")}>Aceptar</button>
          <button disabled={off} onClick={() => call("reject", "Rechazando…")}>Rechazar</button>
        </>
      )}
      {order.status === "Accepted" && (
        <>
          <p>{order.method === YAPE ? "Yapea a: " : ""}<strong>{details ?? "no se puede leer en este equipo"}</strong></p>
          <button className="primary" disabled={off} onClick={() => call("mark_paid", "Avisando…")}>Ya pagué</button>
          <button disabled={off} onClick={() => call("give_up", "Devolviendo…")}>No puedo pagar</button>
        </>
      )}
    </article>
  );
}

function Settings({ shop, session, action, done }: Common & { shop: Merchant }) {
  const [rate, setRate] = useState((shop.rate / 100).toFixed(2));
  const [amount, setAmount] = useState("");
  const me = session.address;
  const mine = shop.stake === 0n || shop.backer === me;
  const run = (label: string, method: string, args: () => Record<string, unknown>) =>
    action.run(label, async () => {
      await send(session, market, method, args());
      await done();
    });

  return (
    <details className="card">
      <summary>Ajustes: cambio y garantía</summary>
      <label>Soles por 1 USDC<input inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} /></label>
      <button onClick={() => run("Guardando…", "set_rate", () => ({ merchant: me, rate: parseRate(rate) }))}>
        Cambiar el cambio
      </button>
      {mine && (
        <>
          <label>Garantía propia (USDC)<input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
          <button onClick={() => run("Depositando…", "add_stake", () => ({ funder: me, merchant: me, amount: parseUsdc(amount) }))}>
            Poner
          </button>
          <button onClick={() => run("Retirando…", "withdraw_stake", () => ({ merchant: me, amount: parseUsdc(amount) }))}>
            Retirar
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
    <Card title="Tu QR para el mostrador">
      {image && <img className="qr" src={image} alt="QR para vender USDC en esta bodega" />}
      <button onClick={() => navigator.clipboard.writeText(url)}>Copiar el link</button>
      <button onClick={() => window.print()}>Imprimir</button>
      {window.location.hostname === "localhost" && (
        <p className="hint">Este QR apunta a tu computadora: para escanearlo con un celular, publica la web.</p>
      )}
    </Card>
  );
}
