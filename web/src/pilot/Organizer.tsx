// The organizer locks the prizes with one wallet signature and gets one link per winner.
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Address, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { parseUnits } from "viem";
import { call, stellarBalances, transferFee } from "../p2p-test/stellar";
import { wallets, type Wallet } from "./wallets";
import { at, fail } from "./errors";
import { getAccess, type Access } from "./access";
import { AdminPanel, RequestAccess } from "./AccessCards";
import { claimKey, claimPath, newSecret } from "./short-link";
import { Card, Copy, type Run } from "./ui";
import { MAX_USDC, deployment, getPrize, stellarUsdc } from "./chain";
import { locale, tr } from "./lang";

interface Batch {
  createdAt: number;
  expiresAt: number;
  amount: string;
  prize: string;
  /** Link secrets. Saved before sending, so a slow confirmation cannot lose them. */
  seeds: string[];
  hash?: string;
  ids?: number[];
  /** Per person, in Stellar units. */
  fee: string;
  feePaid?: boolean;
}

const STORE = "aterriza-pilot-batches";
const load = (): Batch[] => JSON.parse(localStorage.getItem(STORE) ?? "[]");
const link = (seed: string, id: number) => `${location.origin}${location.pathname}${claimPath(deployment!.prize, id, seed)}`;

/** The prize carries Circle's transfer cost, so the winner receives the amount you typed. */
async function withTransfer(amount: bigint): Promise<bigint> {
  const fee = await transferFee(amount);
  const step = 10_000n; // 0.001 USDC
  return ((amount + (fee * 11n) / 10n + step - 1n) / step) * step;
}

export function Organizer({ run, busy }: { run: Run; busy: string }) {
  const [account, setAccount] = useState("");
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [balance, setBalance] = useState("");
  const [access, setAccess] = useState<Access | null>(null);
  const [amount, setAmount] = useState("1");
  const [count, setCount] = useState("1");
  const [fee, setFee] = useState("0.25");
  const [days, setDays] = useState("7");
  const [quote, setQuote] = useState<{ prize: bigint; fee: bigint; n: number } | null>(null);
  const [batches, setBatches] = useState(load);

  const save = (next: Batch[]) => {
    localStorage.setItem(STORE, JSON.stringify(next));
    setBatches(next);
  };
  const patch = (createdAt: number, news: Partial<Batch>) => save(load().map((b) => (b.createdAt === createdAt ? { ...b, ...news } : b)));

  // What happened to each prize: unclaimed, claimed or taken back.
  const [status, setStatus] = useState<Record<number, string>>({});
  const ids = batches.flatMap((b) => b.ids ?? []).join();
  useEffect(() => {
    if (!ids) return;
    const check = () =>
      ids.split(",").map(Number).forEach((id) =>
        getPrize(deployment!.prize, id).then((p) => setStatus((s) => ({ ...s, [id]: p.status })), () => {}),
      );
    check();
    const timer = setInterval(check, 20_000);
    return () => clearInterval(timer);
  }, [ids]);

  const number = /^\d+(\.\d{1,6})?$/;
  const n = Number(count);
  const total = quote ? (quote.prize + quote.fee) * BigInt(quote.n) : 0n;
  const enough = Number(balance) >= Number(stellarUsdc(total));
  const chargesFee = quote !== null && quote.fee > 0n && account !== deployment!.operator;

  const connect = (chosen: Wallet) =>
    run(tr(`Conectando ${chosen.name}…`, `Conectando ${chosen.name}…`, `Connecting ${chosen.name}…`), async () => {
      const address = await chosen.connect();
      setBalance((await stellarBalances(address).catch(at("billetera"))).usdc);
      setWallet(chosen);
      setAccount(address);
      setAccess(await getAccess(address));
    });
  const disconnect = () => {
    setWallet(null);
    setAccount("");
    setAccess(null);
    setQuote(null);
  };
  const change = (set: (v: string) => void) => (e: { target: { value: string } }) => {
    set(e.target.value.trim());
    setQuote(null);
  };
  const missing =
    !number.test(amount) || !(Number(amount) >= 0.5) || Number(amount) > MAX_USDC ? tr(`Cada premio: entre 0.5 y ${MAX_USDC} USDC.`, `Cada prêmio: entre 0.5 e ${MAX_USDC} USDC.`, `Each prize: from 0.5 to ${MAX_USDC} USDC.`)
      : !Number.isInteger(n) || n < 1 || n > 20 ? tr("Personas: de 1 a 20.", "Pessoas: de 1 a 20.", "People: 1 to 20.")
        : !number.test(fee) || Number(fee) > 1 ? tr("Cargo por persona: hasta 1 USDC.", "Taxa por pessoa: até 1 USDC.", "Fee per person: up to 1 USDC.")
          : !(Number(days) >= 1 && Number(days) <= 60) ? tr("Días para reclamar: de 1 a 60.", "Dias para resgatar: de 1 a 60.", "Days to claim: 1 to 60.")
            : "";

  const create = async () => {
    // Prizes of an organizer the service doesn't cover could not be claimed: check before locking money.
    const current = await getAccess(account);
    setAccess(current);
    if (!current.allowed) {
      throw fail("P-11", tr("Tu billetera no está aprobada para organizar.", "Sua carteira não está aprovada para organizar.", "Your wallet isn't approved to organize."), tr("Pide acceso antes de crear premios. No se movió dinero.", "Peça acesso antes de criar prêmios. Nenhum dinheiro foi movido.", "Ask for access before creating prizes. No money moved."));
    }
    const secrets = Array.from({ length: quote!.n }, newSecret);
    const keys = secrets.map(claimKey);
    const batch: Batch = {
      createdAt: Date.now(),
      expiresAt: Math.floor(Date.now() / 1000) + Number(days) * 86_400,
      amount,
      prize: quote!.prize.toString(),
      fee: quote!.fee.toString(),
      seeds: secrets,
    };
    save([batch, ...load()]);
    const { value } = await call(
      account,
      deployment!.prize,
      "create_batch",
      [
        new Address(account).toScVal(),
        new Address(deployment!.token).toScVal(),
        nativeToScVal(quote!.prize, { type: "i128" }),
        xdr.ScVal.scvVec(keys.map((k) => xdr.ScVal.scvBytes(k.rawPublicKey()))),
        nativeToScVal(batch.expiresAt, { type: "u64" }),
      ],
      (hash) => patch(batch.createdAt, { hash }),
      wallet!.sign,
    ).catch(at("billetera"));
    patch(batch.createdAt, { ids: (value as number[]).map(Number) });
    if (chargesFee) await payFee(batch.createdAt, quote!.fee * BigInt(quote!.n));
    setQuote(null);
    setBalance((await stellarBalances(account)).usdc);
  };

  const payFee = async (createdAt: number, units: bigint) => {
    await call(account, deployment!.token, "transfer", [
      new Address(account).toScVal(),
      new Address(deployment!.operator).toScVal(),
      nativeToScVal(units, { type: "i128" }),
    ], undefined, wallet!.sign).catch(at("billetera"));
    patch(createdAt, { feePaid: true });
  };

  return (
    <>
      <h1 className="page-title">{tr("Reparte premios", "Distribua prêmios", "Hand out prizes")}</h1>
      <p className="page-lead">{tr("Bloquea el dinero una vez y envía un link a cada ganador.", "Trave o dinheiro uma vez e envie um link a cada vencedor.", "Lock the money once and send each winner a link.")}</p>

      {!account ? (
        <Card title={tr("Elige tu billetera", "Escolha sua carteira", "Pick your wallet")}>
          <p>{tr("Se usa en mainnet: necesita USDC para los premios y un poco de XLM.", "Funciona na mainnet: precisa de USDC para os prêmios e um pouco de XLM.", "This is mainnet: it needs USDC for the prizes and a little XLM.")}</p>
          <div className="wallets">
            {wallets.map((w) => (
              <button key={w.id} disabled={Boolean(busy)} onClick={() => connect(w)}>
                <strong>{w.name}</strong>
                <small>{tr(...w.note)}</small>
              </button>
            ))}
          </div>
          <p className="hint">{tr("El ganador no necesita ninguna: entra con su huella o rostro.", "O vencedor não precisa de nenhuma: entra com a digital ou o rosto.", "Winners need none: they sign in with fingerprint or face.")}</p>
        </Card>
      ) : (
        <>
        <Card title={tr("Tu billetera", "Sua carteira", "Your wallet")}>
          <p className="account">
            <span className="dot" /> {wallet!.name} · {account.slice(0, 6)}…{account.slice(-6)} · <strong>{balance} USDC</strong>
          </p>
          <p className="switch">
            <button className="link" disabled={Boolean(busy)} onClick={disconnect}>{tr("Cambiar de billetera", "Trocar de carteira", "Change wallet")}</button>
          </p>
          {!access && (
            <button className="ghost" disabled={Boolean(busy)} onClick={() => run(tr("Revisando tu acceso…", "Verificando seu acesso…", "Checking your access…"), async () => setAccess(await getAccess(account)))}>
              {tr("Revisar mi acceso", "Verificar meu acesso", "Check my access")}
            </button>
          )}
        </Card>
        {access?.admin && <AdminPanel wallet={wallet!} account={account} run={run} busy={busy} />}
        {access && !access.allowed && <RequestAccess wallet={wallet!} account={account} run={run} busy={busy} access={access} onChange={setAccess} />}
        {access?.allowed && (
        <Card title={tr("Nuevos premios", "Novos prêmios", "New prizes")}>
          {Number(balance) === 0 && (
            <p className="warn">{tr("Esta cuenta no tiene USDC en Stellar. Si es nueva, envíale XLM, activa el activo USDC (trustline) y luego USDC.", "Esta conta não tem USDC na Stellar. Se for nova, envie XLM, ative o ativo USDC (trustline) e depois envie USDC.", "This account has no USDC on Stellar. If it's new, send it XLM, add the USDC asset (trustline), then USDC.")}</p>
          )}
          <div className="row2">
            <label>{tr("USDC por persona", "USDC por pessoa", "USDC per person")}<input inputMode="decimal" value={amount} onChange={change(setAmount)} /></label>
            <label>{tr("Personas", "Pessoas", "People")}<input inputMode="numeric" value={count} onChange={change(setCount)} /></label>
            <label>{tr("Cargo de red por persona", "Taxa de rede por pessoa", "Network fee per person")}<input inputMode="decimal" value={fee} onChange={change(setFee)} /></label>
            <label>{tr("Días para reclamar", "Dias para resgatar", "Days to claim")}<input inputMode="numeric" value={days} onChange={change(setDays)} /></label>
          </div>
          <p className="hint">{tr("El cargo cubre las comisiones de cada ganador, que no paga nada.", "A taxa cobre os custos de cada vencedor, que não paga nada.", "The fee covers each winner's costs, so they pay nothing.")}</p>
          {!quote ? (
            <>
              <button
                className="primary"
                disabled={Boolean(busy) || Boolean(missing)}
                onClick={() => run(tr("Calculando…", "Calculando…", "Calculating…"), async () => setQuote({ prize: await withTransfer(parseUnits(amount, 7)), fee: parseUnits(fee, 7), n }))}
              >
                {tr("Ver total", "Ver total", "See total")}
              </button>
              {missing && <p className="why">{missing}</p>}
            </>
          ) : (
            <>
              <p className="hint">
                {tr("Premio por persona, con el envío incluido:", "Prêmio por pessoa, com o envio incluído:", "Prize per person, transfer included:")} {stellarUsdc(quote.prize)} USDC
                <br />
                {chargesFee
                  ? tr(`Cargos de red: ${stellarUsdc(quote.fee)} USDC por persona`, `Taxas de rede: ${stellarUsdc(quote.fee)} USDC por pessoa`, `Network fees: ${stellarUsdc(quote.fee)} USDC per person`)
                  : tr("Sin cargo: esta billetera es la que paga las comisiones.", "Sem taxa: esta carteira é a que paga os custos.", "No fee: this wallet is the one paying the costs.")}
              </p>
              <div className="total">
                <span>Total</span>
                <strong>{stellarUsdc(chargesFee ? total : quote.prize * BigInt(quote.n))} USDC</strong>
              </div>
              <button
                className="primary"
                disabled={Boolean(busy) || !enough}
                onClick={() => run(tr(`Firma en ${wallet!.name} (${chargesFee ? "2 veces" : "1 vez"})…`, `Assine na ${wallet!.name} (${chargesFee ? "2 vezes" : "1 vez"})…`, `Sign in ${wallet!.name} (${chargesFee ? "twice" : "once"})…`), create)}
              >
                {enough ? tr("Crear premios", "Criar prêmios", "Create prizes") : tr("No tienes suficiente USDC", "USDC insuficiente", "Not enough USDC")}
              </button>
            </>
          )}
        </Card>
        )}
        </>
      )}

      {batches.map((b) => (
        <Card key={b.createdAt} title={`${b.seeds.length} × ${b.amount} USDC`}>
          <p className="hint">{tr("Vence el", "Vence em", "Expires on")} {new Date(b.expiresAt * 1000).toLocaleDateString(locale(), { day: "numeric", month: "long" })}</p>
          {!b.ids ? (
            <p className="warn">
              {tr("Sin confirmar.", "Sem confirmação.", "Not confirmed.")}{" "}
              {b.hash && (
                <a href={`https://stellar.expert/explorer/public/tx/${b.hash}`} target="_blank" rel="noreferrer">
                  {tr("Revisa la transacción", "Confira a transação", "Check the transaction")}
                </a>
              )}
            </p>
          ) : (
            b.ids.map((id, i) => (
              <PrizeRow
                key={id}
                number={i + 1}
                url={link(b.seeds[i], id)}
                status={status[id]}
                recover={
                  account && status[id] === "Open" && Date.now() / 1000 >= b.expiresAt
                    ? () =>
                        run(tr("Recuperando…", "Recuperando…", "Taking back…"), async () => {
                          await call(account, deployment!.prize, "reclaim", [nativeToScVal(id, { type: "u32" })], undefined, wallet!.sign).catch(at("premio"));
                          setStatus((s) => ({ ...s, [id]: "Reclaimed" }));
                        })
                    : undefined
                }
              />
            ))
          )}
          {b.ids && !b.feePaid && BigInt(b.fee) > 0n && account && account !== deployment!.operator && (
            <button className="ghost" disabled={Boolean(busy)} onClick={() => run(tr(`Firma en ${wallet!.name}…`, `Assine na ${wallet!.name}…`, `Sign in ${wallet!.name}…`), () => payFee(b.createdAt, BigInt(b.fee) * BigInt(b.seeds.length)))}>
              {tr("Pagar cargos pendientes", "Pagar taxas pendentes", "Pay pending fees")} ({stellarUsdc(BigInt(b.fee) * BigInt(b.seeds.length))} USDC)
            </button>
          )}
        </Card>
      ))}
    </>
  );
}

const statusName = (): Record<string, string> => ({
  Open: tr("Sin reclamar", "Não resgatado", "Unclaimed"),
  Claimed: tr("Reclamado", "Resgatado", "Claimed"),
  Reclaimed: tr("Recuperado", "Recuperado", "Taken back"),
});

function PrizeRow({ number, url, status, recover }: { number: number; url: string; status?: string; recover?: () => void }) {
  const [qr, setQr] = useState("");
  return (
    <>
      <div className="linkrow">
        <span>
          {tr("Premio", "Prêmio", "Prize")} {number} {status && <em className={`tag ${status === "Claimed" ? "done" : ""}`}>{statusName()[status]}</em>}
        </span>
        {status !== "Claimed" && status !== "Reclaimed" && (
          <>
            <Copy text={url} label={tr("Copiar link", "Copiar link", "Copy link")} />
            {/* Opens the app itself: a wa.me address would send the prize's key to a web server. */}
            <a className="chip" href={`whatsapp://send?text=${encodeURIComponent(tr(`¡Ganaste un premio! Ábrelo y guárdalo con tu huella o tu rostro. El link es solo tuyo, no lo reenvíes: ${url}`, `Você ganhou um prêmio! Abra e guarde com sua digital ou seu rosto. O link é só seu, não encaminhe: ${url}`, `You won a prize! Open it and save it with your fingerprint or face. The link is only yours, don't forward it: ${url}`))}`}>
              WhatsApp
            </a>
            <button className="chip" onClick={async () => setQr(qr ? "" : await QRCode.toDataURL(url, { width: 480, margin: 2 }))}>
              {qr ? tr("Ocultar QR", "Ocultar QR", "Hide QR") : "QR"}
            </button>
          </>
        )}
        {recover && <button className="link" onClick={recover}>{tr("Recuperar", "Recuperar", "Take back")}</button>}
      </div>
      {qr && <img className="qr" src={qr} alt={tr(`Código QR del premio ${number}`, `QR code do prêmio ${number}`, `QR code for prize ${number}`)} />}
    </>
  );
}
