// Reference price of one US dollar in each currency (mid-market, updated daily).
// It is only a guide: every shop sets the price it actually pays.
import { useEffect, useState } from "react";
import { CODES, COUNTRIES, CountryCode } from "./country";

export interface Rate {
  /** Hundredths of the local currency per dollar. */
  cents: number;
  date: string;
  source: { name: string; url: string };
}

interface Feed {
  /** Units per dollar by currency code. */
  rates: Record<string, number>;
  date: string;
  source: { name: string; url: string };
}

const KEY = "aterriza:rate:v3";
const MAX_AGE = 6 * 3_600_000;

const SOURCES = [
  {
    name: "ExchangeRate-API",
    url: "https://www.exchangerate-api.com",
    api: "https://open.er-api.com/v6/latest/USD",
    read: (d: any) => ({ all: d?.rates, date: new Date(d?.time_last_update_unix * 1000) }),
  },
  {
    name: "currency-api",
    url: "https://github.com/fawazahmed0/exchange-api",
    api: "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json",
    read: (d: any) => ({
      all: Object.fromEntries(Object.entries(d?.usd ?? {}).map(([k, v]) => [k.toUpperCase(), v])),
      date: new Date(d?.date),
    }),
  },
];

async function load(): Promise<Feed | null> {
  for (const s of SOURCES) {
    try {
      const res = await fetch(s.api, { signal: AbortSignal.timeout(6000) });
      const { all, date } = s.read(await res.json());
      const rates: Record<string, number> = {};
      for (const code of CODES) {
        const { currency, near } = COUNTRIES[code];
        const value = currency === "USD" ? 1 : all?.[currency];
        // Reject nonsense rather than show it next to someone's money.
        if (typeof value === "number" && value > near * 0.5 && value < near * 2) rates[currency] = value;
      }
      if (!Object.keys(rates).length) continue;
      return { rates, date: date.toISOString(), source: { name: s.name, url: s.url } };
    } catch {
      // Try the next source.
    }
  }
  return null;
}

const saved = (): { at: number; feed: Feed } | null => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "null");
  } catch {
    return null;
  }
};

/** `null` while loading or if no source answers. */
export function useRate(country: CountryCode): Rate | null {
  const [feed, setFeed] = useState<Feed | null>(() => saved()?.feed ?? null);

  useEffect(() => {
    const cached = saved();
    if (cached && Date.now() - cached.at < MAX_AGE) return;
    load().then((fresh) => {
      if (!fresh) return;
      localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), feed: fresh }));
      setFeed(fresh);
    });
  }, []);

  const value = feed?.rates[COUNTRIES[country].currency];
  return feed && value ? { cents: Math.round(value * 100), date: feed.date, source: feed.source } : null;
}
