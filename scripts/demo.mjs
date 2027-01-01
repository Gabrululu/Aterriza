// `pnpm demo`: the web app and a local relayer against the contracts already on testnet.
// The relayer gets a new account, funded by Friendbot, that lives only while this runs.
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { Keypair } from "@stellar/stellar-sdk";

const root = fileURLToPath(new URL("..", import.meta.url));
const friendbot = process.env.FRIENDBOT_URL ?? "https://friendbot.stellar.org";
const relayer = Keypair.random();

console.log("Funding a throwaway testnet account for the relayer...");
const funded = await fetch(`${friendbot}?addr=${relayer.publicKey()}`);
if (!funded.ok) {
  console.error(`Friendbot answered ${funded.status}. Wait a minute and run "pnpm demo" again.`);
  process.exit(1);
}

const children = [];
const stop = (code = 0) => {
  for (const child of children) child.kill();
  process.exit(code);
};
function run(cwd, args, env = {}) {
  const child = spawn(process.execPath, args, { cwd: `${root}${cwd}`, env: { ...process.env, ...env }, stdio: "inherit" });
  child.on("exit", (code) => stop(code ?? 1));
  children.push(child);
}
process.on("SIGINT", () => stop());
process.on("SIGTERM", () => stop());

run("relayer", ["server.mjs"], {
  RELAYER_SECRET: relayer.secret(),
  ALLOWED_ORIGIN: "http://localhost:5173",
  PORT: "8787",
});
run("web", ["node_modules/vite/bin/vite.js", "--port", "5173", "--strictPort"], {
  VITE_CLAIM_RELAYER_URL: "http://localhost:8787",
});
