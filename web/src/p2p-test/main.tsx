// Local mainnet test of the P2P.me cash-out, outside the deployed app (see p2p.html).
// cash-out.js, countries.js and messages.js are P2P.me's official files (MIT, LICENSE.p2p).
import { useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { createThirdwebClient } from "thirdweb";
import { viemAdapter } from "thirdweb/adapters/viem";
import { base } from "thirdweb/chains";
import { inAppWallet, preAuthenticate } from "thirdweb/wallets/in-app";
import { createPublicClient, erc20Abi, formatEther, formatUnits, http, isAddress, parseUnits, type WalletClient } from "viem";
import { appealDispute, cashOut, finishCashOut, getQuote, getReport, network, raiseDispute } from "./cash-out.js";
import { payoutDetails } from "./countries.js";
import { explain } from "./messages.js";
import { StellarIn } from "./StellarIn";
import "./style.css";

// A thirdweb client ID is public; it is restricted by allowed domains in the dashboard.
const client = createThirdwebClient({
  clientId: import.meta.env.VITE_THIRDWEB_CLIENT_ID || "442a241133a73468558f8792f665f44e",
});
const wallet = inAppWallet();
const publicClient = createPublicClient({ chain: network.chain, transport: http(network.rpc) });
const CURRENCY = "PEN";
const MAX_USDC = 5; // untested code with real money: keep the amounts small

type Quote = Awaited<ReturnType<typeof getQuote>> & { usdc: bigint };
type Saved = { details: string; hash?: `0x${string}`; found?: boolean; placedAt?: number };
type Paid = { orderId: string; placedAt: number };

// The contract calls a sale "paid" once the USDC has left the wallet, not when the soles arrive.
const STATUS_TEXT: Record<string, string> = {
  placed: "Buscando un merchant…",
  accepted: "Un merchant tomó tu orden. Enviando tus datos…",
  paid: "Tu USDC ya salió. Esperando que el merchant te deposite los soles (hasta 10 min).",
  completed: "Listo: el merchant completó el pago. Revisa tu Yape o tu banco.",
  expired: "El merchant no pagó a tiempo. Tu USDC está en devolución.",
};

const load = <T,>(key: string): T | null => JSON.parse(localStorage.getItem(key) ?? "null");
const usdc = (v: bigint) => formatUnits(v, 6);

function App() {
  const [walletClient, setWalletClient] = useState<WalletClient | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");

  const connected = useCallback(() => {
    const account = wallet.getAccount();
    // thirdweb types this client against its own viem build, hence the cast.
    if (account) setWalletClient(viemAdapter.walletClient.toViem({ account, client, chain: base }) as unknown as WalletClient);
  }, []);

  useEffect(() => {
    wallet.autoConnect({ client }).then(connected, () => {});
  }, [connected]);

  async function run(label: string, action: () => Promise<void>) {
    setBusy(label);
    setError("");
    try {
      await action();
    } catch (e) {
      console.error(e);
      setError(explain(e as Error));
    } finally {
      setBusy("");
    }
  }

  return (
    <main>
      <h1>Prueba de venta en soles</h1>
      <section className="warn">
        <b>Base mainnet: es dinero real.</b> Prueba local, máximo {MAX_USDC} USDC por orden.
      </section>
      {walletClient ? <Wallet walletClient={walletClient} run={run} busy={busy} /> : <Login run={run} busy={busy} onDone={connected} />}
      {busy && <p className="status">{busy}</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </main>
  );
}

type Run = (label: string, action: () => Promise<void>) => Promise<void>;

function Login({ run, busy, onDone }: { run: Run; busy: string; onDone: () => void }) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  return (
    <section>
      <h2>Entra con tu correo</h2>
      <label>
        Correo
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value.trim())} />
      </label>
      {sent && (
        <label>
          Código que llegó a tu correo
          <input inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value.trim())} />
        </label>
      )}
      <button
        disabled={Boolean(busy) || !email || (sent && !code)}
        onClick={() =>
          run(sent ? "Entrando…" : "Enviando código…", async () => {
            if (!sent) {
              await preAuthenticate({ client, strategy: "email", email });
              setSent(true);
              return;
            }
            await wallet.connect({ client, strategy: "email", email, verificationCode: code });
            onDone();
          })
        }
      >
        {sent ? "Entrar" : "Enviarme el código"}
      </button>
    </section>
  );
}

function Wallet({ walletClient, run, busy }: { walletClient: WalletClient; run: Run; busy: string }) {
  const user = walletClient.account!.address;
  const unfinished = `cash-out-${network.chain.id}-${user}`;
  const paidKey = `paid-orders-${network.chain.id}-${user}`;
  const [balances, setBalances] = useState<{ usdc: bigint; eth: bigint } | null>(null);
  const [status, setStatus] = useState("");

  const refresh = useCallback(async () => {
    try {
      const [u, eth] = await Promise.all([
        publicClient.readContract({ address: network.usdc as `0x${string}`, abi: erc20Abi, functionName: "balanceOf", args: [user] }),
        publicClient.getBalance({ address: user }),
      ]);
      setBalances({ usdc: u, eth });
    } catch {
      // the public RPC can miss a request; the next tick asks again
    }
  }, [user]);

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 8000);
    return () => clearInterval(timer);
  }, [refresh]);

  // Same flow as P2P.me's quickstart: one order per wallet, saved as soon as it is sent.
  async function follow(start: (callbacks: any) => Promise<{ orderId: bigint }>, order: Saved) {
    const save = (news: Partial<Saved>) => {
      order = { ...order, ...news };
      localStorage.setItem(unfinished, JSON.stringify(order));
    };
    try {
      const { orderId } = await start({
        walletClient,
        payoutDetails: order.details,
        onSent: (hash: `0x${string}`) => save({ hash, placedAt: order.placedAt ?? Date.now() }),
        onStatus: (s: string) => {
          save({ found: true });
          setStatus(STATUS_TEXT[s] ?? s);
        },
      });
      const paid: Paid = { orderId: orderId.toString(), placedAt: order.placedAt ?? Date.now() };
      localStorage.setItem(paidKey, JSON.stringify([...(load<Paid[]>(paidKey) ?? []), paid]));
      localStorage.removeItem(unfinished);
    } catch (e) {
      if (["Order cancelled", "Order expired", "No order was placed"].includes((e as Error).message)) localStorage.removeItem(unfinished);
      throw e;
    } finally {
      refresh();
    }
  }

  const once = (action: () => Promise<void>) =>
    navigator.locks.request(unfinished, { ifAvailable: true }, async (lock) => {
      if (!lock) throw new Error("A cash-out is already running");
      await action();
    });

  const saved = load<Saved>(unfinished);

  return (
    <>
      <section>
        <h2>Tu billetera en Base</h2>
        <code>{user}</code>
        <button onClick={() => navigator.clipboard.writeText(user)}>Copiar dirección</button>
        <p>
          USDC: <b>{balances ? usdc(balances.usdc) : "…"}</b>
          <br />
          ETH para gas: <b>{balances ? Number(formatEther(balances.eth)).toFixed(6) : "…"}</b>
        </p>
        {balances && (balances.eth === 0n) && <p>Para vender necesitas USDC y un poco de ETH (unos US$ 0.50) en Base. El USDC puede venir desde Stellar.</p>}
      </section>

      {!saved && <StellarIn to={user} max={MAX_USDC} run={run} busy={busy} refresh={refresh} />}

      {saved && busy ? (
        <section>
          <h2>Venta en curso</h2>
          <p>No cierres esta pestaña ni crees otra venta.</p>
        </section>
      ) : saved ? (
        <section>
          <h2>Tienes una venta sin terminar</h2>
          <button
            disabled={Boolean(busy)}
            onClick={() => run("Continuando tu orden…", () => once(() => follow((c) => finishCashOut({ ...c, hash: saved.hash! }), saved)))}
          >
            Continuar
          </button>
          {!saved.found && (
            <button onClick={() => { localStorage.removeItem(unfinished); setStatus(""); }}>
              Empezar de nuevo (revisa antes tu historial en BaseScan)
            </button>
          )}
        </section>
      ) : (
        <Sell user={user} run={run} busy={busy} sell={(q, details) => once(() => follow((c) => cashOut({ ...c, currency: CURRENCY, usdc: q.usdc, userGets: q.userGets }), { details }))} />
      )}

      {status && <p className="status">{status}</p>}
      <Orders walletClient={walletClient} orders={load<Paid[]>(paidKey) ?? []} run={run} busy={busy} />
      {!saved && <Withdraw walletClient={walletClient} balance={balances?.usdc ?? 0n} run={run} busy={busy} refresh={refresh} />}
      <p>
        <a href={`https://basescan.org/address/${user}`} target="_blank" rel="noreferrer">Ver movimientos en BaseScan</a>
      </p>
    </>
  );
}

function Sell({ user, run, busy, sell }: { user: `0x${string}`; run: Run; busy: string; sell: (q: Quote, details: string) => Promise<void> }) {
  const [amount, setAmount] = useState("1");
  const [phone, setPhone] = useState("");
  const [cci, setCci] = useState("");
  const [quote, setQuote] = useState<(Quote & { details: string }) | null>(null);
  const [own, setOwn] = useState(false);
  const clear = () => { setQuote(null); setOwn(false); };
  const valid = /^\d+(\.\d{1,6})?$/.test(amount) && Number(amount) > 0 && Number(amount) <= MAX_USDC;

  return (
    <section>
      <h2>Vender USDC por soles</h2>
      <label>
        Monto en USDC (máximo {MAX_USDC})
        <input inputMode="decimal" value={amount} onChange={(e) => { setAmount(e.target.value.trim()); clear(); }} />
      </label>
      <label>
        Celular de Yape o Plin
        <input inputMode="tel" placeholder="987654321" value={phone} onChange={(e) => { setPhone(e.target.value); clear(); }} />
      </label>
      <label>
        o CCI (opcional)
        <input inputMode="numeric" placeholder="20 dígitos" value={cci} onChange={(e) => { setCci(e.target.value); clear(); }} />
      </label>
      <button
        disabled={Boolean(busy) || !valid}
        onClick={() =>
          run("Consultando precio…", async () => {
            const details = payoutDetails(CURRENCY, [phone, cci]);
            const units = parseUnits(amount, 6);
            setQuote({ ...(await getQuote({ user, currency: CURRENCY, usdc: units })), usdc: units, details });
          })
        }
      >
        Ver cuánto recibo
      </button>
      {quote && (
        <>
          <p>
            Recibes <b>S/ {Number(usdc(quote.userGets)).toFixed(2)}</b>
            <br />
            Sale de tu billetera: {usdc(quote.userPays)} USDC
            {quote.fee > 0n && ` (incluye ${usdc(quote.fee)} de comisión)`}
            <br />
            Tu límite por orden: {usdc(quote.limit)} USDC
            <br />
            El dinero va a: <code>{quote.details.split("|").filter(Boolean).join(" · ")}</code>
          </p>
          <label>
            <input type="checkbox" checked={own} onChange={(e) => setOwn(e.target.checked)} /> Esa cuenta es mía y está bien escrita
          </label>
          <button
            disabled={Boolean(busy) || !own || quote.balance < quote.userPays}
            onClick={() => run("Venta en curso. No cierres esta pestaña.", () => sell(quote, quote.details).finally(clear))}
          >
            {quote.balance < quote.userPays ? "No tienes suficiente USDC" : "Vender"}
          </button>
        </>
      )}
    </section>
  );
}

function Orders({ walletClient, orders, run, busy }: { walletClient: WalletClient; orders: Paid[]; run: Run; busy: string }) {
  const [last4, setLast4] = useState("");
  const [news, setNews] = useState<Record<string, Awaited<ReturnType<typeof getReport>>>>({});
  if (!orders.length) return null;
  const check = async (id: string) => {
    const report = await getReport(BigInt(id));
    setNews((n) => ({ ...n, [id]: report }));
  };
  return (
    <section>
      <h2>Órdenes completadas</h2>
      <label>
        ¿No llegó? Últimos 4 dígitos de la operación (si hay)
        <input inputMode="numeric" maxLength={4} value={last4} onChange={(e) => setLast4(e.target.value.replace(/\D/g, ""))} />
      </label>
      {orders.map((o) => (
        <div key={o.orderId}>
          <p>
            Orden {o.orderId} · {new Date(o.placedAt).toLocaleString("es-PE")}
            {news[o.orderId] && ` · reporte: ${news[o.orderId].status}`}
          </p>
          <button
            disabled={Boolean(busy)}
            onClick={() =>
              run("Enviando reporte…", async () => {
                await raiseDispute({ walletClient, orderId: BigInt(o.orderId), last4Digits: BigInt(last4 || 0) });
                await check(o.orderId);
              })
            }
          >
            Reportar que no llegó (desde 30 min)
          </button>
          <button disabled={Boolean(busy)} onClick={() => run("Consultando…", () => check(o.orderId))}>Ver estado del reporte</button>
          {news[o.orderId]?.canAppeal && (
            <button disabled={Boolean(busy)} onClick={() => run("Apelando…", async () => { await appealDispute({ walletClient, orderId: BigInt(o.orderId) }); await check(o.orderId); })}>
              Apelar
            </button>
          )}
        </div>
      ))}
    </section>
  );
}

// So that leftover USDC is never stuck in the test wallet.
function Withdraw({ walletClient, balance, run, busy, refresh }: { walletClient: WalletClient; balance: bigint; run: Run; busy: string; refresh: () => void }) {
  const [to, setTo] = useState("");
  if (balance === 0n) return null;
  return (
    <section>
      <h2>Sacar el USDC que queda</h2>
      <label>
        Dirección en Base
        <input value={to} placeholder="0x…" onChange={(e) => setTo(e.target.value.trim())} />
      </label>
      <button
        disabled={Boolean(busy) || !isAddress(to)}
        onClick={() =>
          run("Enviando USDC…", async () => {
            const hash = await walletClient.writeContract({
              account: walletClient.account!,
              chain: network.chain,
              address: network.usdc as `0x${string}`,
              abi: erc20Abi,
              functionName: "transfer",
              args: [to as `0x${string}`, balance],
            });
            await publicClient.waitForTransactionReceipt({ hash });
            setTo("");
            refresh();
          })
        }
      >
        Enviar {usdc(balance)} USDC
      </button>
    </section>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
