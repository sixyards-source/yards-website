// @ts-check
import { defineConfig } from "astro/config";
import cloudflare from "@astrojs/cloudflare";

export default defineConfig({
  output: "server",
  adapter: cloudflare({ imageService: "passthrough" }),
  build: { inlineStylesheets: "never", assets: "_a" },
  vite: { build: { assetsInlineLimit: 0 } },
  session: false,
  devToolbar: { enabled: false },
  security: { checkOrigin: true },
});
