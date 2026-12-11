import { describe, expect, it } from "vitest";
import { accessMode, accessState, extendPaid, initialAccess, trialDays } from "./access";

const now = new Date("2026-12-11T12:00:00Z");
const days = (n: number) => new Date(now.getTime() + n * 86_400_000);

describe("habilitación de cuentas", () => {
  it("prueba de 14 días y luego bloquea", () => {
    const row = initialAccess(days(-3), "trial", 14);
    expect(accessState(row, { now })).toMatchObject({ allowed: true, kind: "trial" });
    expect(accessState(row, { now: days(12) })).toMatchObject({ allowed: false, kind: "trial_over" });
  });
  it("modo cerrado: espera activación desde el inicio", () => {
    const row = initialAccess(now, "closed", 14);
    expect(accessState(row, { now, mode: "closed" })).toMatchObject({ allowed: false, kind: "pending" });
  });
  it("modo abierto: entra salvo suspendida", () => {
    const row = initialAccess(days(-30), "open", 14);
    expect(accessState(row, { now, mode: "open" }).allowed).toBe(true);
    expect(accessState({ ...row, status: "suspended" }, { now, mode: "open" }).allowed).toBe(false);
  });
  it("activa con fecha de pago vence sola; sin fecha no vence", () => {
    expect(accessState({ status: "active", trial_ends_at: null, paid_until: days(5) }, { now })).toMatchObject({ allowed: true, kind: "paid" });
    expect(accessState({ status: "active", trial_ends_at: null, paid_until: days(-1) }, { now })).toMatchObject({ allowed: false, kind: "paid_over" });
    expect(accessState({ status: "active", trial_ends_at: null, paid_until: null }, { now })).toMatchObject({ allowed: true, kind: "active" });
  });
  it("la administración siempre entra", () => {
    expect(accessState({ status: "suspended", trial_ends_at: null, paid_until: null }, { now, admin: true }).allowed).toBe(true);
  });
  it("extender el pago suma desde la fecha vigente o desde hoy", () => {
    expect(extendPaid(days(10), 30, now)).toEqual(days(40));
    expect(extendPaid(days(-10), 30, now)).toEqual(days(30));
    expect(extendPaid(null, 30, now)).toEqual(days(30));
  });
  it("lee la configuración", () => {
    expect(accessMode({})).toBe("trial");
    expect(accessMode({ ACCESS_MODE: "closed" })).toBe("closed");
    expect(trialDays({})).toBe(14);
    expect(trialDays({ ACCESS_TRIAL_DAYS: "7" })).toBe(7);
  });
});
