import { defineConfig, devices } from "@playwright/test";

const PORT = 8796;
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: { trace: "off", baseURL: `http://localhost:${PORT}`, ...devices["Desktop Chrome"], viewport: { width: 1280, height: 900 } },
  projects: [{ name: "admin" }],
  webServer: {
    command: `npm run db:e2e >/dev/null && npx wrangler dev --port ${PORT} --local-upstream localhost:${PORT} --var ENVIRONMENT:dev --persist-to .wrangler/e2e --inspector-port 9331`,
    url: `http://localhost:${PORT}/health`,
    timeout: 120_000,
  },
});
