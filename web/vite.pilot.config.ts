// Builds only the mainnet pilot, as its own site: dist-pilot/index.html.
//   VITE_RELAYER_URL=https://<your relayer> pnpm --filter aterriza-web build:pilot
//   npx wrangler deploy -c wrangler.pilot.jsonc
import { Plugin, defineConfig, mergeConfig } from "vite";
import { existsSync, renameSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import base from "./vite.config";

// Cloudflare response headers. Nobody may put the sell button inside their own page.
const HEADERS = `/*
  Content-Security-Policy: frame-ancestors 'none'; object-src 'none'; base-uri 'self'
  X-Frame-Options: DENY
  X-Content-Type-Options: nosniff
  Permissions-Policy: camera=(), microphone=(), geolocation=()
`;

const asIndex = (): Plugin => ({
  name: "aterriza-pilot-index",
  closeBundle() {
    const html = resolve(__dirname, "dist-pilot/pilot.html");
    if (existsSync(html)) renameSync(html, resolve(__dirname, "dist-pilot/index.html"));
    if (existsSync(resolve(__dirname, "dist-pilot"))) writeFileSync(resolve(__dirname, "dist-pilot/_headers"), HEADERS);
  },
});

// The testnet app's own page plugin does not apply here.
const { plugins = [], ...rest } = base;
export default mergeConfig(
  { ...rest, plugins: plugins.filter((p) => !(p && "name" in p && p.name === "aterriza-prize-page")) },
  defineConfig({
    // Its own icons and preview image: nothing of the testnet site is published here.
    publicDir: resolve(__dirname, "public-pilot"),
    plugins: [asIndex()],
    build: { outDir: "dist-pilot", rollupOptions: { input: resolve(__dirname, "pilot.html") } },
  }),
);
