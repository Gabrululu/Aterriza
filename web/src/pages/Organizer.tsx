// The organizer: fund prizes, register people, approve and sponsor shops, settle disputes.
import { Keypair } from "@stellar/stellar-sdk";
import { useState } from "react";
import { config } from "../config";
import { useLive } from "../live";
import { getBalance, getOrders, getShops, parseUsdc, short, soles, usdc } from "../market";
import { bytes, rootOf } from "../private";
import { Session, enableUsdc, read, send } from "../session";
import { Actions, Card, Feedback, useAction } from "../ui";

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

  if (!data) return <p className="hint">Cargando…</p>;
  const admin = data.settings.admin === me;
  const issuer = data.issuer === me;
  const common = { session, action, done: reload };

  return (
    <>
      <Card>
        <h1>{usdc(data.balance ?? 0n)}</h1>
        {data.balance === null && session.kind !== "passkey" && (
          <button onClick={() => action.run("Activando USDC…", () => enableUsdc(session).then(reload))}>
            Activar USDC en mi wallet
          </button>
        )}
        {(!admin || !issuer) && (
          <>
            <p className="hint">
              Para administrar bodegas e inscripciones con esta cuenta, corre esto en la carpeta zk:
            </p>
            <code className="block">pnpm run handoff {me} 20</code>
          </>
        )}
      </Card>

      <Prizes {...common} />
      {issuer && <Members key={data.members.join()} current={data.members} {...common} />}
      <Feedback action={action} />

      {admin && (
        <Card title="Bodegas">
          {data.shops.length === 0 && <p className="hint">Nadie se ha inscrito todavía.</p>}
          {data.shops.map((s) => (
            <article key={s.address}>
              <p><strong>{s.name}</strong> · {s.area} · {short(s.address)}</p>
              <p className="hint">
                {s.active ? "Activa" : "Inactiva"} · garantía {usdc(s.stake)} · cumplidos {s.completed}, fallidos {s.failed}
              </p>
              {s.stake < data.settings.min_stake && (
                <button
                  disabled={action.busy !== null}
                  onClick={() =>
                    action.run("Poniendo la garantía…", async () => {
                      await send(session, market, "add_stake", {
                        funder: me,
                        merchant: s.address,
                        amount: data.settings.min_stake - s.stake,
                      });
                      await reload();
                    })
                  }
                >
                  Patrocinar garantía ({usdc(data.settings.min_stake - s.stake)})
                </button>
              )}
              <button
                disabled={action.busy !== null}
                onClick={() =>
                  action.run("Guardando…", async () => {
                    await send(session, market, "set_active", { merchant: s.address, active: !s.active });
                    await reload();
                  })
                }
              >
                {s.active ? "Pausar" : "Aprobar"}
              </button>
              {s.backer === me && s.stake > s.locked && (
                <button
                  disabled={action.busy !== null}
                  onClick={() =>
                    action.run("Retirando…", async () => {
                      await send(session, market, "withdraw_stake", { merchant: s.address, amount: s.stake - s.locked });
                      await reload();
                    })
                  }
                >
                  Retirar garantía
                </button>
              )}
            </article>
          ))}
        </Card>
      )}

      {admin && data.disputes.length > 0 && (
        <Card title="En revisión">
          {data.disputes.map((o) => (
            <article key={o.id}>
              <p><strong>#{o.id}</strong> · {soles(o.pen)} por {usdc(o.amount)}</p>
              {[true, false].map((payShop) => (
                <button
                  key={String(payShop)}
                  disabled={action.busy !== null}
                  onClick={() =>
                    action.run("Resolviendo…", async () => {
                      await send(session, market, "resolve", { id: o.id, pay_shop: payShop });
                      await reload();
                    })
                  }
                >
                  {payShop ? "La bodega sí pagó" : "Devolver al ganador"}
                </button>
              ))}
            </article>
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

function Prizes({ session, action, done }: Common) {
  const [count, setCount] = useState("3");
  const [amount, setAmount] = useState("1");
  const [days, setDays] = useState("7");
  const [links, setLinks] = useState(savedLinks);

  const create = () =>
    action.run("Creando los premios…", async () => {
      const n = Number(count);
      const d = Number(days);
      if (!Number.isInteger(n) || n < 1 || n > 20) throw new Error("Crea entre 1 y 20 premios a la vez.");
      if (!(d >= 1 && d <= 90)) throw new Error("La vigencia va de 1 a 90 días.");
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
    });

  return (
    <Card title="Premios">
      <label>Cuántos<input inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value)} /></label>
      <label>USDC cada uno<input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
      <label>Días para reclamar<input inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} /></label>
      <button className="primary" disabled={action.busy !== null} onClick={create}>Crear con una sola firma</button>
      {links.length > 0 && (
        <details>
          <summary>{links.length} links guardados en este equipo</summary>
          <p className="hint">Quien tenga un link cobra ese premio: envía cada uno solo a su ganador.</p>
          {links.map((l) => (
            <p key={l.url}>
              #{l.id}{" "}
              <button className="link" onClick={() => navigator.clipboard.writeText(l.url)}>copiar link</button>
              <button
                className="link"
                onClick={() =>
                  action.run("Recuperando…", async () => {
                    await send(session, prize, "reclaim", { id: l.id });
                    await done();
                  })
                }
              >
                recuperar si venció
              </button>
            </p>
          ))}
        </details>
      )}
    </Card>
  );
}

function Members({ current, session, action, done }: Common & { current: string[] }) {
  const [text, setText] = useState(current.join("\n"));
  const publish = () =>
    action.run("Publicando la lista…", async () => {
      const codes = [...new Set(text.toLowerCase().split(/\s+/).filter(Boolean))];
      if (!codes.length || codes.some((c) => !/^[0-9a-f]{64}$/.test(c))) {
        throw new Error("Cada línea debe ser un código de 64 caracteres.");
      }
      await send(session, credential, "publish", { root: bytes(rootOf(codes)), members: codes.map(bytes) });
      await done();
    });

  return (
    <Card title="Personas inscritas">
      <p className="hint">Un código por línea. Inscribe a cada persona una sola vez, después de verla.</p>
      <textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} />
      <button disabled={action.busy !== null} onClick={publish}>Publicar lista</button>
    </Card>
  );
}
