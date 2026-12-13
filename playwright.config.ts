import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  use: { baseURL: "http://localhost:3000", ...devices["iPhone 15 Pro"], browserName: "chromium", locale: "es-CL" },
  webServer: { command: "npm run start", env: {
      AI_PROVIDER: "mock",
      AI_LIMIT_PER_MINUTE: "100",
      MAIL_MODE: "local",
      AUTH_RATE_LIMIT: "0",
      ADMIN_EMAILS: "@ejemplo.cl",
      BETTER_AUTH_URL: "http://localhost:3000",
      BETTER_AUTH_SECRET: "e2e-solo-pruebas-no-usar-en-produccion-0123456789",
      DATABASE_URL: process.env.DATABASE_URL ?? "postgres://eat4fun:eat4fun_dev@127.0.0.1:5432/eat4fun",
    }, url: "http://localhost:3000", reuseExistingServer: true, timeout: 120_000 },
});
