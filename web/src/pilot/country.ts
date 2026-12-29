// Where the winner gets paid. P2P.me publishes the payout fields of each country
// in ../p2p-test/countries.js; this adds what the screens say.
import { useState } from "react";
import { countries } from "../p2p-test/countries.js";
import { tr } from "./lang";

type Field = { label: string; example: string; numeric?: boolean };

type Info = { name: string; flag: string; money: string; to: string; fields: Field[] };

/** `fields` follow the order of countries.js; fields it has and we don't list are sent empty. */
const table = {
  PEN: () => ({
    name: tr("Perú", "Peru", "Peru"), flag: "🇵🇪", money: tr("soles", "soles", "soles"), to: tr("tu Yape o Plin", "seu Yape ou Plin", "your Yape or Plin"),
    fields: [
      { label: tr("Tu número de Yape o Plin", "Seu número do Yape ou Plin", "Your Yape or Plin number"), example: "987 654 321", numeric: true },
    ],
  }),
  ARS: () => ({
    name: tr("Argentina", "Argentina", "Argentina"), flag: "🇦🇷", money: tr("pesos", "pesos", "pesos"), to: tr("tu cuenta (CBU, CVU o alias)", "sua conta (CBU, CVU ou alias)", "your account (CBU, CVU or alias)"),
    fields: [
      { label: tr("Tu CBU, CVU o alias", "Seu CBU, CVU ou alias", "Your CBU, CVU or alias"), example: "juan.perez" },
    ],
  }),
  BRL: () => ({
    name: tr("Brasil", "Brasil", "Brazil"), flag: "🇧🇷", money: tr("reales", "reais", "reais"), to: tr("tu PIX", "seu PIX", "your PIX"),
    fields: [
      { label: tr("Tu clave PIX", "Sua chave PIX", "Your PIX key"), example: tr("CPF, celular, correo o clave aleatoria", "CPF, celular, e-mail ou chave aleatória", "CPF, phone, email or random key") },
    ],
  }),
  COP: () => ({
    name: tr("Colombia", "Colômbia", "Colombia"), flag: "🇨🇴", money: tr("pesos", "pesos", "pesos"), to: tr("tu Nequi, Daviplata o Bre-B", "seu Nequi, Daviplata ou Bre-B", "your Nequi, Daviplata or Bre-B"),
    fields: [
      { label: tr("Tu Nequi, Daviplata o llave Bre-B", "Seu Nequi, Daviplata ou chave Bre-B", "Your Nequi, Daviplata or Bre-B key"), example: "3001234567 / @alias" },
    ],
  }),
  BOB: () => ({
    name: tr("Bolivia", "Bolívia", "Bolivia"), flag: "🇧🇴", money: tr("bolivianos", "bolivianos", "bolivianos"), to: tr("tu cuenta bancaria", "sua conta bancária", "your bank account"),
    fields: [
      { label: tr("Número de cuenta", "Número da conta", "Account number"), example: tr("8 a 20 dígitos", "8 a 20 dígitos", "8 to 20 digits"), numeric: true },
    ],
  }),
  ECU: () => ({
    name: tr("Ecuador", "Equador", "Ecuador"), flag: "🇪🇨", money: tr("dólares", "dólares", "dollars"), to: tr("tu cuenta bancaria", "sua conta bancária", "your bank account"),
    fields: [
      { label: tr("Banco", "Banco", "Bank"), example: "Banco Pichincha" },
      { label: tr("Tipo de cuenta", "Tipo de conta", "Account type"), example: tr("Ahorros o Corriente", "Poupança (Ahorros) ou Corrente (Corriente)", "Savings (Ahorros) or Checking (Corriente)") },
      { label: tr("Número de cuenta", "Número da conta", "Account number"), example: "2100123456", numeric: true },
      { label: tr("Titular", "Titular", "Account holder"), example: "Juan Pérez" },
      { label: tr("Cédula o RUC", "Cédula o RUC", "Cédula o RUC"), example: "1710034065", numeric: true },
    ],
  }),
  VEN: () => ({
    name: tr("Venezuela", "Venezuela", "Venezuela"), flag: "🇻🇪", money: tr("bolívares", "bolívares", "bolivars"), to: tr("tu Pago Móvil", "seu Pago Móvil", "your Pago Móvil"),
    fields: [
      { label: tr("Teléfono de Pago Móvil", "Telefone do Pago Móvil", "Pago Móvil phone"), example: "04121234567", numeric: true },
      { label: tr("Cédula o RIF", "Cédula o RIF", "Cédula o RIF"), example: "V12345678" },
      { label: tr("Banco", "Banco", "Bank"), example: "Banesco" },
    ],
  }),
  NGN: () => ({
    name: tr("Nigeria", "Nigéria", "Nigeria"), flag: "🇳🇬", money: tr("nairas", "nairas", "nairas"), to: tr("tu cuenta bancaria", "sua conta bancária", "your bank account"),
    fields: [
      { label: tr("Número de cuenta", "Número da conta", "Account number"), example: "0123456789", numeric: true },
      { label: tr("Banco", "Banco", "Bank"), example: "GTBank" },
      { label: tr("Titular", "Titular", "Account holder"), example: "Ada Obi" },
    ],
  }),
} satisfies Record<string, () => Info>;

export type Currency = keyof typeof table;
export const currencies = Object.keys(table) as Currency[];
/** In the language of the moment. */
export const countryInfo = (c: Currency): Info => table[c]();

export const symbol = (c: Currency): string => countries[c].symbol;

/** The payout values as countries.js takes them, or the label of the first wrong field. */
export function checkPayout(c: Currency, values: string[]): { values: string[]; wrong?: string } {
  const listed = countryInfo(c).fields;
  const all = countries[c].fields.map((_: unknown, i: number) => (i < listed.length ? (values[i] ?? "").trim() : ""));
  const bad = listed.findIndex((_, i) => {
    const { clean = (v: string) => v, check } = countries[c].fields[i];
    return !all[i] || !check(clean(all[i].replaceAll("|", "")));
  });
  return { values: all, wrong: bad < 0 ? undefined : listed[bad].label };
}

const KEY = "aterriza-pilot-country";

export function useCurrency(): [Currency, (c: Currency) => void] {
  const [currency, set] = useState<Currency>(() => {
    const saved = localStorage.getItem(KEY);
    return saved && saved in table ? (saved as Currency) : "PEN";
  });
  return [currency, (c) => { localStorage.setItem(KEY, c); set(c); }];
}
