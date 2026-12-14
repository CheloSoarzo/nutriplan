import { describe, expect, it } from "vitest";
import { adminActor, auditDetail, systemActor } from "./admin-audit";

describe("registro de auditoría: detalle acotado", () => {
  it("descarta claves no previstas, objetos y textos largos", () => {
    const d = auditDetail({
      estado_antes: "trial",
      dias: 30,
      nota: "diabetes tipo 2", // clave no prevista: nunca se guarda
      token: "abc",
      motivo: "x".repeat(500),
      version: { anidado: true },
      vence_antes: new Date("2026-12-01T00:00:00Z"),
    });
    expect(d).toEqual({ estado_antes: "trial", dias: 30, motivo: "x".repeat(64), vence_antes: "2026-12-01T00:00:00.000Z" });
  });
  it("identifica a la administración por id y correo, y a los procesos como sistema", () => {
    expect(adminActor({ id: "u1", email: " Chelo@Eat4fun.cl " })).toEqual({ id: "u1", label: "admin:chelo@eat4fun.cl" });
    expect(systemActor("mercadopago")).toEqual({ id: null, label: "sistema:mercadopago" });
  });
});
