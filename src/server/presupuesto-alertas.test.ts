import { describe, expect, it } from "vitest";
import { alertLevel, budgetConfig } from "./budget";
import { limitUsdToClp, usdToClp } from "@/ai/pricing";

describe("cierre A5: configuración económica", () => {
  it("avisos al 50, 75 y 90 % del presupuesto global (y 100 % al tope)", () => {
    expect([0, 24.9, 25, 37.5, 44.9, 45, 50, 60].map((u) => alertLevel(u, 50))).toEqual([0, 0, 50, 75, 75, 90, 100, 100]);
    expect(alertLevel(10, 0)).toBe(0);
  });
  it("estimaciones a $1.100 por dólar sin cambiar los límites vigentes", () => {
    expect(usdToClp({})).toBe(1100);
    expect(limitUsdToClp({})).toBe(950);
    const c = budgetConfig({});
    expect(c.projectUsd).toBe(50);
    expect(c.blockUsd).toBe(50);
    expect(c.userUsd).toBeCloseTo(300 / 950, 6);
    // Cambiar la referencia de estimaciones no mueve el tope por persona.
    expect(budgetConfig({ AI_USD_CLP: "1300" }).userUsd).toBeCloseTo(300 / 950, 6);
  });
  it("el endpoint de la vigilancia exige token y no existe sin él", async () => {
    const { GET } = await import("@/app/api/ops/presupuesto-ia/route");
    const prev = process.env.E4F_OPS_TOKEN;
    try {
      delete process.env.E4F_OPS_TOKEN;
      expect((await GET(new Request("http://x/api/ops/presupuesto-ia"))).status).toBe(404);
      process.env.E4F_OPS_TOKEN = "t".repeat(32);
      expect((await GET(new Request("http://x/api/ops/presupuesto-ia", { headers: { "x-e4f-ops": "malo" } }))).status).toBe(404);
      const ok = await GET(new Request("http://x/api/ops/presupuesto-ia", { headers: { "x-e4f-ops": "t".repeat(32) } }));
      expect(ok.status).toBe(200);
      expect(Object.keys(await ok.json()).sort()).toEqual(["bloqueado", "mes", "nivel", "tope_usd", "usado_pct"]);
    } finally {
      if (prev === undefined) delete process.env.E4F_OPS_TOKEN;
      else process.env.E4F_OPS_TOKEN = prev;
    }
  });
});
