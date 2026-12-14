import { describe, expect, it } from "vitest";
import { dayFrom, planIntent } from "./plan-intents";
import { respond } from "./orchestrator";
import type { ChatProvider, UserSnapshot } from "./types";

// 2026-12-14 es lunes.
const base: UserSnapshot = { today: "2026-12-14", trainings: [], bodyEvals: [], measurements: [], overrides: {}, targets: null };
const plan = {
  id: "11111111-2222-3333-4444-555555555555",
  start: "2026-12-14",
  end: "2026-12-20",
  days: ["2026-12-14", "2026-12-15", "2026-12-16"].map((date) => ({
    date,
    meals: [
      { ref: `pl-x-v1-${date}-0`, slot: "desayuno", label: "Desayuno", title: "Avena con plátano", locked: false },
      { ref: `pl-x-v1-${date}-1`, slot: "almuerzo", label: "Almuerzo", title: "Porotos con riendas", locked: date === "2026-12-16" },
    ],
  })),
};
const withPlan = { ...base, plan };

describe("pedidos sobre la minuta (sin IA)", () => {
  it("fechas por nombre de día", () => {
    expect(dayFrom("el miercoles", "2026-12-14")).toBe("2026-12-16");
    expect(dayFrom("manana", "2026-12-14")).toBe("2026-12-15");
    expect(dayFrom("el lunes", "2026-12-14")).toBe("2026-12-14");
  });

  it("«Hazme una minuta para la próxima semana» abre el generador con período e inicio", () => {
    const r = planIntent("Hazme una minuta para la próxima semana", base)!;
    expect(r.intent).toBe("generar_minuta");
    expect(r.actions[0]).toEqual({ kind: "open", label: "Revisar y generar", href: "/plan/generar?periodo=semana&inicio=2026-12-21" });
    expect(planIntent("Arma una minuta para el mes", base)!.actions[0]).toMatchObject({ href: expect.stringContaining("periodo=mes") });
  });

  it("con el plan bloqueado por salud no ofrece generar", () => {
    const r = planIntent("Hazme una minuta", { ...base, planBlocked: true })!;
    expect(r.actions[0].kind === "open" && r.actions[0].href).toBe("/anamnesis");
  });

  it("«Cambia el almuerzo del miércoles» lleva a esa comida guardada", () => {
    const r = planIntent("Cambia el almuerzo del miércoles", withPlan)!;
    expect(r.intent).toBe("cambiar_comida_minuta");
    expect(r.actions[0]).toMatchObject({ kind: "open" });
    expect((r.actions[0] as { href: string }).href).toMatch(/^\/comida\/pl-x-v1-2026-12-16-1\?cambiar=/);
    expect(r.text).toContain("la bloqueaste");
    expect(r.text).toContain("nada cambia hasta que lo confirmes");
  });

  it("sin minuta guardada propone generarla", () => {
    expect(planIntent("Cambia el almuerzo del miércoles", base)!.intent).toBe("sin_minuta");
    expect(planIntent("Descarga mi minuta", base)!.actions[0]).toMatchObject({ href: "/plan/generar" });
  });

  it("descargar y lista de compras", () => {
    expect(planIntent("Descarga mi minuta", withPlan)!.actions[0]).toMatchObject({ href: `/plan/descargar?minuta=${plan.id}&formato=A` });
    expect(planIntent("Quiero la minuta en pdf para el refrigerador", withPlan)!.actions[0]).toMatchObject({ href: expect.stringContaining("formato=B") });
    const c = planIntent("Muéstrame mi lista de supermercado", withPlan)!;
    expect(c.intent).toBe("ver_lista_compras");
    expect(c.actions[0]).toMatchObject({ href: "/compras" });
  });

  it("no captura preguntas que no son de la minuta", () => {
    expect(planIntent("¿Cuánta proteína llevo hoy?", withPlan)).toBeNull();
    expect(planIntent("Almorcé arroz con pollo", withPlan)).toBeNull();
    expect(planIntent("¿Qué como antes de entrenar?", withPlan)).toBeNull();
  });

  it("el asistente responde sin llamar al modelo y no dice que guardó algo", async () => {
    let calls = 0;
    const provider: ChatProvider = { id: "espia", external: true, chat: async () => { calls++; return { content: "x", toolCalls: [] }; } };
    const { reply, stats } = await respond(
      { messages: [{ role: "user", content: "Cambia el almuerzo del miércoles" }], snapshot: withPlan, profile: undefined as never, consentExternal: true },
      { provider, env: {} },
    );
    expect(calls).toBe(0);
    expect(stats.promptTokens).toBe(0);
    expect(reply.mode).toBe("sistema");
    expect(reply.text).not.toMatch(/guard[eé]|qued[oó] guardad|listo/i);
    expect(reply.actions[0].kind).toBe("open");
  });
});

describe("Modo vida real en el asistente (C3, sin IA)", () => {
  const cases: [string, string, string][] = [
    ["Tengo pollo y papas, ¿qué puedo cocinar?", "vida_real_cocina", "/vida-real/en-casa"],
    ["Hoy voy a comer sushi", "vida_real_fun", "/vida-real/fun"],
    ["No alcancé a cocinar", "vida_real_sin_tiempo", "/vida-real/sin-tiempo"],
    ["Quiero gastar menos esta semana", "vida_real_presupuesto", "/vida-real/presupuesto"],
    ["Me sobró arroz", "vida_real_sobras", "/despensa"],
    ["Mañana entreno dos horas", "vida_real_entrenamiento", "/vida-real/entrenamiento"],
    ["Quiero comer pizza el sábado", "vida_real_fun", "/vida-real/fun"],
    ["Organízame la cocina del domingo", "vida_real_meal_prep", "/meal-prep"],
    ["¿Qué me falta comprar?", "ver_lista_compras", "/compras"],
    ["Voy a almorzar afuera con la pega", "vida_real_afuera", "/vida-real/afuera"],
  ];
  for (const [text, intent, href] of cases)
    it(`«${text}»`, () => {
      const r = planIntent(text, withPlan)!;
      expect(r?.intent).toBe(intent);
      expect(r.actions.some((a) => a.kind === "open" && a.href === href)).toBe(true);
      // Nunca dice que algo quedó guardado ni propone compensar.
      expect(r.text.toLowerCase()).not.toMatch(/guard[ée]|qued[óo] (listo|guardad)|compensa(r|lo) con|ayun|quema/);
    });

  it("no llama al modelo: 0 tokens", async () => {
    let calls = 0;
    const provider: ChatProvider = { id: "espia", external: true, chat: async () => { calls++; return { content: "x", toolCalls: [] }; } };
    for (const text of ["Me sobró arroz", "Quiero comer pizza el sábado", "Organízame la cocina del domingo"]) {
      const { reply, stats } = await respond(
        { messages: [{ role: "user", content: text }], snapshot: withPlan, profile: undefined as never, consentExternal: true },
        { provider, env: {} },
      );
      expect(stats.promptTokens).toBe(0);
      expect(reply.mode).toBe("sistema");
    }
    expect(calls).toBe(0);
  });

  it("sigue reconociendo los pedidos de minuta de C2", () => {
    expect(planIntent("Hazme una minuta para la próxima semana", base)!.intent).toBe("generar_minuta");
    expect(planIntent("Cámbiame el almuerzo del miércoles", withPlan)!.intent).toBe("cambiar_comida_minuta");
  });
});

describe("pedidos del grupo «Comamos juntos» (fase C4, sin IA)", () => {
  const cases: [string, string, string][] = [
    ["Organiza nuestra alimentación de la próxima semana", "grupo_minuta", "/juntos/minuta"],
    ["Queremos comer lo mismo, pero distintas cantidades", "grupo_porciones", "/juntos"],
    ["Haz una lista de compras para los dos", "grupo_compras", "/juntos/compras"],
    ["¿Qué podemos cocinar con lo que tenemos?", "grupo_cocina", "/vida-real/en-casa?grupo=1"],
    ["Cambia solamente mi almuerzo", "grupo_cambiar_solo_mio", "/juntos/minuta"],
    ["Queremos comer sushi el viernes", "grupo_fun", "/juntos/minuta"],
    ["Organiza nuestro meal prep del domingo", "grupo_meal_prep", "/juntos/minuta"],
    ["Descarga nuestra minuta familiar", "grupo_descargar", "/juntos/minuta"],
  ];
  for (const [text, intent, href] of cases)
    it(`«${text}»`, () => {
      const r = planIntent(text, base)!;
      expect(r.intent).toBe(intent);
      expect(r.actions[0]).toMatchObject({ kind: "open", href });
      // Nunca afirma haber guardado nada ni menciona datos de otra persona.
      expect(r.text).not.toMatch(/guard[ée]|listo, ya|peso|kg\b/i);
    });
  it("los pedidos individuales siguen igual", () => {
    expect(planIntent("Descarga mi minuta", withPlan)!.intent).toBe("descargar_minuta");
    expect(planIntent("¿Qué puedo cocinar con lo que tengo?", base)!.intent).not.toMatch(/^grupo/);
    expect(planIntent("Muéstrame mi lista de supermercado", withPlan)!.intent).toBe("ver_lista_compras");
  });
});
