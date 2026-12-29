// Completed orders: report one that never reached the bank, and appeal.
import { locale, tr } from "../pilot/lang";
import { useState } from "react";
import type { WalletClient } from "viem";
import { appealDispute, getReport, raiseDispute } from "./cash-out.js";

export type Run = (label: string, action: () => Promise<void>) => Promise<void>;
export type Paid = { orderId: string; placedAt: number };

const report = (): Record<string, string> => ({
  none: tr("sin reporte", "sem relato", "no report"),
  waiting: tr("reporte en revisión", "relato em análise", "report under review"),
  refused: tr("reporte rechazado, puedes apelar", "relato recusado, você pode recorrer", "report refused, you can appeal"),
  won: tr("reporte aceptado: te devolvieron tus USDC", "relato aceito: seus USDC foram devolvidos", "report accepted: your USDC was returned"),
  lost: tr("reporte rechazado", "relato recusado", "report refused"),
});

export function Orders({ walletClient, orders, run, busy }: { walletClient: WalletClient; orders: Paid[]; run: Run; busy: string }) {
  const [last4, setLast4] = useState("");
  const [news, setNews] = useState<Record<string, Awaited<ReturnType<typeof getReport>>>>({});
  if (!orders.length) return null;
  const check = async (id: string) => {
    const report = await getReport(BigInt(id));
    setNews((n) => ({ ...n, [id]: report }));
  };
  return (
    <section>
      <h2>{tr("Órdenes completadas", "Ordens concluídas", "Completed orders")}</h2>
      <label>
        {tr("¿No llegó? Últimos 4 dígitos de la operación (si hay)", "Não chegou? Últimos 4 dígitos da operação (se houver)", "Didn't arrive? Last 4 digits of the transaction (if any)")}
        <input inputMode="numeric" maxLength={4} value={last4} onChange={(e) => setLast4(e.target.value.replace(/\D/g, ""))} />
      </label>
      {orders.map((o) => (
        <div key={o.orderId}>
          <p>
            {tr("Orden", "Ordem", "Order")} {o.orderId} · {new Date(o.placedAt).toLocaleString(locale())}
            {news[o.orderId] && ` · ${report()[news[o.orderId].status] ?? news[o.orderId].status}`}
          </p>
          <button
            disabled={Boolean(busy)}
            onClick={() =>
              run(tr("Enviando reporte…", "Enviando relato…", "Sending report…"), async () => {
                await raiseDispute({ walletClient, orderId: BigInt(o.orderId), last4Digits: BigInt(last4 || 0) });
                await check(o.orderId);
              })
            }
          >
            {tr("Reportar que no llegó (desde 30 min)", "Reportar que não chegou (após 30 min)", "Report it didn't arrive (after 30 min)")}
          </button>
          <button disabled={Boolean(busy)} onClick={() => run(tr("Consultando…", "Consultando…", "Checking…"), () => check(o.orderId))}>{tr("Ver estado del reporte", "Ver status do relato", "Check report status")}</button>
          {news[o.orderId]?.canAppeal && (
            <button disabled={Boolean(busy)} onClick={() => run(tr("Apelando…", "Enviando recurso…", "Appealing…"), async () => { await appealDispute({ walletClient, orderId: BigInt(o.orderId) }); await check(o.orderId); })}>
              {tr("Apelar", "Recorrer", "Appeal")}
            </button>
          )}
        </div>
      ))}
    </section>
  );
}
