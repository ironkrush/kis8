import { defineConfig } from "@playwright/test";

// Uses the database in .env.local, and only when KIS8_ENV=test. Run `npm run build` first.
export default defineConfig({
  testDir: "tests/e2e",
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 12_000 },
  // Microsoft Edge comes with Windows, so no browser download is needed.
  use: { channel: "msedge", baseURL: "http://localhost:3123", trace: "retain-on-failure" },
  webServer: { command: "npm run start -- -p 3123", url: "http://localhost:3123", reuseExistingServer: false },
});
