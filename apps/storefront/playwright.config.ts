import { defineConfig, devices } from "@playwright/test";

const LAUNCHED_PORT = 8791;
const PRELAUNCH_PORT = 8792;
const chrome = devices["Desktop Chrome"];

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  reporter: [["list"]],
  use: { trace: "off" },
  projects: [
    { name: "mobile", testIgnore: /prelaunch/, use: { ...chrome, viewport: { width: 390, height: 844 }, baseURL: `http://localhost:${LAUNCHED_PORT}` } },
    { name: "desktop", testIgnore: /prelaunch/, use: { ...chrome, viewport: { width: 1280, height: 900 }, baseURL: `http://localhost:${LAUNCHED_PORT}` } },
    { name: "prelaunch", testMatch: /prelaunch/, use: { ...chrome, baseURL: `http://localhost:${PRELAUNCH_PORT}` } },
  ],
  webServer: [
    { command: `npm run db:e2e >/dev/null && npx wrangler dev --port ${LAUNCHED_PORT} --local-upstream localhost:${LAUNCHED_PORT} --persist-to .wrangler/e2e`, url: `http://localhost:${LAUNCHED_PORT}/health`, timeout: 120_000 },
    { command: `npx wrangler dev --port ${PRELAUNCH_PORT} --local-upstream localhost:${PRELAUNCH_PORT} --var LAUNCHED:false --inspector-port 9330 --persist-to .wrangler/e2e-prelaunch`, url: `http://localhost:${PRELAUNCH_PORT}/health`, timeout: 120_000 },
  ],
});
