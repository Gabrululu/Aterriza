import deployment from "./deployment.json";

const env = import.meta.env;

export const config = {
  deployment,
  claimRelayerUrl: env.VITE_CLAIM_RELAYER_URL ?? "http://localhost:8787",
  rpcUrl: env.VITE_RPC_URL ?? "https://soroban-testnet.stellar.org",
  networkPassphrase: env.VITE_NETWORK_PASSPHRASE ?? "Test SDF Network ; September 2015",
  accountWasmHash:
    env.VITE_ACCOUNT_WASM_HASH ??
    "c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1",
  webauthnVerifier:
    env.VITE_WEBAUTHN_VERIFIER_ADDRESS ?? "CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F",
  usdcIssuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
  explorer: "https://stellar.expert/explorer/testnet",
} as const;

export const txUrl = (hash: string) => `${config.explorer}/tx/${hash}`;
export const contractUrl = (id: string) => `${config.explorer}/contract/${id}`;
