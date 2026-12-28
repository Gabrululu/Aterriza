// Where someone is cashing out: currency, price reference and payment apps.
// The contracts only store numbers, so nothing on-chain depends on the currency.
import { useSyncExternalStore } from "react";

export type CountryCode = "PE" | "MX" | "CO" | "BR" | "AR" | "CL" | "BO" | "PY" | "EC";

export interface Method {
  id: string;
  name: string;
  /** "phone" is validated by length; "key" is any account, alias or key. */
  input: "phone" | "key";
  digits?: number;
  hint?: [string, string];
}

export interface Country {
  name: [string, string];
  /** Plural, as in "your prize lands in …". */
  money: [string, string];
  symbol: string;
  currency: string;
  decimals: number;
  /** Rough units per US dollar, only to reject a broken rate feed. */
  near: number;
  methods: Method[];
}

const phone = (id: string, name: string, digits: number): Method => ({ id, name, input: "phone", digits });
const key = (id: string, name: string, es: string, en: string): Method => ({ id, name, input: "key", hint: [es, en] });

export const COUNTRIES: Record<CountryCode, Country> = {
  PE: { name: ["Perú", "Peru"], money: ["soles", "soles"], symbol: "S/", currency: "PEN", decimals: 2, near: 3.5,
    methods: [phone("yape", "Yape", 9), phone("plin", "Plin", 9), phone("other", "Otra app", 9)] },
  MX: { name: ["México", "Mexico"], money: ["pesos", "pesos"], symbol: "MX$", currency: "MXN", decimals: 2, near: 20,
    methods: [key("spei", "SPEI", "CLABE de 18 dígitos", "18-digit CLABE"), phone("dimo", "DiMo", 10), key("mercadopago", "Mercado Pago", "Celular, correo o CLABE", "Phone, email or CLABE")] },
  CO: { name: ["Colombia", "Colombia"], money: ["pesos", "pesos"], symbol: "COL$", currency: "COP", decimals: 0, near: 3400,
    methods: [phone("nequi", "Nequi", 10), phone("daviplata", "Daviplata", 10), key("breb", "Bre-B", "Tu llave", "Your Bre-B key")] },
  BR: { name: ["Brasil", "Brazil"], money: ["reales", "reais"], symbol: "R$", currency: "BRL", decimals: 2, near: 5.6,
    methods: [key("pix", "Pix", "Tu clave Pix", "Your Pix key")] },
  AR: { name: ["Argentina", "Argentina"], money: ["pesos", "pesos"], symbol: "AR$", currency: "ARS", decimals: 0, near: 1600,
    methods: [key("alias", "Alias / CVU", "Alias, CBU o CVU", "Alias, CBU or CVU"), key("mercadopago", "Mercado Pago", "Alias o CVU", "Alias or CVU")] },
  CL: { name: ["Chile", "Chile"], money: ["pesos", "pesos"], symbol: "CLP$", currency: "CLP", decimals: 0, near: 1000,
    methods: [key("bank", "Transferencia", "RUT, banco y número de cuenta", "RUT, bank and account number"), key("mach", "MACH / Tenpo", "Celular o RUT", "Phone or RUT"), key("mercadopago", "Mercado Pago", "Correo o número de cuenta", "Email or account number")] },
  BO: { name: ["Bolivia", "Bolivia"], money: ["bolivianos", "bolivianos"], symbol: "Bs", currency: "BOB", decimals: 2, near: 11.7,
    methods: [phone("tigo", "Tigo Money", 8), key("bank", "Transferencia", "Banco y número de cuenta", "Bank and account number")] },
  PY: { name: ["Paraguay", "Paraguay"], money: ["guaraníes", "guaranies"], symbol: "₲", currency: "PYG", decimals: 0, near: 6200,
    methods: [key("spi", "Alias SPI", "Cédula, celular o correo", "ID, phone or email"), phone("tigo", "Tigo Money", 10)] },
  EC: { name: ["Ecuador", "Ecuador"], money: ["dólares", "dollars"], symbol: "US$", currency: "USD", decimals: 2, near: 1,
    methods: [phone("deuna", "Deuna", 10), key("bank", "Transferencia", "Banco y número de cuenta", "Bank and account number")] },
};

export const CODES = Object.keys(COUNTRIES) as CountryCode[];
export const isCountry = (v: unknown): v is CountryCode => CODES.includes(v as CountryCode);

const ZONES: [RegExp, CountryCode][] = [
  [/Lima/, "PE"], [/Mexico|Monterrey|Cancun|Tijuana|Merida/, "MX"], [/Bogota/, "CO"], [/Sao_Paulo|Fortaleza|Recife|Bahia|Manaus|Belem/, "BR"],
  [/Argentina|Buenos_Aires/, "AR"], [/Santiago/, "CL"], [/La_Paz/, "BO"], [/Asuncion/, "PY"], [/Guayaquil/, "EC"],
];

const KEY = "aterriza:country";
const listeners = new Set<() => void>();

/** `?country=MX` wins, then the saved choice, then the device's time zone. */
function initial(): CountryCode {
  const asked = new URLSearchParams(window.location.search).get("country")?.toUpperCase();
  if (isCountry(asked)) {
    localStorage.setItem(KEY, asked);
    return asked;
  }
  const saved = localStorage.getItem(KEY);
  if (isCountry(saved)) return saved;
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? "";
  return ZONES.find(([pattern]) => pattern.test(zone))?.[1] ?? "PE";
}

let current = initial();

export const getCountry = () => current;

export function setCountry(next: CountryCode) {
  if (next === current) return;
  current = next;
  localStorage.setItem(KEY, next);
  listeners.forEach((notify) => notify());
}

export const useCountry = () =>
  useSyncExternalStore(
    (notify) => {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
    () => current,
  );
