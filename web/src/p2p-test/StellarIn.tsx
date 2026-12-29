import { useEffect, useState } from "react";
import { parseUnits, formatUnits } from "viem";
import { arrival, connectVarial, sendToBase, stellarBalances, transferFee, type Transfer } from "./stellar";

type Run = (label: string, action: () => Promise<void>) => Promise<void>;

/** Brings USDC from Varial to this Base wallet. The destination is never typed. */
export function StellarIn({ to, max, run, busy, refresh }: { to: string; max: number; run: Run; busy: string; refresh: () => void }) {
  const store = `p2p-test-transfers-${to}`;
  const [list, setList] = useState<Transfer[]>(() => JSON.parse(localStorage.getItem(store) ?? "[]"));
  const [from, setFrom] = useState("");
  const [balances, setBalances] = useState<{ usdc: string; xlm: string } | null>(null);
  const [amount, setAmount] = useState("1");
  const [fee, setFee] = useState<bigint | null>(null);

  const save = (next: (l: Transfer[]) => Transfer[]) =>
    setList((old) => {
      const updated = next(old).slice(0, 5);
      localStorage.setItem(store, JSON.stringify(updated));
      return updated;
    });

  const pending = list.filter((t) => !t.baseTx).map((t) => t.hash).join();
  useEffect(() => {
    if (!pending) return;
    const check = () =>
      pending.split(",").forEach(async (hash) => {
        const { baseTx } = await arrival(hash).catch(() => ({ baseTx: undefined }));
        if (!baseTx) return;
        save((l) => l.map((t) => (t.hash === hash ? { ...t, baseTx } : t)));
        refresh();
      });
    check();
    const timer = setInterval(check, 10_000);
    return () => clearInterval(timer);
  }, [pending]);

  const valid = /^\d+(\.\d{1,6})?$/.test(amount) && Number(amount) > 0 && Number(amount) <= max;
  const units = valid ? parseUnits(amount, 7) : 0n;

  return (
    <section>
      <h2>Traer USDC desde Stellar</h2>
      {!from ? (
        <button
          disabled={Boolean(busy)}
          onClick={() =>
            run("Conectando Varial…", async () => {
              const account = await connectVarial();
              setBalances(await stellarBalances(account));
              setFrom(account);
            })
          }
        >
          Conectar Varial
        </button>
      ) : (
        <>
          <p>
            <code>{from.slice(0, 6)}…{from.slice(-6)}</code>
            <br />
            USDC: <b>{balances?.usdc}</b> · XLM: <b>{balances?.xlm}</b>
          </p>
          <label>
            Monto en USDC (máximo {max})
            <input inputMode="decimal" value={amount} onChange={(e) => { setAmount(e.target.value.trim()); setFee(null); }} />
          </label>
          <button disabled={Boolean(busy) || !valid} onClick={() => run("Consultando costo…", async () => setFee(await transferFee(units)))}>
            Ver cuánto llega
          </button>
          {fee !== null && (
            <>
              <p>
                Llega al menos <b>{formatUnits(units - fee, 7)} USDC</b> a tu billetera de Base.
                <br />
                Circle cobra hasta {formatUnits(fee, 7)} USDC. Varial te pedirá firmar dos veces.
              </p>
              <button
                disabled={Boolean(busy) || units <= fee || Number(balances?.usdc ?? 0) < Number(amount)}
                onClick={() =>
                  run("Firma en Varial (2 veces)…", async () => {
                    await sendToBase(from, units, fee, to, (hash) => save((l) => [{ hash, amount }, ...l]));
                    setFee(null);
                    setBalances(await stellarBalances(from));
                  })
                }
              >
                {Number(balances?.usdc ?? 0) < Number(amount) ? "No tienes suficiente USDC" : "Enviar a mi billetera de Base"}
              </button>
            </>
          )}
        </>
      )}
      {list.map((t) => (
        <p key={t.hash}>
          {t.amount} USDC · {t.baseTx ? <b>Llegó a Base.</b> : "En camino…"}{" "}
          <a href={`https://stellar.expert/explorer/public/tx/${t.hash}`} target="_blank" rel="noreferrer">Salida</a>
          {t.baseTx && (
            <>
              {" · "}
              <a href={`https://basescan.org/tx/${t.baseTx}`} target="_blank" rel="noreferrer">Llegada</a>
            </>
          )}
        </p>
      ))}
    </section>
  );
}
