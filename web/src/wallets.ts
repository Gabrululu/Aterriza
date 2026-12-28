// Browser wallets a shop or organizer may already use. Each adapter only needs
// to give an address and sign a transaction.
import { coded } from "./errors";
import { t } from "./i18n";
import albedo from "@albedo-link/intent";
import { xBullWalletConnect } from "@creit.tech/xbull-wallet-connect";
import * as freighter from "@stellar/freighter-api";
import * as lobstr from "@lobstrco/signer-extension-api";
import { config } from "./config";

export interface Wallet {
  id: string;
  name: string;
  connect(): Promise<string>;
  sign(xdr: string, address: string): Promise<string>;
}

const fail = (error: unknown): never => {
  const message = (error as { message?: string })?.message ?? String(error);
  throw coded(
    "W-02",
    ["La billetera no respondió.", "The wallet did not respond."],
    ["Ábrela, ponla en testnet e inténtalo otra vez.", "Open it, set it to testnet and try again."],
    message,
  );
};

export const wallets: Wallet[] = [
  {
    id: "freighter",
    name: "Freighter",
    async connect() {
      const res = await freighter.requestAccess();
      if (res.error || !res.address) fail(res.error ?? t("instálala y vuelve a intentar", "install it and try again"));
      return res.address;
    },
    async sign(xdr, address) {
      const res = await freighter.signTransaction(xdr, {
        networkPassphrase: config.networkPassphrase,
        address,
      });
      if (res.error) fail(res.error);
      return res.signedTxXdr;
    },
  },
  {
    id: "lobstr",
    name: "LOBSTR",
    async connect() {
      if (!(await lobstr.isConnected())) fail(t("instala la extensión de LOBSTR", "install the LOBSTR extension"));
      return lobstr.getPublicKey();
    },
    sign: (xdr) => lobstr.signTransaction(xdr),
  },
  {
    id: "xbull",
    name: "xBull",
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
        return await bridge.sign({ xdr, publicKey: address, network: config.networkPassphrase });
      } finally {
        bridge.closeConnections();
      }
    },
  },
  {
    id: "albedo",
    name: "Albedo",
    async connect() {
      return (await albedo.publicKey({})).pubkey;
    },
    async sign(xdr, address) {
      const res = await albedo.tx({ xdr, pubkey: address, network: "testnet" });
      return res.signed_envelope_xdr;
    },
  },
];
