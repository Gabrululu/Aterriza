// The winner: verify once, sell USDC to a shop, follow the order.
import { useState } from "react";
import { config } from "../config";
import { useLive } from "../live";
import {
  CASH, Order, Shop, YAPE, getBalance, getOrders, getShops, parseUsdc, soles, statusText, usdc,
} from "../market";
import { isRegistered, prove, registrationCode, seal } from "../private";
import { Session, enableUsdc, read, send } from "../session";
import { Actions, Card, Feedback, useAction } from "../ui";

const { market, credential } = config.deployment;

export default function Home({ session, scanned }: { session: Session; scanned?: string }) {
  const me = session.address;
  const action = useAction();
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

  if (!data) return <p className="hint">{failed ? "No pudimos leer la red. Reintentando…" : "Cargando…"}</p>;

  const verified = data.level > 0;
  const max = verified ? data.limits.order_max_verified : data.limits.order_max_basic;

  return (
    <>
      <Card>
        <p className={`badge ${verified ? "ok" : "off"}`}>{verified ? "Cuenta verificada" : "Cuenta básica"}</p>
        <h1>{data.balance === null ? "0 USDC" : usdc(data.balance)}</h1>
        <p className="hint">Puedes vender hasta {usdc(max)} por operación.</p>
        {data.balance === null && session.kind !== "passkey" && (
          <button onClick={() => action.run("Activando USDC…", () => enableUsdc(session).then(reload))}>
            Activar USDC en mi wallet
          </button>
        )}
      </Card>

      {!verified && <Verify session={session} codes={data.codes} action={action} done={reload} />}
      <Sell session={session} shops={data.shops} scanned={scanned} action={action} done={reload} />
      <Feedback action={action} />

      {data.orders.length > 0 && (
        <Card title="Mis ventas">
          {data.orders.map((o) => (
            <MyOrder key={o.id} order={o} session={session} shops={data.shops} action={action} done={reload} />
          ))}
        </Card>
      )}
    </>
  );
}

interface Common {
  session: Session;
  action: Actions;
  done(): Promise<void>;
}

function Verify({ session, codes, action, done }: Common & { codes: string[] }) {
  const code = registrationCode();
  const verify = () =>
    action.run("Generando tu prueba en este equipo…", async () => {
      const proof = await prove(credential, session.address, codes);
      await send(session, credential, "verify", { account: session.address, ...proof });
      await done();
    });

  return (
    <Card title="Sube tu límite">
      {isRegistered(codes) ? (
        <>
          <p className="lead">
            Estás en la lista. Tu equipo demuestra que eres una persona inscrita sin decir cuál.
          </p>
          <button className="primary" disabled={action.busy !== null} onClick={verify}>Verificarme</button>
        </>
      ) : (
        <>
          <p className="lead">Dale este código al organizador para que te inscriba. No contiene datos tuyos.</p>
          <code className="block">{code}</code>
          <button onClick={() => navigator.clipboard.writeText(code)}>Copiar mi código</button>
        </>
      )}
    </Card>
  );
}

function Sell({ session, shops, scanned, action, done }: Common & { shops: Shop[]; scanned?: string }) {
  const open = shops.filter((s) => s.active);
  const [chosen, setChosen] = useState(scanned ?? "");
  const [text, setText] = useState("");
  const [method, setMethod] = useState(YAPE);
  const [phone, setPhone] = useState("");
  const shop = open.find((s) => s.address === chosen) ?? open[0];

  if (!shop) {
    return (
      <Card title="Vender por soles">
        <p className="lead">Todavía no hay bodegas activas.</p>
      </Card>
    );
  }

  const way = shop.methods & method ? method : shop.methods & YAPE ? YAPE : CASH;
  let preview: bigint | null = null;
  try {
    preview = (parseUsdc(text) * BigInt(shop.rate)) / 10_000_000n;
  } catch {
    preview = null;
  }

  const sell = () =>
    action.run("Enviando tu venta…", async () => {
      const amount = parseUsdc(text);
      if (way === YAPE && !/^9\d{8}$/.test(phone)) throw new Error("Escribe tu número de Yape (9 dígitos).");
      await send(session, market, "sell", {
        user: session.address,
        merchant: shop.address,
        amount,
        min_pen: (amount * BigInt(shop.rate)) / 10_000_000n,
        method: way,
        // Only the chosen shop can read this.
        details: seal(shop.box_key, way === YAPE ? phone : "Efectivo en la bodega"),
      });
      setText("");
      await done();
    });

  return (
    <Card title="Vender por soles">
      <label>
        Bodega
        <select value={shop.address} onChange={(e) => setChosen(e.target.value)}>
          {open.map((s) => (
            <option key={s.address} value={s.address}>
              {s.name} · {s.area} · {soles(s.rate)} por USDC
            </option>
          ))}
        </select>
      </label>
      <label>
        Cuánto USDC
        <input inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} placeholder="1.00" />
      </label>
      <label>
        Cómo cobras
        <select value={way} onChange={(e) => setMethod(Number(e.target.value))}>
          {(shop.methods & YAPE) !== 0 && <option value={YAPE}>Yape</option>}
          {(shop.methods & CASH) !== 0 && <option value={CASH}>Efectivo en la bodega</option>}
        </select>
      </label>
      {way === YAPE && (
        <label>
          Tu número de Yape
          <input inputMode="numeric" value={phone} onChange={(e) => setPhone(e.target.value.trim())} />
        </label>
      )}
      <button className="primary" disabled={action.busy !== null || !preview} onClick={sell}>
        {preview ? `Vender y recibir ${soles(preview)}` : "Vender"}
      </button>
      <p className="hint">Tus USDC quedan retenidos hasta que confirmes que recibiste los soles.</p>
    </Card>
  );
}

function MyOrder({ order, session, shops, action, done }: Common & { order: Order; shops: Shop[] }) {
  const call = (method: string, label: string) =>
    action.run(label, async () => {
      await send(session, market, method, { id: order.id });
      await done();
    });
  const off = action.busy !== null;
  const late = Date.now() / 1000 > order.deadline;
  const name = shops.find((s) => s.address === order.merchant)?.name ?? "Bodega";

  return (
    <article>
      <p>
        <strong>#{order.id} · {soles(order.pen)}</strong> por {usdc(order.amount)} · {name}
      </p>
      <p className="hint">{statusText[order.status]}</p>
      {(order.status === "Paid" || order.status === "Accepted" || order.status === "Disputed") && (
        <button className="primary" disabled={off} onClick={() => call("confirm", "Liberando USDC…")}>
          Ya recibí los soles
        </button>
      )}
      {order.status === "Paid" && (
        <button disabled={off} onClick={() => call("dispute", "Abriendo la revisión…")}>No me llegó</button>
      )}
      {order.status === "Open" && (
        <button disabled={off} onClick={() => call("cancel", "Cancelando…")}>Cancelar</button>
      )}
      {order.status === "Accepted" && late && (
        <button disabled={off} onClick={() => call("expire", "Pidiendo el reembolso…")}>
          Venció el plazo: pedir reembolso
        </button>
      )}
    </article>
  );
}
