import { describe, expect, it } from "vitest";
import { onboardingOf } from "./onboarding";
import { CONSENT_VERSION, foldConsents } from "./consent";

const T = "2026-12-13";
const body = {
  name: "A", birthDate: "1990-01-01", sex: "femenino", heightCm: 165, weightKg: 60, goal: "Comer mejor",
  sports: [], restrictions: [], allergies: "", dislikes: "", mealsPerDay: "4", health: [], competition: null, updatedAt: "",
};
const now = new Date("2026-12-13T10:00:00Z");
const granted = foldConsents([{ kind: "datos_salud", granted: true, version: CONSENT_VERSION.datos_salud, created_at: now }]);
const none = foldConsents([]);

describe("onboarding validado en el servidor", () => {
  it("cuenta nueva: perfil primero", () => {
    expect(onboardingOf({}, none, T)).toEqual({ status: "pendiente", next: "/anamnesis" });
  });
  it("perfil inválido (menor de edad o datos absurdos) obliga a actualizar", () => {
    expect(onboardingOf({ body: { ...body, birthDate: "2015-01-01" } }, granted, T).status).toBe("requiere_actualizacion");
  });
  it("cuenta existente con perfil pero sin consentimiento: solo el paso de privacidad", () => {
    expect(onboardingOf({ body, profile: {} }, none, T)).toEqual({ status: "pendiente_consentimiento", next: "/anamnesis?paso=privacidad" });
  });
  it("consentimiento con texto antiguo: se vuelve a pedir", () => {
    const old = foldConsents([{ kind: "datos_salud", granted: true, version: "2020-01-01", created_at: now }]);
    expect(onboardingOf({ body, profile: {} }, old, T).status).toBe("requiere_actualizacion");
  });
  it("revocar el consentimiento vuelve a cerrar la app", () => {
    const revoked = foldConsents([
      { kind: "datos_salud", granted: true, version: CONSENT_VERSION.datos_salud, created_at: now },
      { kind: "datos_salud", granted: false, version: CONSENT_VERSION.datos_salud, created_at: new Date(now.getTime() + 1000) },
    ]);
    expect(onboardingOf({ body, profile: {} }, revoked, T).status).toBe("pendiente_consentimiento");
  });
  it("sin trato elegido: personalidad; con todo: completo", () => {
    expect(onboardingOf({ body }, granted, T).next).toBe("/personalidad");
    expect(onboardingOf({ body, profile: {} }, granted, T)).toEqual({ status: "completo", next: null });
  });
});
