// Reference price of one US dollar in soles (mid-market, updated daily). It is
// only a guide: every bodega sets the price it actually pays.
import { useEffect, useState } from "react";

export interface Rate {
  /** Céntimos per dollar. */
  cents: number;
  date: string;
  source: { name: string; url: string };
}

const KEY = "aterriza:rate:v2";
const MAX_AGE = 6 * 3_600_000;

const SOURCES = [
  {
    name: "ExchangeRate-API",
    url: "https://www.exchangerate-api.com",
    api: "https://open.er-api.com/v6/latest/USD",
    read: (d: any) => ({ pen: d?.rates?.PEN, date: new Date(d?.time_last_update_unix * 1000) }),
  },
  {
    name: "currency-api",
    url: "https://github.com/fawazahmed0/exchange-api",
    api: "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json",
    read: (d: any) => ({ pen: d?.usd?.pen, date: new Date(d?.date) }),
  },
];

async function load(): Promise<Rate | null> {
  for (const s of SOURCES) {
    try {
      const res = await fetch(s.api, { signal: AbortSignal.timeout(6000) });
      const { pen, date } = s.read(await res.json());
      // Reject nonsense rather than show it next to someone's money.
      if (typeof pen !== "number" || pen < 2.5 || pen > 5) continue;
      return {
        cents: Math.round(pen * 100),
        date: date.toISOString(),
        source: { name: s.name, url: s.url },
      };
    } catch {
      // Try the next source.
    }
  }
  return null;
}

/** `null` while loading or if no source answers. */
export function useRate(): Rate | null {
  const [rate, setRate] = useState<Rate | null>(() => {
    try {
      return JSON.parse(localStorage.getItem(KEY) ?? "null")?.rate ?? null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? "null");
      if (saved && Date.now() - saved.at < MAX_AGE) return;
    } catch {
      // A broken cache is simply refreshed.
    }
    load().then((fresh) => {
      if (!fresh) return;
      localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), rate: fresh }));
      setRate(fresh);
    });
  }, []);

  return rate;
}
