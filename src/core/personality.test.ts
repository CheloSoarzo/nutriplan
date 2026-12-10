import { describe, expect, it } from "vitest";
import { DEFAULT_PROFILE, render, type CommunicationProfile, type MessageKey } from "./personality";

const KEYS: MessageKey[] = ["saludo", "intro_asistente", "almuerzo_pendiente", "entreno_completado", "entreno_sin_cambio", "regreso", "foto_confirmada"];
const vars = { tipo: "fuerza", kcal: "2.160", carbs: 60 };

const sinFiltro = (p: Partial<CommunicationProfile>): CommunicationProfile => ({
  ...DEFAULT_PROFILE,
  style: "sinfiltro",
  swearLevel: 3,
  situationalSwearing: true,
  adultConfirmed: true,
  ...p,
});

const GENDERED = ["wn", "weón", "weona", "compadre", "hermano", "maestro", "crack", "amiga", "reina", "seca", "cabra", "culiao"];
const has = (s: string, w: string) => new RegExp(`(^|[^\\p{L}])${w}([^\\p{L}]|$)`, "iu").test(s);

describe("motor de personalidad", () => {
  it("con trato neutro no usa apelativos con género", () => {
    const p = sinFiltro({ treatment: "neutro", authorizedTerms: GENDERED });
    for (const k of KEYS) for (const w of GENDERED) expect(has(render(k, p, vars), w)).toBe(false);
  });

  it("solo usa apelativos autorizados", () => {
    const p = sinFiltro({ treatment: "masculino", authorizedTerms: ["compadre"] });
    for (const k of KEYS) {
      const out = render(k, p, vars);
      for (const w of GENDERED.filter((g) => g !== "compadre")) expect(has(out, w)).toBe(false);
    }
  });

  it("«weona» solo con autorización explícita y adulta confirmada", () => {
    const base = sinFiltro({ treatment: "femenino", authorizedTerms: ["weona"] });
    expect(has(render("almuerzo_pendiente", base, vars), "weona")).toBe(true);
    expect(has(render("almuerzo_pendiente", { ...base, adultConfirmed: false }, vars), "weona")).toBe(false);
    expect(has(render("almuerzo_pendiente", { ...base, authorizedTerms: [] }, vars), "weona")).toBe(false);
  });

  it("«culiao» exige autorización separada y «culia» nunca aparece", () => {
    const p = sinFiltro({ treatment: "masculino", authorizedTerms: ["culiao"] });
    expect(has(render("entreno_completado", p, vars), "culiao")).toBe(false);
    expect(has(render("entreno_completado", { ...p, strongTermConsent: true }, vars), "culiao")).toBe(true);
    const f = sinFiltro({ treatment: "femenino", authorizedTerms: ["culia", "weona"], strongTermConsent: true });
    for (const k of KEYS) expect(has(render(k, f, vars), "culia")).toBe(false);
  });

  it("las palabras bloqueadas nunca aparecen", () => {
    const p = sinFiltro({ treatment: "masculino", authorizedTerms: ["wn", "compadre"], blockedWords: ["wn"] });
    for (const k of KEYS) expect(has(render(k, p, vars), "wn")).toBe(false);
  });

  it("las notificaciones push no llevan garabatos ni apelativos fuertes", () => {
    const p = sinFiltro({ treatment: "masculino", authorizedTerms: GENDERED, strongTermConsent: true });
    for (const k of KEYS) {
      const out = render(k, p, vars, { channel: "push" });
      for (const w of ["wn", "weón", "culiao", "ctm", "puta la wea", "por la chucha"]) expect(has(out, w)).toBe(false);
    }
  });

  it("ante riesgo usa el estilo Profesional", () => {
    const p = sinFiltro({ treatment: "masculino", authorizedTerms: ["wn"] });
    expect(render("almuerzo_pendiente", p, vars, { risk: true })).toBe("Aún no registras el almuerzo. ¿Quieres hacerlo ahora?");
  });

  it("los números del motor llegan intactos en todos los estilos", () => {
    for (const style of ["profesional", "amigable", "divertido", "chileno", "sinfiltro"] as const) {
      const out = render("entreno_completado", { ...sinFiltro({}), style }, vars);
      expect(out).toContain("60 g");
    }
  });

  it("el trato no depende del sexo de los cálculos: neutro usa forma neutra", () => {
    const out = render("regreso", { ...DEFAULT_PROFILE, style: "profesional", treatment: "neutro" }, vars);
    expect(out).toContain("Te damos la bienvenida");
  });
  it("las variantes rotan para no repetir el mismo remate y todas respetan las reglas", () => {
    const p = { ...DEFAULT_PROFILE, style: "chileno" as const };
    const saludos = new Set([0, 1, 2].map((v) => render("saludo", p, vars, { variant: v })));
    expect(saludos.size).toBeGreaterThan(1);
    for (const v of [0, 1, 2]) {
      for (const k of KEYS) {
        const out = render(k, sinFiltro({ treatment: "neutro", authorizedTerms: [] }), vars, { variant: v });
        for (const w of GENDERED) expect(has(out, w)).toBe(false);
        const push = render(k, sinFiltro({ authorizedTerms: ["wn"] }), vars, { channel: "push", variant: v });
        for (const w of ["wn", "weón", "culiao", "puta la wea"]) expect(has(push, w)).toBe(false);
      }
    }
  });

  it("el saludo es corto y sin números", () => {
    for (const style of ["profesional", "amigable", "divertido", "chileno", "sinfiltro"] as const) {
      const out = render("saludo", { ...DEFAULT_PROFILE, style }, vars);
      expect(out.length).toBeLessThanOrEqual(30);
      expect(out).not.toMatch(/\d/);
    }
  });
});
