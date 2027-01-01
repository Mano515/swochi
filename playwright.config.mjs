import { defineConfig, chromium } from "@playwright/test";
import fs from "node:fs";

const binairePlaywrightExiste = fs.existsSync(chromium.executablePath());

export default defineConfig({
  testDir: "./e2e",
  timeout: 45_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1, // les émulateurs sont vidés avant chaque test
  retries: 0,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:4173",
    viewport: { width: 1280, height: 860 },
    acceptDownloads: true,
    ...(binairePlaywrightExiste ? {} : { channel: "chrome" }),
  },
  webServer: {
    command: "node scripts/serveur-e2e.mjs",
    url: "http://127.0.0.1:4173",
    reuseExistingServer: !process.env.CI,
    timeout: 15_000,
  },
});
