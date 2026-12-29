// Creates the small Base wallet the relayer sends gas from. The key stays in
// relayer/.gas-key (ignored by git); only the address is printed.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

const file = new URL("./.gas-key", import.meta.url);
if (!existsSync(file)) writeFileSync(file, generatePrivateKey(), { mode: 0o600 });
console.log(`Send a little ETH on Base to: ${privateKeyToAccount(readFileSync(file, "utf8").trim()).address}`);
