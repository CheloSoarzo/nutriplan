import { defineConfig } from "vitest/config";
import path from "node:path";

// Prueba controlada de Gemini real (puesta en marcha, punto 5). Solo se ejecuta a mano, nunca en CI:
//   GEMINI_PRUEBA=1 GEMINI_PRUEBA_KEY_FILE=… npx vitest run -c tests/gemini-real/vitest.config.mts
export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "../../src") } },
  test: { include: ["tests/gemini-real/**/*.test.ts"], environment: "node", testTimeout: 30 * 60_000 },
});
