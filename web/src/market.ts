// Typed reads of the market and small formatting helpers.
import { getBalance as tokenBalance } from "./chain";
import { config } from "./config";
import { read } from "./session";

const { market, token } = config.deployment;
const UNIT = 10_000_000n;

export interface Shop {
  address: string;
  name: string;
  area: string;
  rate: number;
  methods: number;
  box_key: Uint8Array;
  active: boolean;
  stake: bigint;
  locked: bigint;
  backer: string;
  completed: number;
  failed: number;
}

export type Status = "Open" | "Accepted" | "Paid" | "Disputed" | "Completed" | "Refunded";

export interface Order {
  id: number;
  user: string;
  merchant: string;
  amount: bigint;
  pen: bigint;
  method: number;
  details: Uint8Array;
  status: Status;
  deadline: number;
}

export const YAPE = 1;
export const CASH = 2;

export const statusText: Record<Status, string> = {
  Open: "Esperando a la bodega",
  Accepted: "La bodega está pagando",
  Paid: "La bodega dice que pagó",
  Disputed: "En revisión del organizador",
  Completed: "Completado",
  Refunded: "Reembolsado",
};

export async function getShop(address: string): Promise<Shop> {
  const raw = await read<Omit<Shop, "address">>(market, "merchant", { merchant: address });
  return { ...raw, address };
}

export async function getShops(): Promise<Shop[]> {
  const all = await read<string[]>(market, "merchants");
  return Promise.all(all.map(getShop));
}

/** The newest orders, filtered. Enough for a testnet demo; mainnet needs an indexer. */
export async function getOrders(keep: (o: Order) => boolean): Promise<Order[]> {
  const count = Number(await read(market, "order_count"));
  const ids = Array.from({ length: Math.min(count, 40) }, (_, i) => count - i);
  const orders = await Promise.all(
    ids.map(async (id) => {
      const raw = await read<Record<string, unknown>>(market, "order", { id });
      const status = raw.status as { tag?: Status } | Status[];
      return {
        ...(raw as unknown as Order),
        id,
        deadline: Number(raw.deadline),
        status: (Array.isArray(status) ? status[0] : status.tag) as Status,
      };
    }),
  );
  return orders.filter(keep);
}

export const getBalance = (holder: string) => tokenBalance(token, holder);

export const usdc = (amount: bigint) => {
  const frac = (amount % UNIT).toString().padStart(7, "0").replace(/0+$/, "");
  return `${amount / UNIT}${frac ? `.${frac}` : ""} USDC`;
};

export const soles = (cents: bigint | number) => `S/ ${(Number(cents) / 100).toFixed(2)}`;

export function parseUsdc(text: string): bigint {
  const m = /^\s*(\d{1,9})(?:[.,](\d{1,7}))?\s*$/.exec(text);
  if (!m) throw new Error("Escribe un monto, por ejemplo 2.50");
  return BigInt(m[1]) * UNIT + BigInt((m[2] ?? "").padEnd(7, "0"));
}

export const short = (a: string) => `${a.slice(0, 5)}…${a.slice(-5)}`;
