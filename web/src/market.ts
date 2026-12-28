// Typed reads of the market and small formatting helpers.
import { getBalance as tokenBalance } from "./chain";
import { config } from "./config";
import { CountryCode, isCountry } from "./country";
import { t } from "./i18n";
import { read } from "./session";

export { money, parsePrice, parseUsdc, toCents, until, usdc } from "./format";

const { market, token } = config.deployment;

export interface Shop {
  address: string;
  name: string;
  area: string;
  /** Stored on-chain as a prefix of the area: "MX|Coyoacán". */
  country: CountryCode;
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

export const statusText = (status: Status) =>
  ({
    Open: t("Esperando a la bodega", "Waiting for the shop"),
    Accepted: t("La bodega está pagando", "The shop is paying"),
    Paid: t("La bodega dice que pagó", "The shop says it paid"),
    Disputed: t("El reclamo está en revisión", "The complaint is under review"),
    Completed: t("Listo", "Done"),
    Refunded: t("Los dólares volvieron a su dueño", "The dollars went back to their owner"),
  })[status];

export async function getShop(address: string): Promise<Shop> {
  const raw = await read<Omit<Shop, "address">>(market, "merchant", { merchant: address });
  const [, code, place] = /^([A-Z]{2})\|(.*)$/s.exec(raw.area) ?? [];
  // Shops registered before there were countries are Peruvian.
  return isCountry(code) ? { ...raw, address, country: code, area: place } : { ...raw, address, country: "PE" };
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

export const short = (a: string) => `${a.slice(0, 5)}…${a.slice(-5)}`;
