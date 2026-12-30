// The winner sees their own money, a fingerprint prompt and their payout details. Stellar, Base,
// XLM and ETH stay behind: the relayer pays Stellar and sends the Base gas.
import { useCallback, useEffect, useMemo, useState } from "react";
import { createThirdwebClient } from "thirdweb";
import { viemAdapter } from "thirdweb/adapters/viem";
import { base as baseChain } from "thirdweb/chains";
import { inAppWallet, preAuthenticate } from "thirdweb/wallets/in-app";
import type { WalletClient } from "viem";
import { cashOut, finishCashOut, getQuote, network } from "../p2p-test/cash-out.js";
import { payoutDetails } from "../p2p-test/countries.js";
import { Orders, type Paid } from "../p2p-test/Orders";
import { arrival, transferFee } from "../p2p-test/stellar";
import { signClaim } from "../link";
import { checkPayout, countryInfo, currencies, symbol, useCurrency, type Currency } from "./country";
import { locale, tr } from "./lang";
import { at, explain, fail, type Problem } from "./errors";
import { choosePart, partRange, partsLeft } from "./parts";
import { isClaimHash, readLink } from "./short-link";
import { Card, Copy, ProblemText, Steps, Timeline, type Run } from "./ui";
import {
  RELAYER_URL, allowance, base, baseUsdc, createPasskey, deployment, getPrize, latestLedger,
  merchantsAvailable, restorePasskey, local, sellPrice, sendWithPasskey, stellarUsdc, usePasskey, usdcBalance, type Prize,
} from "./chain";

// A thirdweb client ID is public; it is restricted by allowed domains in the dashboard.
const client = createThirdwebClient({
  clientId: import.meta.env.VITE_THIRDWEB_CLIENT_ID || "442a241133a73468558f8792f665f44e",
});
// thirdweb does not sponsor mainnet gas on its free plan; the relayer sends it instead.
const wallet = inAppWallet();
const MIN_GAS = 15_000_000_000_000n; // 0.000015 ETH covers one cash-out

const BASE_DOMAIN = 6;
const journey = () => [tr("Reclama", "Resgate", "Claim"), tr("Es tuyo", "É seu", "It's yours"), tr("Úsalo", "Use", "Use it")];
/** Set by a claim, read once by the screen that follows. */
const CELEBRATE = "aterriza-pilot-celebrate";
/** The claim's public transaction, kept to show it to the winner. */
const receiptKey = (account: string) => `aterriza-pilot-claim-${account}`;
/** What the winner sees happening, in order. */
const stages = (c: Currency) => [
  tr("Confirmar con tu huella o rostro", "Confirmar com digital ou rosto", "Confirm with fingerprint or face"),
  tr("Tu premio viaja (unos minutos)", "Seu prêmio viaja (alguns minutos)", "Your prize travels (a few minutes)"),
  tr("Buscar quién te pague", "Procurar quem pague", "Find someone to pay you"),
  tr(`Depósito en ${countryInfo(c).to}`, `Depósito em ${countryInfo(c).to}`, `Deposit to ${countryInfo(c).to}`),
];
/** Stellar units as dollars, cut (never rounded up) to two decimals. */
const stellarCents = (units: bigint) => Number(stellarUsdc(units - (units % 100_000n))).toFixed(2);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const load = <T,>(key: string): T | null => JSON.parse(localStorage.getItem(key) ?? "null");

export function Winner({ hash, run, busy }: { hash: string; run: Run; busy: string }) {
  const link = useMemo(() => readLink(hash, deployment!.prize), [hash]);
  const [account, setAccount] = useState<string | null>(null);
  const [prize, setPrize] = useState<Prize | null>(null);
  const [currency, setCurrency] = useCurrency();
  const [quoted, setQuoted] = useState<{ currency: Currency; price: bigint } | null>(null);
  // Never show one currency's price under another's symbol.
  const price = quoted?.currency === currency ? quoted.price : null;
  useEffect(() => {
    sellPrice(currency).then((p) => setQuoted({ currency, price: p }), () => {});
  }, [currency]);
  // Circle's cost to move the prize to Base. It is added on top of the prize, so
  // it has to come off what we show.
  const [fee, setFee] = useState<bigint | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);

  useEffect(() => {
    restorePasskey().then(setAccount);
    transferFee(0n).then(setFee, () => {});
    if (!link) return;
    if (link.contractId !== deployment!.prize) {
      setProblem({ code: "P-00", title: tr("Este link es de otra versión de Aterriza.", "Este link é de outra versão do Aterriza.", "This link is from another version of Aterriza."), hint: tr("Pide al organizador un link nuevo.", "Peça um link novo ao organizador.", "Ask the organizer for a new link.") });
      return;
    }
    getPrize(link.contractId, link.prizeId).then(setPrize, (e) => setProblem(explain(Object.assign(e, { where: "premio" }))));
  }, [link]);

  if (isClaimHash(hash) && !link) {
    return (
      <Card title={tr("El link está incompleto", "O link está incompleto", "The link is incomplete")}>
        <p>{tr("Ábrelo otra vez tal como te lo enviaron, sin cortarlo.", "Abra de novo exatamente como enviaram, sem cortar.", "Open it again exactly as it was sent, without cutting it.")}</p>
      </Card>
    );
  }
  if (problem) {
    return (
      <section className="card failed" role="alert">
        <ProblemText problem={problem} />
        <button className="primary" onClick={() => location.reload()}>{tr("Reintentar", "Tentar de novo", "Try again")}</button>
        <a className="ghost" href="#/premio">{tr("Ir a «Mi premio»", "Ir para «Meu prêmio»", "Go to «My prize»")}</a>
      </section>
    );
  }
  if (link && !prize) return <p className="page-lead">{tr("Buscando tu premio…", "Procurando seu prêmio…", "Looking for your prize…")}</p>;

  const claim = async (get: () => Promise<string>) => {
    const to = account ?? (await get());
    setAccount(to);
    const res = await fetch(`${RELAYER_URL}/claim`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: link!.prizeId, to, signature: signClaim(link!, to) }),
    }).catch(at("relayer"));
    if (!res.ok) {
      const why = (await res.json().catch(() => ({}))).error ?? String(res.status);
      throw Object.assign(new Error(why), { where: "premio" });
    }
    const { hash } = await res.json().catch(() => ({ hash: undefined }));
    if (hash) localStorage.setItem(receiptKey(to), JSON.stringify(hash));
    sessionStorage.setItem(CELEBRATE, "1");
    // The link's secret is spent.
    history.replaceState(null, "", `${location.pathname}#/premio`);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  };

  if (link && prize) {
    // Anyone can create a prize of a worthless token and show it as if it were money.
    if (prize.token !== deployment!.token) {
      return (
        <Card title={tr("Este link no es de un premio en USDC", "Este link não é de um prêmio em USDC", "This link is not a USDC prize")}>
          <p>{tr("No lo reclames y avisa a quien te lo envió.", "Não resgate e avise quem enviou.", "Don't claim it, and tell whoever sent it.")}</p>
        </Card>
      );
    }
    const open = prize.status === "Open" && Date.now() / 1000 < prize.expiresAt;
    if (!open) {
      return (
        <Card title={tr("Este premio ya no está disponible", "Este prêmio não está mais disponível", "This prize is no longer available")}>
          <p>
            {prize.status === "Claimed" ? tr("Ya fue reclamado. Si fuiste tú, entra a tu cuenta.", "Já foi resgatado. Se foi você, entre na sua conta.", "It was already claimed. If that was you, open your account.")
              : prize.status === "Reclaimed" ? tr("El organizador lo retiró porque venció.", "O organizador retirou porque venceu.", "The organizer took it back after it expired.")
                : tr("Venció el plazo para reclamarlo. Habla con el organizador.", "O prazo para resgatar acabou. Fale com o organizador.", "The time to claim it is over. Talk to the organizer.")}
          </p>
          <a className="primary" href="#/premio">{tr("Entrar a mi cuenta", "Entrar na minha conta", "Open my account")}</a>
        </Card>
      );
    }
    return (
      <>
        <Steps labels={journey()} at={0} />
        <Card tone="lime">
          <p className="badge">{tr("¡Tienes un premio!", "Você ganhou um prêmio!", "You have a prize!")}</p>
          {price && fee !== null && <p className="amount">≈ {symbol(currency)} {local(prize.amount > fee ? prize.amount - fee : 0n, price)}</p>}
          <CountryPicker currency={currency} onChange={setCurrency} />
          <p>{tr("Guárdalo con tu huella o tu rostro. No instalas nada y no pagas nada.", "Guarde com sua digital ou seu rosto. Sem instalar e sem pagar nada.", "Save it with your fingerprint or face. Nothing to install, nothing to pay.")}</p>
          <button className="primary" disabled={Boolean(busy)} onClick={() => run(tr("Guardando tu premio…", "Guardando seu prêmio…", "Saving your prize…"), () => claim(createPasskey))}>
            {account ? tr("Guardar en mi cuenta", "Guardar na minha conta", "Save to my account") : tr("Reclamar mi premio", "Resgatar meu prêmio", "Claim my prize")} <span aria-hidden>↘</span>
          </button>
          {!account && (
            <button className="ghost" disabled={Boolean(busy)} onClick={() => run(tr("Buscando tu cuenta…", "Procurando sua conta…", "Looking for your account…"), () => claim(usePasskey))}>
              {tr("Ya tengo cuenta", "Já tenho conta", "I already have an account")}
            </button>
          )}
          <p className="hint">
            {tr("Al reclamar aceptas los", "Ao resgatar, você aceita os", "By claiming you accept the")}{" "}
            <a href="#/terminos" target="_blank" rel="noreferrer">{tr("términos y condiciones", "termos e condições", "terms and conditions")}</a>.
          </p>
          <p className="hint">{tr("Tienes hasta el", "Você tem até", "You have until")} {new Date(prize.expiresAt * 1000).toLocaleDateString(locale(), { day: "numeric", month: "long" })}.</p>
        </Card>
      </>
    );
  }

  if (!account) {
    return (
      <>
        <h1 className="page-title">{tr("Mi premio", "Meu prêmio", "My prize")}</h1>
        <p className="page-lead">{tr("Entra si ya reclamaste un premio aquí.", "Entre se você já resgatou um prêmio aqui.", "Sign in if you already claimed a prize here.")}</p>
        <Card>
          <button className="primary" disabled={Boolean(busy)} onClick={() => run(tr("Entrando…", "Entrando…", "Signing in…"), async () => setAccount(await usePasskey()))}>
            {tr("Ya tengo cuenta: entrar", "Já tenho conta: entrar", "I have an account: sign in")}
          </button>
          <p className="hint">{tr("¿Es tu primera vez? No necesitas entrar: abre el link que te envió el organizador y toca «Reclamar mi premio». Ahí se crea tu cuenta.", "É a sua primeira vez? Não precisa entrar: abra o link que o organizador enviou e toque em «Resgatar meu prêmio». É ali que sua conta é criada.", "First time? No need to sign in: open the link the organizer sent you and tap «Claim my prize». That creates your account.")}</p>
          <p className="hint">{tr("Si al entrar te piden una llave USB o un celular, este equipo no encontró una cuenta guardada. Puedes cerrar esa ventana.", "Se ao entrar pedirem uma chave USB ou um celular, este aparelho não encontrou uma conta salva. Pode fechar essa janela.", "If signing in asks for a USB key or a phone, this device found no saved account. You can close that window.")}</p>
        </Card>
      </>
    );
  }
  return <CashOut account={account} currency={currency} setCurrency={setCurrency} price={price} fee={fee} run={run} busy={busy} />;
}

type Saved = { details: string; currency?: Currency; hash?: `0x${string}`; found?: boolean; placedAt?: number };
type Transfer = { hash: string; arrived?: boolean };

type CashOutProps = { account: string; currency: Currency; setCurrency(c: Currency): void; price: bigint | null; fee: bigint | null; run: Run; busy: string };

function CashOut({ account, currency, setCurrency, price, fee: moveFee, run, busy }: CashOutProps) {
  const [balance, setBalance] = useState<bigint | null>(null);
  const [walletClient, setWalletClient] = useState<WalletClient | null>(null);
  const [inBase, setInBase] = useState(0n);
  const [stage, setStage] = useState(0);
  const [expired, setExpired] = useState(false);
  const [done, setDone] = useState("");
  // Cashing out is the winner's choice; until then they see their prize.
  const [wantCash, setWantCash] = useState(false);
  const [merchants, setMerchants] = useState<number | null>(null);
  // The most P2P.me lets this account sell in one order.
  const [limit, setLimit] = useState<bigint | null>(null);

  const connected = useCallback(() => {
    const a = wallet.getAccount();
    // thirdweb types this client against its own viem build, hence the cast.
    if (a) setWalletClient(viemAdapter.walletClient.toViem({ account: a, client, chain: baseChain }) as unknown as WalletClient);
  }, []);
  useEffect(() => {
    wallet.autoConnect({ client, chain: baseChain }).then(connected, () => {});
  }, [connected]);

  const user = walletClient?.account?.address;
  const transferKey = `aterriza-pilot-transfer-${account}`;
  const orderKey = `cash-out-${network.chain.id}-${user}`;
  const paidKey = `paid-orders-${network.chain.id}-${user}`;

  const refresh = useCallback(async () => {
    try {
      setBalance(await usdcBalance(account));
      if (user) setInBase(await baseUsdc(user));
    } catch {
      // a public node can miss a request; the next tick asks again
    }
  }, [account, user]);
  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 10_000);
    return () => clearInterval(timer);
  }, [refresh]);

  useEffect(() => {
    let current = true; // an answer for the country chosen before must not land
    const check = () => merchantsAvailable(currency).then((n) => current && setMerchants(n));
    setMerchants(null);
    check();
    const timer = setInterval(check, 30_000);
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, [currency]);

  useEffect(() => {
    let current = true;
    setLimit(null);
    if (user) getQuote({ user, currency, usdc: 0n }).then((q) => current && setLimit(q.limit), () => {});
    return () => {
      current = false;
    };
  }, [user, done, currency]);

  if (balance === null) return <p className="page-lead">{tr("Cargando tu premio…", "Carregando seu prêmio…", "Loading your prize…")}</p>;
  const transfer = load<Transfer>(transferKey);
  const order = walletClient ? load<Saved>(orderKey) : null;
  const waiting = transfer !== null && !transfer.arrived;
  // A cash-out already under way: there is nothing to choose.
  const underWay = Boolean(order) || Boolean(done) || waiting
    || (balance < 10n && (inBase > 0n || (transfer !== null && !walletClient)));
  const cashing = wantCash || underWay;
  const orders = walletClient ? load<Paid[]>(paidKey) ?? [] : [];
  const extras = (
    <>
      {walletClient && orders.length > 0 && (
        <details className="more">
          <summary>{tr("¿No llegó tu dinero?", "Seu dinheiro não chegou?", "Money didn't arrive?")}</summary>
          <div className="orders">
            <Orders walletClient={walletClient} orders={orders} run={run} busy={busy} />
          </div>
        </details>
      )}
      <MyAccount stellar={account} base={user} />
    </>
  );
  // Only what is still on Stellar pays the transfer.
  const onStellar = moveFee !== null && balance > moveFee ? balance - moveFee : 0n;
  const estimate = price && (balance < 10n || moveFee !== null) ? local(onStellar + inBase * 10n, price) : null;

  if (!cashing) {
    return (
      <>
        <Steps labels={journey()} at={1} />
        {balance >= 10n || inBase > 0n ? (
          <Home account={account} usdc={balance + inBase * 10n} estimate={estimate} currency={currency} onCurrency={setCurrency} onCash={() => setWantCash(true)} />
        ) : (
          <Card title={tr("Todavía no tienes un premio aquí", "Você ainda não tem prêmio aqui", "No prize here yet")}>
            <p>{tr("Cuando reclames uno, aparecerá en esta pantalla.", "Quando resgatar um, ele aparece nesta tela.", "Once you claim one, it shows up here.")}</p>
            {!walletClient && <button className="ghost" onClick={() => setWantCash(true)}>{tr("Ya empecé un cambio", "Já comecei uma troca", "I already started an exchange")}</button>}
          </Card>
        )}
        {extras}
      </>
    );
  }

  const back = !underWay && !busy && (
    <button type="button" className="back" onClick={() => setWantCash(false)}>{tr("← Volver a mi premio", "← Voltar ao meu prêmio", "← Back to my prize")}</button>
  );

  if (!walletClient) {
    return (
      <>
        <Steps labels={journey()} at={2} />
        {back}
        <Email run={run} busy={busy} onDone={connected} />
        <MyAccount stellar={account} />
      </>
    );
  }

  /** Stellar -> the winner's own Base wallet. Two passkey confirmations. */
  async function send() {
    const amount = balance! - (balance! % 10n); // CCTP carries six decimals
    const fee = await transferFee(amount);
    if (amount <= fee) throw new Error("El monto no alcanza para el envío.");
    const messenger = deployment!.tokenMessenger;
    if ((await allowance(account, messenger)) < amount) {
      setStage(0);
      await sendWithPasskey(deployment!.token, "approve", {
        from: account, spender: messenger, amount, expiration_ledger: (await latestLedger()) + 720,
      });
    }
    const recipient = Buffer.alloc(32);
    recipient.set(Buffer.from(user!.slice(2), "hex"), 12);
    setStage(0);
    const hash = await sendWithPasskey(messenger, "deposit_for_burn_with_hook", {
      caller: account,
      amount,
      destination_domain: BASE_DOMAIN,
      mint_recipient: recipient,
      burn_token: deployment!.token,
      destination_caller: Buffer.alloc(32),
      max_fee: fee,
      min_finality_threshold: 2000,
      hook_data: Buffer.from("cctp-forward".padEnd(32, "\0")),
    });
    localStorage.setItem(transferKey, JSON.stringify({ hash } satisfies Transfer));
  }

  async function wait() {
    const t = load<Transfer>(transferKey);
    if (!t || t.arrived) return;
    setStage(1);
    for (let i = 0; i < 180; i++) {
      const state = await arrival(t.hash).catch(() => ({ baseTx: undefined, failed: false }));
      if (state.failed) throw new Error(`El envío no se completó. Guarda este código y avisa al organizador: ${t.hash}`);
      if (state.baseTx && (await baseUsdc(user!).catch(() => 0n)) > 0n) {
        localStorage.setItem(transferKey, JSON.stringify({ ...t, arrived: true }));
        return;
      }
      await sleep(5000);
    }
    throw new Error("Sigue en camino. Vuelve en un rato y toca «Continuar».");
  }

  /** Asks the relayer for gas when the Base wallet has none. */
  async function ensureGas() {
    if ((await base.getBalance({ address: user! })) >= MIN_GAS) return;
    const res = await fetch(`${RELAYER_URL}/gas`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ account }),
    }).catch(at("relayer"));
    if (!res.ok) {
      const why = (await res.json().catch(() => ({}))).error ?? String(res.status);
      const { code, title, hint } = explain(Object.assign(new Error(why), { where: "relayer" }));
      throw fail(code, title, hint, `${why} · Wallet en Base: ${user}`);
    }
    for (let i = 0; i < 20 && (await base.getBalance({ address: user! })) < MIN_GAS; i++) await sleep(1500);
  }

  /** P2P.me's sale, saved as soon as it is sent so it can be finished later. */
  async function follow(details: string, start: (callbacks: any) => Promise<{ orderId: bigint; userGets: bigint }>, saved: Saved = { details }) {
    let current = saved;
    const save = (news: Partial<Saved>) => {
      current = { ...current, ...news };
      localStorage.setItem(orderKey, JSON.stringify(current));
    };
    try {
      const { orderId, userGets } = await start({
        walletClient,
        payoutDetails: details,
        onSent: (h: `0x${string}`) => save({ hash: h, placedAt: current.placedAt ?? Date.now() }),
        onStatus: (s: string) => {
          save({ found: true });
          setExpired(s === "expired");
          setStage(s === "paid" || s === "completed" ? 3 : 2);
        },
      });
      const paid: Paid = { orderId: orderId.toString(), placedAt: current.placedAt ?? Date.now() };
      localStorage.setItem(paidKey, JSON.stringify([...(load<Paid[]>(paidKey) ?? []), paid]));
      localStorage.removeItem(orderKey);
      setDone((Number(userGets) / 1e6).toFixed(2));
    } catch (e) {
      if (["Order cancelled", "Order expired", "No order was placed"].includes((e as Error).message)) localStorage.removeItem(orderKey);
      throw e;
    }
  }

  /** `wanted`: the part to sell now; without it, as much as one order allows. */
  async function everything(values: string[], wanted?: bigint) {
    setDone("");
    setStage(balance! >= 10n ? 0 : 1);
    const details = payoutDetails(currency, values); // fails early on bad details
    try {
      if (balance! >= 10n) await send();
      await wait();
      await ensureGas();
      setStage(2);
      const have = await baseUsdc(user!);
      const { limit: perOrder } = await getQuote({ user: user!, currency, usdc: 0n });
      if (perOrder === 0n) {
        throw fail(
          "M-11",
          tr("P2P.me no te permite vender en este momento.", "A P2P.me não permite que você venda agora.", "P2P.me won't let you sell right now."),
          tr("Tu dinero sigue en tu cuenta. Vuelve mañana o escribe a soporte de P2P.me.", "Seu dinheiro continua na sua conta. Volte amanhã ou fale com o suporte da P2P.me.", "Your money is still in your account. Come back tomorrow or contact P2P.me support."),
        );
      }
      const amount = choosePart(have, perOrder, wanted);
      const quote = await getQuote({ user: user!, currency, usdc: amount });
      // A small-order fee comes on top, so leave room for it.
      const usdc = amount - quote.fee;
      const final = quote.fee > 0n ? await getQuote({ user: user!, currency, usdc }) : quote;
      await navigator.locks.request(orderKey, () =>
        follow(details, (c) => cashOut({ ...c, currency, usdc, userGets: final.userGets }), { details, currency }),
      );
    } finally {
      refresh();
    }
  }

  const resume = () =>
    run(tr("Continuando…", "Continuando…", "Continuing…"), async () => {
      setStage(2);
      await ensureGas();
      await navigator.locks.request(orderKey, () => follow(order!.details, (c) => finishCashOut({ ...c, hash: order!.hash! }), order!));
    });

  const pending = balance >= 10n || inBase > 0n || waiting;

  let body;
  if (done) {
    body = (
      <Card tone="lime">
        <div className="success">
          <div className="tick">✓</div>
          <h2>{tr("¡Listo!", "Pronto!", "Done!")}</h2>
          <p className="amount">{symbol(currency)} {done}</p>
          <p>{tr(`El pago fue a ${countryInfo(currency).to}. Revisa tu app.`, `O pagamento foi para ${countryInfo(currency).to}. Confira seu app.`, `The payment went to ${countryInfo(currency).to}. Check your app.`)}</p>
          <SaleReceipt amount={`${symbol(currency)} ${done}`} order={orders.at(-1)} />
          {pending && price && (
            <>
              <p>{tr(`Te quedan ≈ ${symbol(currency)} ${estimate} por cambiar.`, `Faltam ≈ ${symbol(currency)} ${estimate} para trocar.`, `≈ ${symbol(currency)} ${estimate} left to exchange.`)}</p>
              <button className="primary" onClick={() => setDone("")}>{tr("Cambiar otra parte", "Trocar outra parte", "Exchange another part")} <span aria-hidden>↘</span></button>
            </>
          )}
        </div>
      </Card>
    );
  } else if (busy && (pending || order)) {
    body = (
      <Card title={tr("Cambiando tu premio", "Trocando seu prêmio", "Exchanging your prize")}>
        {expired && <p className="warn">{tr("No te pagaron a tiempo. Tu dinero está volviendo a tu cuenta.", "Não pagaram a tempo. Seu dinheiro está voltando para a sua conta.", "You weren't paid in time. Your money is coming back to your account.")}</p>}
        <Timeline labels={stages(order?.currency ?? currency)} at={stage} />
        <p className="hint">{tr("No cierres esta pantalla. El depósito puede tardar hasta 10 minutos.", "Não feche esta tela. O depósito pode levar até 10 minutos.", "Don't close this screen. The deposit can take up to 10 minutes.")}</p>
      </Card>
    );
  } else if (order) {
    body = (
      <Card title={tr("Tienes un cambio sin terminar", "Você tem uma troca não concluída", "You have an unfinished exchange")}>
        <p>{tr("Seguimos desde donde quedó.", "Continuamos de onde parou.", "We pick up where it stopped.")}</p>
        <button className="primary" onClick={resume}>{tr("Continuar", "Continuar", "Continue")} <span aria-hidden>↘</span></button>
        {!order.found && (
          <button className="ghost" onClick={() => { localStorage.removeItem(orderKey); refresh(); }}>{tr("Empezar de nuevo", "Começar de novo", "Start over")}</button>
        )}
      </Card>
    );
  } else if (pending) {
    const total = estimate === null ? null : onStellar / 10n + inBase;
    body = <Payout key={currency} currency={currency} onCurrency={setCurrency} total={total} limit={limit} price={price} waiting={waiting} merchants={merchants} go={(values, part) => run(tr("Cambiando tu premio…", "Trocando seu prêmio…", "Exchanging your prize…"), () => everything(values, part))} />;
  } else {
    body = (
      <Card title={tr("No tienes premios por cambiar", "Não há prêmios para trocar", "Nothing to exchange")}>
        <p>{tr("Cuando reclames un premio, aparecerá aquí.", "Quando resgatar um prêmio, ele aparece aqui.", "Once you claim a prize, it shows up here.")}</p>
      </Card>
    );
  }

  return (
    <>
      <Steps labels={journey()} at={done ? 3 : 2} />
      {back}
      {body}
      {extras}
    </>
  );
}

/** The prize, its public proof, and what to do with it. */
type HomeProps = { account: string; usdc: bigint; estimate: string | null; currency: Currency; onCurrency(c: Currency): void; onCash(): void };

function Home({ account, usdc, estimate, currency, onCurrency, onCash }: HomeProps) {
  const [kept, setKept] = useState(false);
  const receipt = load<string>(receiptKey(account));
  const [party] = useState(() => sessionStorage.getItem(CELEBRATE) !== null);
  useEffect(() => sessionStorage.removeItem(CELEBRATE), []);
  return (
    <>
      {party && <Confetti />}
      <Card tone="lime">
        <div className="success">
          <div className="tick">✓</div>
          <h2>{tr("¡Ya es tuyo!", "Já é seu!", "It's yours!")}</h2>
          <p className="amount">{stellarCents(usdc)} USDC</p>
          <p>{estimate ? tr(`≈ ${symbol(currency)} ${estimate} en tu moneda. `, `≈ ${symbol(currency)} ${estimate} na sua moeda. `, `≈ ${symbol(currency)} ${estimate} in your currency. `) : ""}{tr("USDC es un dólar digital.", "USDC é um dólar digital.", "USDC is a digital dollar.")}</p>
          <p className="hint">{tr("Cualquiera puede verificarlo, pero solo tu huella o tu rostro puede moverlo.", "Qualquer pessoa pode conferir, mas só sua digital ou rosto pode movê-lo.", "Anyone can verify it, but only your fingerprint or face can move it.")}</p>
          <a
            className="ghost"
            target="_blank"
            rel="noreferrer"
            href={receipt ? `https://stellar.expert/explorer/public/tx/${receipt}` : `https://stellar.expert/explorer/public/contract/${account}`}
          >
            {receipt ? tr("Ver mi comprobante", "Ver meu comprovante", "See my receipt") : tr("Ver mi cuenta en la red", "Ver minha conta na rede", "See my account on-chain")} ↗
          </a>
        </div>
      </Card>
      <Card title={tr("¿Qué quieres hacer?", "O que você quer fazer?", "What would you like to do?")}>
        <CountryPicker currency={currency} onChange={onCurrency} />
        <div className="choices">
          <button type="button" className={kept ? "on" : ""} aria-pressed={kept} onClick={() => setKept(true)}>
            <strong>{tr("Guardarlo", "Guardar", "Keep it")}</strong>
            <small>{tr("Se queda en tu cuenta", "Fica na sua conta", "It stays in your account")}</small>
          </button>
          <button type="button" onClick={onCash}>
            <strong>{tr(`Pasar a ${countryInfo(currency).money}`, `Trocar por ${countryInfo(currency).money}`, `Turn into ${countryInfo(currency).money}`)}</strong>
            <small>{tr(`A ${countryInfo(currency).to}, todo o una parte`, `Para ${countryInfo(currency).to}, tudo ou uma parte`, `To ${countryInfo(currency).to}, all or part`)}</small>
          </button>
        </div>
        {kept && (
          <div className="info">
            <p>{tr("Listo, no tienes que hacer nada más. Para volver, abre este sitio y entra con tu huella o rostro.", "Pronto, não precisa fazer mais nada. Para voltar, abra este site e entre com digital ou rosto.", "Done, nothing else to do. To come back, open this site and sign in with fingerprint or face.")}</p>
            <Copy text={`${location.origin}${location.pathname}#/premio`} label={tr("Copiar el enlace", "Copiar o link", "Copy the link")} />
            <p>{tr("Es un piloto sin auditoría: úsalo para montos pequeños.", "É um piloto sem auditoria: use para valores pequenos.", "This pilot is unaudited: use it for small amounts.")}</p>
          </div>
        )}
      </Card>
    </>
  );
}

function Confetti() {
  return (
    <div className="confetti" aria-hidden="true">
      {Array.from({ length: 36 }, (_, i) => (
        <i key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i % 9) * 0.12}s`, animationDuration: `${2.2 + (i % 5) * 0.3}s` }} />
      ))}
    </div>
  );
}

function CountryPicker({ currency, onChange }: { currency: Currency; onChange(c: Currency): void }) {
  return (
    <label className="country">
      {tr("¿Dónde quieres cobrar?", "Onde você quer receber?", "Where do you want to be paid?")}
      <select value={currency} onChange={(e) => onChange(e.target.value as Currency)}>
        {currencies.map((code) => {
          const c = countryInfo(code);
          return <option key={code} value={code}>{c.flag} {c.name} ({c.money})</option>;
        })}
      </select>
    </label>
  );
}

/** What was paid and when, without the phone number or any address. */
function SaleReceipt({ amount, order }: { amount: string; order?: Paid }) {
  const [copied, setCopied] = useState(false);
  const date = new Date(order?.placedAt ?? Date.now()).toLocaleDateString(locale(), { day: "numeric", month: "long", year: "numeric" });
  const number = order ? ` (${tr("orden", "ordem", "order")} P2P.me ${order.orderId})` : "";
  const text = tr(
    `Cambié mi premio por ${amount} con Aterriza el ${date}${number}. ${location.origin}`,
    `Troquei meu prêmio por ${amount} com o Aterriza em ${date}${number}. ${location.origin}`,
    `I turned my prize into ${amount} with Aterriza on ${date}${number}. ${location.origin}`,
  );
  const share = async () => {
    if (navigator.share) {
      await navigator.share({ text }).catch(() => {}); // closing the sheet is not an error
      return;
    }
    await navigator.clipboard.writeText(text).then(() => setCopied(true), () => {});
  };
  return (
    <>
      <dl className="receipt">
        <dt>{tr("Fecha", "Data", "Date")}</dt>
        <dd>{date}</dd>
        {order && (
          <>
            <dt>{tr("Orden P2P.me", "Ordem P2P.me", "P2P.me order")}</dt>
            <dd>{order.orderId}</dd>
          </>
        )}
      </dl>
      <button type="button" className="ghost" onClick={share}>{copied ? tr("¡Copiado!", "Copiado!", "Copied!") : tr("Compartir comprobante", "Compartilhar comprovante", "Share receipt")}</button>
    </>
  );
}

/** For support and for the curious: where the money can be checked. */
function MyAccount({ stellar, base }: { stellar: string; base?: string }) {
  const rows = [
    { network: "Stellar", address: stellar, url: `https://stellar.expert/explorer/public/contract/${stellar}` },
    ...(base ? [{ network: "Base", address: base, url: `https://basescan.org/address/${base}` }] : []),
  ];
  return (
    <details className="more my-account">
      <summary>{tr("Ver mi cuenta", "Ver minha conta", "See my account")}</summary>
      <ul>
        {rows.map((r) => (
          <li key={r.network}>
            <strong>{r.network}</strong>
            <code>{r.address.slice(0, 4)}…{r.address.slice(-4)}</code>
            <Copy text={r.address} label={tr("Copiar", "Copiar", "Copy")} />
            <a href={r.url} target="_blank" rel="noreferrer">{tr("Ver", "Ver", "View")} ↗</a>
          </li>
        ))}
      </ul>
      {!base && <p>{tr("La cuenta en Base aparece después de confirmar tu correo.", "A conta na Base aparece depois de confirmar seu e-mail.", "The Base account appears after you confirm your email.")}</p>}
    </details>
  );
}

function Payout({ currency, onCurrency, total, limit, price, waiting, merchants, go }: {
  currency: Currency; onCurrency(c: Currency): void;
  total: bigint | null; limit: bigint | null; price: bigint | null; waiting: boolean; merchants: number | null;
  go(values: string[], part?: bigint): void;
}) {
  const country = countryInfo(currency);
  const sign = symbol(currency);
  const [typedValues, setValues] = useState<string[]>([]);
  // Money sent to a wrong number does not come back: show it large before selling.
  const [confirming, setConfirming] = useState(false);
  // Empty means "as much as possible".
  const [text, setText] = useState("");
  const payout = checkPayout(currency, typedValues);

  const ready = total !== null && total > 0n && limit !== null && limit > 0n && price !== null;
  // local() takes Stellar units (7 decimals); Base amounts have 6.
  const inLocal = (usdc: bigint) => local(usdc * 10n, price!);
  const range = ready ? partRange(total, limit) : null;
  const badAmount = text !== "" && !/^\d+([.,]\d{1,2})?$/.test(text);
  const typed = text && !badAmount && ready ? BigInt(Math.round(Number(text.replace(",", ".")) * 1e6)) * 1_000_000n / price : undefined;
  // A cent of tolerance, so typing the shown maximum or minimum is accepted.
  const cent = price ? 10_000_000_000n / price : 0n;
  const outside = range && typed !== undefined && (typed > range.most + cent || typed < range.least - cent);
  const part = ready ? choosePart(total, limit, typed !== undefined && typed >= range!.most - cent ? undefined : typed) : undefined;
  const split = ready && partsLeft(total, limit) > 1;

  const missing =
    merchants === 0 ? tr("Espera a que haya alguien disponible.", "Espere haver alguém disponível.", "Wait until someone is available.")
      : badAmount ? tr(`Escribe el monto en ${country.money}, solo números.`, `Digite o valor em ${country.money}, só números.`, `Type the amount in ${country.money}, numbers only.`)
        : outside ? tr(`Ahora puedes cambiar entre ${sign} ${inLocal(range!.least)} y ${sign} ${inLocal(range!.most)}.`, `Agora você pode trocar entre ${sign} ${inLocal(range!.least)} e ${sign} ${inLocal(range!.most)}.`, `Right now you can exchange between ${sign} ${inLocal(range!.least)} and ${sign} ${inLocal(range!.most)}.`)
          : payout.wrong ? tr(`Revisa este dato: ${payout.wrong}.`, `Confira este dado: ${payout.wrong}.`, `Check this field: ${payout.wrong}.`)
            : "";
  const sell = () => {
    setConfirming(false);
    go(payout.values, part !== undefined && part < total! ? part : undefined);
  };
  if (confirming && ready && part !== undefined) {
    return (
      <Card title={tr("Revisa antes de cambiar", "Confira antes de trocar", "Check before exchanging")}>
        <p className="confirm-label">{tr("Recibirás aprox.", "Você receberá aprox.", "You'll receive about")}</p>
        <p className="amount">{sign} {inLocal(part)}</p>
        <p className="confirm-label">{tr("en", "em", "to")} {country.to}</p>
        {country.fields.map((f, i) => (
          <p key={f.label} className="confirm-value">
            {country.fields.length > 1 && <small>{f.label}</small>}
            {payout.values[i]}
          </p>
        ))}
        <p className="info">{tr("Si algún dato está mal, el dinero le llega a otra persona y no se puede devolver desde aquí.", "Se algum dado estiver errado, o dinheiro vai para outra pessoa e não dá para devolver por aqui.", "If anything is wrong, the money reaches someone else and can't be returned from here.")}</p>
        <button className="primary" disabled={Boolean(missing)} onClick={sell}>{tr("Sí, son mis datos", "Sim, são meus dados", "Yes, these are mine")} <span aria-hidden>↘</span></button>
        <button className="ghost" onClick={() => setConfirming(false)}>{tr("Corregir", "Corrigir", "Edit")}</button>
        {missing && <p className="hint">{missing}</p>}
      </Card>
    );
  }
  return (
    <Card title={tr(`Cambia tu premio por ${country.money}`, `Troque seu prêmio por ${country.money}`, `Turn your prize into ${country.money}`)}>
      <CountryPicker currency={currency} onChange={onCurrency} />
      <p className="amount">{total !== null && total > 0n && price ? `≈ ${sign} ${local(total * 10n, price)}` : tr("En camino", "A caminho", "On its way")}</p>
      {waiting && <p className="hint">{tr("Tu premio todavía está viajando. Puedes continuar.", "Seu prêmio ainda está viajando. Pode continuar.", "Your prize is still travelling. You can continue.")}</p>}
      {split && (
        <p className="info">
          {tr(
            `P2P.me permite hasta ≈ ${sign} ${inLocal(limit)} por venta, así que lo cambias en partes (mínimo ${partsLeft(total, limit)}). Lo que no cambies ahora se queda en tu cuenta.`,
            `A P2P.me permite até ≈ ${sign} ${inLocal(limit)} por venda, então você troca em partes (no mínimo ${partsLeft(total, limit)}). O que não trocar agora fica na sua conta.`,
            `P2P.me allows up to ≈ ${sign} ${inLocal(limit)} per sale, so you exchange it in parts (at least ${partsLeft(total, limit)}). What you don't exchange now stays in your account.`,
          )}
        </p>
      )}
      {ready && range!.least < range!.most && (
        <label>
          {tr("¿Cuánto cambias ahora?", "Quanto você troca agora?", "How much do you exchange now?")} ({sign})
          <span className="with-chip">
            <input inputMode="decimal" placeholder={tr(`Máximo ${inLocal(range!.most)}`, `Máximo ${inLocal(range!.most)}`, `Maximum ${inLocal(range!.most)}`)} value={text} onChange={(e) => setText(e.target.value.trim())} />
            <button type="button" className="chip" onClick={() => setText("")}>{tr("Máximo", "Máximo", "Max")}</button>
          </span>
        </label>
      )}
      {country.fields.map((f, i) => (
        <label key={f.label}>
          {f.label}
          <input
            inputMode={"numeric" in f ? "numeric" : "text"}
            autoCapitalize="off"
            placeholder={f.example}
            value={typedValues[i] ?? ""}
            onChange={(e) => setValues((v) => Object.assign([...v], { [i]: e.target.value }))}
          />
        </label>
      ))}
      {merchants !== null && (
        <p className={`status-chip ${merchants === 0 ? "off" : ""}`}>
          {merchants === 0 ? tr("Nadie disponible ahora. Tu premio está seguro.", "Ninguém disponível agora. Seu prêmio está seguro.", "Nobody available right now. Your prize is safe.") : tr("Hay quien te pague ahora", "Há quem pague agora", "Someone can pay you now")}
        </p>
      )}
      <button className="primary" disabled={Boolean(missing)} onClick={() => setConfirming(true)}>
        {split && part
          ? tr(`Cambiar ${sign} ${inLocal(part)}`, `Trocar ${sign} ${inLocal(part)}`, `Exchange ${sign} ${inLocal(part)}`)
          : tr(`Cambiar a ${country.money}`, `Trocar por ${country.money}`, `Exchange to ${country.money}`)} <span aria-hidden>↘</span>
      </button>
      {missing && <p className="hint">{missing}</p>}
      <p className="hint">{tr("Una persona de la red P2P.me te deposita. El monto final puede variar un poco.", "Uma pessoa da rede P2P.me faz o depósito. O valor final pode variar um pouco.", "A person on the P2P.me network pays you. The final amount may vary a little.")}</p>
    </Card>
  );
}

function Email({ run, busy, onDone }: { run: Run; busy: string; onDone(): void }) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const submit = () =>
    run(sent ? tr("Entrando…", "Entrando…", "Signing in…") : tr("Enviando código…", "Enviando código…", "Sending code…"), async () => {
      if (!sent) {
        await preAuthenticate({ client, strategy: "email", email }).catch(at("correo"));
        setSent(true);
        return;
      }
      await wallet.connect({ client, chain: baseChain, strategy: "email", email, verificationCode: code }).catch(at("correo"));
      onDone();
    });
  return (
    <>
      <Card title={tr("Confirma tu correo", "Confirme seu e-mail", "Confirm your email")}>
        <p>{tr("Es el último paso antes de cambiar a tu moneda, y solo se hace la primera vez.", "É o último passo antes de trocar para a sua moeda, e só na primeira vez.", "The last step before exchanging, only the first time.")}</p>
        <label>
          {tr("Correo", "E-mail", "Email")}
          <input type="email" autoComplete="email" value={email} onChange={(e) => { setEmail(e.target.value.trim()); setSent(false); }} />
        </label>
        {sent && (
          <label>
            {tr("Código que llegó a tu correo", "Código que chegou no seu e-mail", "Code sent to your email")}
            <input inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value.trim())} />
          </label>
        )}
        <button className="primary" disabled={Boolean(busy) || !email || (sent && !code)} onClick={submit}>
          {sent ? tr("Entrar", "Entrar", "Sign in") : tr("Enviarme el código", "Enviar o código", "Send me the code")} <span aria-hidden>↘</span>
        </button>
        {sent && <p className="hint">{tr("Revisa también la carpeta de spam.", "Confira também a pasta de spam.", "Check your spam folder too.")}</p>}
      </Card>
    </>
  );
}
