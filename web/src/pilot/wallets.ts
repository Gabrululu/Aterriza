// The organizer's wallet on Stellar mainnet. Each one only needs to give an address
// and sign a transaction. The winner does not use any of these.
import albedo from "@albedo-link/intent";
import { xBullWalletConnect } from "@creit.tech/xbull-wallet-connect";
import * as lobstr from "@lobstrco/signer-extension-api";
import { MetaMaskStellarAdapter } from "@metamask/connect-stellar";
import * as freighter from "@stellar/freighter-api";
import { Networks } from "@stellar/stellar-sdk";
import { Explained, fail } from "./errors";
import { tr } from "./lang";

export interface Wallet {
  id: string;
  name: string;
  /** In Spanish, Portuguese and English. */
  note: [string, string, string];
  connect(): Promise<string>;
  sign(xdr: string, address: string): Promise<string>;
}

const network = Networks.PUBLIC;

/** One explanation for the very different ways these libraries fail. */
function refuse(name: string, error: unknown): never {
  if (error instanceof Explained) throw error;
  const detail = (error as { message?: string })?.message ?? (typeof error === "string" ? error : JSON.stringify(error));
  if (/reject|declin|denied|cancel|closed/i.test(detail)) {
    throw fail("W-03", tr("La solicitud se canceló.", "A solicitação foi cancelada.", "The request was cancelled."), tr(`Vuelve a intentarlo y acepta en ${name}.`, `Tente de novo e aceite na ${name}.`, `Try again and accept in ${name}.`), detail);
  }
  if (/popup|blocked|window/i.test(detail)) {
    throw fail("W-04", tr("El navegador bloqueó la ventana de la billetera.", "O navegador bloqueou a janela da carteira.", "The browser blocked the wallet window."), tr("Permite las ventanas emergentes para esta web e inténtalo otra vez.", "Permita pop-ups neste site e tente de novo.", "Allow pop-ups for this site and try again."), detail);
  }
  throw fail("W-01", tr(`${name} no respondió.`, `${name} não respondeu.`, `${name} didn't answer.`), tr("Instálala o ábrela, desbloquéala y acepta la conexión.", "Instale ou abra, desbloqueie e aceite a conexão.", "Install or open it, unlock it and accept the connection."), detail);
}
const missing = (name: string) => fail("W-09", tr(`No encontré ${name} en este navegador.`, `Não encontrei ${name} neste navegador.`, `${name} wasn't found in this browser.`), tr("Instala la extensión, recarga la página o elige otra billetera.", "Instale a extensão, recarregue a página ou escolha outra carteira.", "Install the extension, reload the page or pick another wallet."));
const wrongNetwork = (name: string) => fail("W-02", tr(`${name} está en otra red.`, `${name} está em outra rede.`, `${name} is on another network.`), tr("Cámbiala a Mainnet (Public Network).", "Mude para Mainnet (Public Network).", "Switch it to Mainnet (Public Network)."));

/** Errors come back as a value in MetaMask and Varial: turn them into exceptions. */
const value = <T extends { error?: unknown }>(name: string, result: T): T => (result.error ? refuse(name, result.error) : result);

// Created on first use: building it already talks to the extension.
let metamaskAdapter: MetaMaskStellarAdapter | null = null;
const metamask = () => (metamaskAdapter ??= new MetaMaskStellarAdapter());

const adapters: Wallet[] = [
  {
    id: "metamask",
    name: "MetaMask",
    note: ["Extensión", "Extensão", "Extension"],
    async connect() {
      if (!(await MetaMaskStellarAdapter.isMetaMaskAvailable())) throw missing("MetaMask");
      return value("MetaMask", await metamask().requestAccess()).address;
    },
    async sign(xdr, address) {
      return value("MetaMask", await metamask().signTransaction(xdr, { networkPassphrase: network, address })).signedTxXdr;
    },
  },
  {
    id: "varial",
    name: "Varial",
    note: ["Antes Freighter", "Antes Freighter", "Formerly Freighter"],
    async connect() {
      if (!(await freighter.isConnected()).isConnected) throw missing("Varial");
      const { address } = value("Varial", await freighter.requestAccess());
      if ((await freighter.getNetwork()).networkPassphrase !== network) throw wrongNetwork("Varial");
      return address;
    },
    async sign(xdr, address) {
      return value("Varial", await freighter.signTransaction(xdr, { networkPassphrase: network, address })).signedTxXdr;
    },
  },
  {
    id: "lobstr",
    name: "LOBSTR",
    note: ["Extensión", "Extensão", "Extension"],
    async connect() {
      if (!(await lobstr.isConnected())) throw missing("LOBSTR");
      return lobstr.getPublicKey();
    },
    sign: (xdr) => lobstr.signTransaction(xdr),
  },
  {
    id: "xbull",
    name: "xBull",
    note: ["Extensión o web", "Extensão ou web", "Extension or web"],
    async connect() {
      const bridge = new xBullWalletConnect();
      try {
        return await bridge.connect({ canRequestPublicKey: true, canRequestSign: true });
      } finally {
        bridge.closeConnections();
      }
    },
    async sign(xdr, address) {
      const bridge = new xBullWalletConnect();
      try {
        return await bridge.sign({ xdr, publicKey: address, network });
      } finally {
        bridge.closeConnections();
      }
    },
  },
  {
    id: "albedo",
    name: "Albedo",
    note: ["Web, sin instalar", "Web, sem instalar", "Web, no install"],
    async connect() {
      return (await albedo.publicKey({})).pubkey;
    },
    async sign(xdr, address) {
      return (await albedo.tx({ xdr, pubkey: address, network: "public" })).signed_envelope_xdr;
    },
  },
];

export const wallets: Wallet[] = adapters.map((w) => ({
  ...w,
  async connect() {
    const address = await w.connect().catch((e) => refuse(w.name, e));
    return address || refuse(w.name, "sin dirección");
  },
  async sign(xdr, address) {
    const signed = await w.sign(xdr, address).catch((e) => refuse(w.name, e));
    return signed || refuse(w.name, "sin firma");
  },
}));
