import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  // Las pruebas crean muchas cuentas desde la misma máquina: sin los topes antiabuso diarios (se prueban aparte con
  // valores propios en signup-guard.db.test.ts).
  test: { include: ["src/**/*.test.ts"], environment: "node", env: { SIGNUP_MAX_PER_DAY: "1000000", SIGNUP_MAX_PER_IP_DAY: "1000000", SIGNUP_LINKS_PER_IP_HOUR: "1000000", SIGNUP_LINKS_PER_EMAIL_HOUR: "1000" } },
});
