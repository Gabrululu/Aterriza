// Optionally send a web account test USDC. Only deployments made before the
// activation link also get their roles handed over here.
//
//   pnpm run handoff <address> [usdc]
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const [to, amount] = process.argv.slice(2);
if (!/^[GC][A-Z2-7]{55}$/.test(to ?? "")) {
  console.error("usage: pnpm run handoff <G... or C... address> [usdc]");
  process.exit(1);
}
const d = JSON.parse(readFileSync(new URL("../web/src/deployment.json", import.meta.url), "utf8"));
const invoke = (id, ...args) =>
  execFileSync("stellar", ["contract", "invoke", "--id", id, "--source-account", "organizer", "--network", "testnet", "--", ...args],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

if (amount) {
  const stroops = String(Math.round(Number(amount) * 1e7));
  const from = execFileSync("stellar", ["keys", "address", "organizer"], { encoding: "utf8" }).trim();
  try {
    invoke(d.token, "transfer", "--from", from, "--to", to, "--amount", stroops);
  } catch {
    // Newer CLIs name the destination argument after its muxed type.
    invoke(d.token, "transfer", "--from", from, "--to_muxed", to, "--amount", stroops);
  }
  console.log(`sent ${amount} USDC to ${to}`);
}
if (d.activation) {
  console.log("Roles are not handed over here: open the activation link printed by `pnpm run deploy`.");
} else {
  invoke(d.market, "set_admin", "--admin", to);
  invoke(d.credential, "set_issuer", "--new_issuer", to);
  console.log(`${to} is now circle admin and credential issuer`);
}
