// @ts-check
import { defineConfig } from "astro/config";
import cloudflare from "@astrojs/cloudflare";

export default defineConfig({
  site: "https://sixyards.store",
  output: "server",
  adapter: cloudflare({ imageService: "passthrough" }),
  // Never inline CSS/JS: keeps CSP at 'self' with no 'unsafe-inline'.
  build: { inlineStylesheets: "never", assets: "_a" },
  vite: { build: { assetsInlineLimit: 0 } },
  session: false,
  devToolbar: { enabled: false },
});
