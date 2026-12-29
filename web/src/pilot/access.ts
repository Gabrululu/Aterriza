// Who may organize prizes. The relayer keeps the list; a wallet proves who it is
// by signing a transaction that can never be sent (sequence number 0).
import { Account, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { RELAYER_URL } from "./chain";
import { at, fail } from "./errors";
import { tr } from "./lang";
import type { Wallet } from "./wallets";

export interface Access {
  /** Anyone may organize on this service. */
  open: boolean;
  allowed: boolean;
  pending: boolean;
  admin: boolean;
  canRequest: boolean;
}

export interface Row {
  address: string;
  note: string;
}

export interface Organizers {
  pending: Row[];
  approved: Row[];
  /** Set in the relayer's settings; not changed from here. */
  fixed: string[];
  /** What the relayer spends from. A balance is null when it couldn't be read. */
  wallets?: {
    fee: { address: string; xlm: string | null; low: boolean };
    gas: { address: string; eth: string | null; sends: number | null; low: boolean; today: number; cap: number } | null;
  };
}

async function api<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${RELAYER_URL}${path}`, body === undefined ? undefined : { method: "POST", body: JSON.stringify(body) }).catch(at("relayer"));
  if (res.ok) return res.json();
  const detail = `${res.status} ${((await res.json().catch(() => ({}))) as { error?: string }).error ?? ""}`;
  if (res.status === 401) {
    throw fail("A-01", tr("La firma no sirvió o venció.", "A assinatura não serviu ou venceu.", "The signature didn't work or expired."), tr("Vuelve a intentarlo y revisa que la hora de tu equipo esté bien.", "Tente de novo e confira se o relógio do aparelho está certo.", "Try again and check that your device's clock is right."), detail);
  }
  if (res.status === 403) {
    throw fail("A-02", tr("Esta billetera no es la administradora.", "Esta carteira não é a administradora.", "This wallet isn't the admin."), tr("Conecta la billetera del super admin.", "Conecte a carteira do super admin.", "Connect the super admin's wallet."), detail);
  }
  if (res.status === 429) {
    throw fail("S-429", tr("Demasiados intentos seguidos.", "Muitas tentativas seguidas.", "Too many tries in a row."), tr("Espera un minuto.", "Espere um minuto.", "Wait a minute."), detail);
  }
  throw fail("A-03", tr("El servicio no pudo revisar tu acceso.", "O serviço não conseguiu verificar seu acesso.", "The service couldn't check your access."), tr("La web y el relayer pueden estar en versiones distintas. Avisa al administrador.", "O site e o relayer podem estar em versões diferentes. Avise o administrador.", "The site and the relayer may be on different versions. Tell the admin."), detail);
}

/** A short text the wallet signs. It moves no money and is never sent to Stellar. */
async function proof(wallet: Wallet, account: string, action: "access" | "admin", note: string): Promise<string> {
  // A manageData value holds 64 bytes at most.
  let value = note.trim() || "1";
  while (new TextEncoder().encode(value).length > 64) value = value.slice(0, -1);
  const tx = new TransactionBuilder(new Account(account, "-1"), { fee: "100", networkPassphrase: Networks.PUBLIC })
    .addOperation(Operation.manageData({ name: `${location.host} ${action}`, value }))
    .setTimeout(300)
    .build();
  return wallet.sign(tx.toXDR(), account).catch(at("billetera"));
}

export const getAccess = (account: string) => api<Access>(`/organizer?address=${account}`);

export const requestAccess = async (wallet: Wallet, account: string, note: string) =>
  api<Access>("/organizer/request", { xdr: await proof(wallet, account, "access", note) });

export const adminLogin = async (wallet: Wallet, account: string) =>
  (await api<{ token: string }>("/admin/session", { xdr: await proof(wallet, account, "admin", "") })).token;

export const adminAct = (token: string, action: "list" | "approve" | "reject" | "remove", address?: string) =>
  api<Organizers>("/admin", { token, action, address });
