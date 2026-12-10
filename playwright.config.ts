import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  use: { baseURL: "http://localhost:3000", ...devices["iPhone 15 Pro"], browserName: "chromium" },
  webServer: { command: "npm run start", env: { AI_PROVIDER: "mock" }, url: "http://localhost:3000", reuseExistingServer: true, timeout: 120_000 },
});
