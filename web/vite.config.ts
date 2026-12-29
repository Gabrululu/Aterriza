import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath, URL } from "node:url";

/**
 * Prize links are `/premio#/claim/…`. Apps that draw link previews never see what
 * follows `#`, so `/premio` is the same app in a file with its own preview tags.
 */
function prizePage(): Plugin {
  let outDir = "";
  return {
    name: "aterriza-prize-page",
    apply: "build",
    configResolved: (c) => {
      outDir = resolve(c.root, c.build.outDir);
    },
    closeBundle() {
      let html = readFileSync(`${outDir}/index.html`, "utf8");
      const swap = (from: string, to: string) => {
        if (!html.includes(from)) throw new Error(`prize page: "${from}" is not in index.html`);
        html = html.replaceAll(from, to);
      };
      swap("Aterriza · Tu premio en tu moneda", "¡Te llegó un premio! · Aterriza");
      swap("Cobra el premio de tu evento en tu moneda, en la bodega de tu barrio.", "Ábrelo y cóbralo en la bodega de tu barrio. Es solo tuyo: no reenvíes este link.");
      swap("/og/aterriza.png", "/og/premio.png");
      swap('workers.dev/" />', 'workers.dev/premio" />');
      writeFileSync(`${outDir}/premio.html`, html);
    },
  };
}

export default defineConfig({
  plugins: [react(), prizePage()],
  define: { global: "globalThis" },
  resolve: {
    alias: {
      buffer: fileURLToPath(new URL("./node_modules/buffer/index.js", import.meta.url)),
      "@creit.tech/stellar-wallets-kit": fileURLToPath(new URL("./src/pilot/no-wallets-kit.ts", import.meta.url)),
    },
    dedupe: ["@stellar/stellar-sdk"],
  },
  optimizeDeps: {
    include: ["buffer", "@stellar/stellar-sdk", "@stellar/stellar-sdk/rpc"],
  },
  build: {
    commonjsOptions: {
      include: [/node_modules/, /smart-account-kit/, /smart-account-kit-bindings/],
      transformMixedEsModules: true,
    },
  },
});
