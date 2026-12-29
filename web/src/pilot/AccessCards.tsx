// Asking to be an organizer, and the super admin's list.
import { useState } from "react";
import { adminAct, adminLogin, getAccess, requestAccess, type Access, type Organizers, type Row } from "./access";
import type { Wallet } from "./wallets";
import { Card, Copy, type Run } from "./ui";
import { tr } from "./lang";

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-6)}`;
const signing = (name: string) => tr(`Firma en ${name}…`, `Assine na ${name}…`, `Sign in ${name}…`);
const noMoney = () => tr("La firma no mueve dinero ni se envía a la red.", "A assinatura não move dinheiro nem é enviada à rede.", "The signature moves no money and isn't sent to the network.");

interface Props {
  wallet: Wallet;
  account: string;
  run: Run;
  busy: string;
}

export function RequestAccess({ wallet, account, run, busy, access, onChange }: Props & { access: Access; onChange(a: Access): void }) {
  const [note, setNote] = useState("");
  return (
    <Card title={tr("Solicita acceso para organizar", "Peça acesso para organizar", "Ask to organize")}>
      {access.pending ? (
        <p>{tr("Tu solicitud está esperando aprobación. Avisa al administrador y pásale tu dirección.", "Seu pedido está aguardando aprovação. Avise o administrador e envie seu endereço.", "Your request is waiting for approval. Tell the admin and send them your address.")}</p>
      ) : !access.canRequest ? (
        <p>{tr("Este servicio no acepta solicitudes. Pide al administrador que agregue tu dirección.", "Este serviço não aceita pedidos. Peça ao administrador para adicionar seu endereço.", "This service takes no requests. Ask the admin to add your address.")}</p>
      ) : (
        <>
          <p>{tr("Para que tus ganadores puedan reclamar sin pagar comisiones, el administrador debe aprobar tu billetera.", "Para que seus vencedores resgatem sem pagar taxas, o administrador precisa aprovar sua carteira.", "So your winners can claim without paying fees, the admin has to approve your wallet.")}</p>
          <label>
            {tr("Tu nombre o el de tu evento", "Seu nome ou o do evento", "Your name or your event's")}
            <input value={note} maxLength={64} onChange={(e) => setNote(e.target.value)} />
          </label>
          <button
            className="primary"
            disabled={Boolean(busy) || !note.trim()}
            onClick={() => run(signing(wallet.name), async () => onChange(await requestAccess(wallet, account, note)))}
          >
            {tr("Solicitar acceso", "Pedir acesso", "Ask for access")}
          </button>
          <p className="hint">{noMoney()}</p>
        </>
      )}
      <Copy text={account} label={tr("Copiar mi dirección", "Copiar meu endereço", "Copy my address")} />
      {access.pending && (
        <button className="ghost" disabled={Boolean(busy)} onClick={() => run(tr("Revisando…", "Verificando…", "Checking…"), async () => onChange(await getAccess(account)))}>
          {tr("Revisar si ya me aprobaron", "Ver se já fui aprovado", "Check if I'm approved")}
        </button>
      )}
    </Card>
  );
}

export function AdminPanel({ wallet, account, run, busy }: Props) {
  const [token, setToken] = useState("");
  const [data, setData] = useState<Organizers | null>(null);

  const open = () =>
    run(signing(wallet.name), async () => {
      const next = await adminLogin(wallet, account);
      setData(await adminAct(next, "list"));
      setToken(next);
    });
  const act = (action: "list" | "approve" | "reject" | "remove", address?: string) =>
    run(tr("Guardando…", "Salvando…", "Saving…"), async () => {
      try {
        setData(await adminAct(token, action, address));
      } catch (e) {
        // The session lasts one hour, and a redeploy ends it: sign again.
        setData(null);
        throw e;
      }
    });

  const rows = (list: Row[], buttons: (r: Row) => React.ReactNode) =>
    list.map((r) => (
      <div className="linkrow" key={r.address}>
        <span>
          {r.note && <strong>{r.note} </strong>}
          <code title={r.address}>{short(r.address)}</code>
        </span>
        <Copy text={r.address} label={tr("Copiar", "Copiar", "Copy")} />
        {buttons(r)}
      </div>
    ));

  return (
    <Card title={tr("Administrar organizadores", "Gerenciar organizadores", "Manage organizers")} tone="blue">
      {!data ? (
        <>
          <p>{tr("Aprueba o quita quién puede organizar premios.", "Aprove ou remova quem pode organizar prêmios.", "Approve or remove who can organize prizes.")}</p>
          <button className="primary" disabled={Boolean(busy)} onClick={open}>{tr("Entrar como admin", "Entrar como admin", "Sign in as admin")}</button>
          <p className="hint">{noMoney()}</p>
        </>
      ) : (
        <>
          {data.wallets && <Balances {...data.wallets} />}
          <h3>{tr("Solicitudes", "Pedidos", "Requests")} ({data.pending.length})</h3>
          {data.pending.length === 0 && <p className="hint">{tr("No hay solicitudes.", "Não há pedidos.", "No requests.")}</p>}
          {rows(data.pending, (r) => (
            <>
              <button className="chip" disabled={Boolean(busy)} onClick={() => act("approve", r.address)}>{tr("Aprobar", "Aprovar", "Approve")}</button>
              <button className="link" disabled={Boolean(busy)} onClick={() => act("reject", r.address)}>{tr("Rechazar", "Recusar", "Reject")}</button>
            </>
          ))}
          <h3>{tr("Aprobados", "Aprovados", "Approved")} ({data.approved.length})</h3>
          {rows(data.approved, (r) => (
            <button
              className="link"
              disabled={Boolean(busy)}
              onClick={() =>
                window.confirm(tr("¿Quitar a este organizador? Sus premios sin reclamar no se podrán reclamar aquí hasta que lo apruebes otra vez.", "Remover este organizador? Os prêmios dele ainda não resgatados não poderão ser resgatados aqui até você aprová-lo de novo.", "Remove this organizer? Their unclaimed prizes can't be claimed here until you approve them again.")) &&
                act("remove", r.address)
              }
            >
              {tr("Quitar", "Remover", "Remove")}
            </button>
          ))}
          <button className="ghost" disabled={Boolean(busy)} onClick={() => act("list")}>{tr("Actualizar lista y saldos", "Atualizar lista e saldos", "Refresh list and balances")}</button>
        </>
      )}
    </Card>
  );
}

/** The relayer's two accounts, so the admin knows when and where to top up. */
function Balances({ fee, gas }: NonNullable<Organizers["wallets"]>) {
  const unknown = tr("No se pudo leer", "Não foi possível ler", "Couldn't read it");
  const account = (title: string, amount: string, low: boolean, address: string, url: string, hint: string) => (
    <div className={`balance ${low ? "low" : ""}`}>
      <span>{title}</span>
      <strong>{amount}</strong>
      {low && <em>{tr("Saldo bajo: recarga", "Saldo baixo: recarregue", "Low balance: top up")}</em>}
      <code>{address}</code>
      <p className="hint">{hint}</p>
      <div>
        <Copy text={address} label={tr("Copiar dirección", "Copiar endereço", "Copy address")} />
        <a className="chip" href={url} target="_blank" rel="noreferrer">{tr("Ver movimientos", "Ver movimentos", "View activity")}</a>
      </div>
    </div>
  );
  return (
    <>
      <h3>{tr("Saldos del relayer", "Saldos do relayer", "Relayer balances")}</h3>
      {account(
        tr("Comisiones en Stellar", "Taxas na Stellar", "Stellar fees"),
        fee.xlm === null ? unknown : `${Number(fee.xlm).toFixed(2)} XLM`,
        fee.low,
        fee.address,
        `https://stellar.expert/explorer/public/account/${fee.address}`,
        tr("Envía XLM por la red Stellar.", "Envie XLM pela rede Stellar.", "Send XLM on the Stellar network."),
      )}
      {gas ? (
        <>
          {account(
            tr("Gas para ganadores en Base", "Gas para vencedores na Base", "Winners' gas on Base"),
            gas.eth === null ? unknown : `${Number(gas.eth).toFixed(6)} ETH`,
            gas.low,
            gas.address,
            `https://basescan.org/address/${gas.address}`,
            tr("Envía ETH por la red Base, no por Ethereum.", "Envie ETH pela rede Base, não pela Ethereum.", "Send ETH on the Base network, not Ethereum."),
          )}
          <p className="hint">
            {gas.sends !== null && tr(`Alcanza para unos ${gas.sends} envíos de gas. `, `Dá para cerca de ${gas.sends} envios de gas. `, `Enough for about ${gas.sends} gas top-ups. `)}
            {tr(`Hoy: ${gas.today} de ${gas.cap}.`, `Hoje: ${gas.today} de ${gas.cap}.`, `Today: ${gas.today} of ${gas.cap}.`)}
          </p>
        </>
      ) : (
        <p className="warn">{tr("El relayer no tiene billetera de gas: falta BASE_GAS_KEY.", "O relayer não tem carteira de gas: falta BASE_GAS_KEY.", "The relayer has no gas wallet: BASE_GAS_KEY is missing.")}</p>
      )}
    </>
  );
}
