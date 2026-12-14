import { defineConfig, devices } from "@playwright/test";

// Fase E3: E2E_BROWSER=firefox|webkit corre la misma suite en Firefox o en WebKit (motor de Safari, perfil de iPhone).
// La suite está escrita para el teléfono (navegación inferior, «Registro rápido»); Firefox no admite `isMobile`, así que
// usa el mismo tamaño de pantalla de teléfono con toque (como Firefox en Android). El escritorio se prueba aparte en
// d.spec.ts con contextos de 1440 px. Es emulación: no reemplaza probar en Safari ni en equipos reales.
const browser = process.env.E2E_BROWSER ?? "chromium";
const iphone = devices["iPhone 15 Pro"];
const device =
  browser === "firefox"
    ? { viewport: iphone.viewport, deviceScaleFactor: iphone.deviceScaleFactor, hasTouch: true }
    : iphone;

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  use: { baseURL: "http://localhost:3000", ...device, browserName: browser as "chromium" | "firefox" | "webkit", locale: "es-CL" },
  webServer: { command: "npm run start", env: {
      AI_PROVIDER: "mock",
      AI_LIMIT_PER_MINUTE: "100",
      MAIL_MODE: "local",
      AUTH_RATE_LIMIT: "0",
      // La suite crea cientos de cuentas desde la misma máquina: sin el tope diario de cuentas nuevas.
      SIGNUP_MAX_PER_DAY: "1000000",
      SIGNUP_LINKS_PER_EMAIL_HOUR: "1000",
      SIGNUP_LINKS_PER_IP_HOUR: "1000000",
      SIGNUP_MAX_PER_IP_DAY: "1000000",
      // Fase E: administración solo por correos completos (un dominio ya no da administración).
      ADMIN_EMAILS: ["panel", "org-light", "org-dark", "ia-light", "ia-dark", "ia-flujo"].map((t) => `e2e-admin-${t}@ejemplo.cl`).join(","),
      BETTER_AUTH_URL: "http://localhost:3000",
      BETTER_AUTH_SECRET: "e2e-solo-pruebas-no-usar-en-produccion-0123456789",
      DATABASE_URL: process.env.DATABASE_URL ?? "postgres://eat4fun:eat4fun_dev@127.0.0.1:5432/eat4fun",
    }, url: "http://localhost:3000", reuseExistingServer: true, timeout: 120_000 },
});
