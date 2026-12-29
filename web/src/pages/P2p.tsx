// The winner sends their dollars to their own P2P.me account and sells there.
import { useEffect, useState } from "react";
import { BASE_EXPLORER, Transfer, arrival, parseEvm, sendToBase, sendable, transferFee, transfers } from "../cctp";
import { txUrl } from "../config";
import { parseUsdc, usdc } from "../market";
import { t } from "../i18n";
import { Session } from "../session";
import { Actions, Card } from "../ui";

export function P2pSend({ session, balance, action, done }: {
  session: Session;
  balance: bigint;
  action: Actions;
  done(): Promise<void>;
}) {
  const [text, setText] = useState("");
  const [input, setInput] = useState("");
  const [own, setOwn] = useState(false);
  const [fee, setFee] = useState<bigint | null>(null);
  const to = parseEvm(input);

  let amount: bigint | null = null;
  try {
    amount = sendable(parseUsdc(text));
  } catch {
    amount = null;
  }

  useEffect(() => {
    let live = true;
    setFee(null);
    if (amount) transferFee(amount).then((f) => live && setFee(f), () => undefined);
    return () => {
      live = false;
    };
  }, [amount]);

  const missing = !text.trim()
    ? t("Escribe cuántos dólares quieres enviar.", "Type how many dollars you want to send.")
    : amount === null || amount === 0n
      ? t("Ese monto no se entiende. Usa números, por ejemplo 2.50.", "That amount is not clear. Use numbers, for example 2.50.")
      : amount > balance
        ? t(`Solo tienes ${usdc(balance)}.`, `You only have ${usdc(balance)}.`)
        : !to
          ? t("Pega tu dirección de P2P.me completa: empieza con 0x. Si la escribiste a mano, revisa cada letra.", "Paste your full P2P.me address: it starts with 0x. If you typed it, check every letter.")
          : !own
            ? t("Marca la casilla: la dirección tiene que ser tuya.", "Tick the box: the address has to be yours.")
            : fee === null
              ? t("Calculando el costo del envío…", "Getting the transfer fee…")
              : fee >= amount
                ? t("El monto no alcanza para pagar el envío.", "The amount does not cover the transfer fee.")
                : null;

  const go = () =>
    action.run(
      t("Enviando tus dólares. Te pedirá confirmar hasta dos veces…", "Sending your dollars. You may be asked to confirm twice…"),
      async () => {
        await sendToBase(session, amount!, await transferFee(amount!), to!);
        setText("");
        await done();
      },
      t("Enviado. Llega en unos minutos.", "Sent. It arrives in a few minutes."),
    );

  return (
    <Card title={t("Enviar a mi cuenta de P2P.me", "Send to my P2P.me account")}>
      <p>{t("Tus dólares viajan a la red Base y los vendes tú en P2P.me.", "Your dollars travel to the Base network and you sell them yourself on P2P.me.")}</p>
      <p className="warn">{t("Versión de prueba: llegan a Base Sepolia, así que todavía no los verás en P2P.me.", "Test version: they arrive on Base Sepolia, so you will not see them on P2P.me yet.")}</p>
      <label>
        {t("¿Cuántos dólares?", "How many dollars?")}
        <span className="money">
          <b>US$</b>
          <input inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} placeholder="0.00" />
          <button type="button" className="chip" onClick={() => setText(usdc(balance).slice(4))}>{t("Máximo", "Max")}</button>
        </span>
      </label>
      <label>
        {t("Tu dirección de P2P.me (Base)", "Your P2P.me address (Base)")}
        <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="0x…" autoComplete="off" spellCheck={false} />
      </label>
      {to && <p className="hint">{t("Revisa que sea la tuya", "Check that it is yours")}: <strong>{to.slice(0, 8)}…{to.slice(-6)}</strong></p>}
      <label className="check">
        <input type="checkbox" checked={own} onChange={(e) => setOwn(e.target.checked)} />
        <span>{t("Es mi dirección. Sé que un envío no se puede deshacer.", "This is my address. I know a transfer cannot be undone.")}</span>
      </label>
      <div className="total">
        <span>{t("Llegan, como mínimo", "At least this arrives")}</span>
        <strong>{usdc(amount && fee !== null && fee < amount ? amount - fee - ((amount - fee) % 100_000n) : 0n)}</strong>
      </div>
      {fee !== null && <p className="hint">{t("Costo del envío, hasta", "Transfer fee, up to")} US$ {(Number(fee) / 1e7).toFixed(3)}.</p>}
      <button className="primary" disabled={action.busy !== null || missing !== null} onClick={go}>
        {t("Enviar", "Send")} <span aria-hidden>↘</span>
      </button>
      {missing && <p className="why" role="status">{missing}</p>}
    </Card>
  );
}

/** Past transfers; the pending ones are checked every ten seconds. */
export function P2pTransfers({ owner }: { owner: string }) {
  const [list, setList] = useState<Transfer[]>(() => transfers(owner));
  const [failed, setFailed] = useState<string[]>([]);

  useEffect(() => {
    const check = async () => {
      for (const item of transfers(owner).filter((x) => !x.baseTx)) {
        const state = await arrival(owner, item.hash).catch(() => null);
        if (state?.failed) setFailed((f) => (f.includes(item.hash) ? f : [...f, item.hash]));
      }
      setList(transfers(owner));
    };
    check();
    const timer = window.setInterval(check, 10_000);
    return () => window.clearInterval(timer);
  }, [owner]);

  if (list.length === 0) return null;
  return (
    <Card title={t("Envíos a P2P.me", "Transfers to P2P.me")}>
      {list.map((x) => (
        <article key={x.hash}>
          <p className="line">
            <strong>{usdc(BigInt(x.amount))}</strong>
            <span>{x.to.slice(0, 8)}…{x.to.slice(-6)}</span>
          </p>
          <p className="hint">
            {x.baseTx
              ? t("Llegó a Base.", "Arrived on Base.")
              : failed.includes(x.hash)
                ? t("El envío no se completó en Base. Guarda este comprobante y avisa al organizador.", "The transfer did not complete on Base. Keep this receipt and tell the organizer.")
                : t("En camino…", "On the way…")}{" "}
            <a href={txUrl(x.hash)} target="_blank" rel="noreferrer">{t("Salida", "Sent")}</a>
            {x.baseTx && <> · <a href={`${BASE_EXPLORER}/tx/${x.baseTx}`} target="_blank" rel="noreferrer">{t("Llegada", "Arrival")}</a></>}
          </p>
        </article>
      ))}
    </Card>
  );
}
