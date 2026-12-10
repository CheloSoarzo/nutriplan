import { describe, expect, it } from "vitest";
import { DEFAULT_PROFILE, type CommunicationProfile } from "@/core/personality";
import { BODY_EVALS, MEASUREMENTS } from "@/mocks/demo";
import { SEED_TRAININGS, TODAY, buildDay } from "@/mocks/plan";
import { mealMacros } from "@/lib/meals";
import { allowedNumbers, enforceVocabulary, numbersIn, unverifiedNumbers } from "./guard";
import { respond } from "./orchestrator";
import { pickTools } from "./mock-provider";
import { runTool } from "./tools";
import { getProvider } from "./providers";
import type { ChatMessage, ChatProvider, ProviderReply, UserSnapshot } from "./types";

const snap: UserSnapshot = { today: TODAY, trainings: SEED_TRAININGS, bodyEvals: BODY_EVALS, measurements: MEASUREMENTS, overrides: {} };
const ask = (text: string) => ({ messages: [{ role: "user" as const, content: text }], snapshot: snap, profile: DEFAULT_PROFILE, consentExternal: false });

/** Proveedor falso que imita a un modelo con tool calling: sigue un guion de respuestas. */
function scripted(steps: ((msgs: ChatMessage[]) => ProviderReply)[], external = false): ChatProvider & { calls: ChatMessage[][] } {
  const calls: ChatMessage[][] = [];
  return {
    id: "falso",
    external,
    calls,
    async chat(msgs) {
      calls.push([...msgs]);
      const step = steps[Math.min(calls.length - 1, steps.length - 1)];
      return step(msgs);
    },
  };
}

describe("verificador de números", () => {
  it("normaliza miles y decimales chilenos", () => {
    expect(numbersIn("1.930 kcal y 2,5 g")).toEqual([1930, 2.5]);
  });
  it("detecta números inventados y tolera conteos y horas", () => {
    const allowed = allowedNumbers(['{"kcal":1930,"proteina_g":152}']);
    expect(unverifiedNumbers("Te quedan 1.930 kcal y 152 g de proteína a las 18:30, en 3 comidas.", allowed)).toEqual([]);
    expect(unverifiedNumbers("Te quedan 2.100 kcal.", allowed)).toEqual([2100]);
  });
});

describe("vocabulario autorizado", () => {
  const sinfiltro: CommunicationProfile = { ...DEFAULT_PROFILE, style: "sinfiltro", authorizedTerms: ["compadre"] };
  it("quita garabatos no autorizados y deja los autorizados", () => {
    const r = enforceVocabulary("Ya po compadre, ¡bien ahí, weón!", sinfiltro);
    expect(r.text).toContain("compadre");
    expect(r.text).not.toMatch(/weón/);
    expect(r.changed).toBe(true);
  });
  it("nunca deja términos prohibidos aunque el modelo los escriba", () => {
    expect(enforceVocabulary("culia, ctm, vamos", { ...sinfiltro, authorizedTerms: [] }).text).not.toMatch(/culia|ctm/);
  });
});

describe("herramientas del motor", () => {
  it("el resumen del día usa los mismos números que la pantalla", () => {
    const day = buildDay(TODAY, SEED_TRAININGS);
    const r = runTool("resumen_del_dia", {}, snap);
    expect((r.data as { objetivo: { kcal: number } }).objetivo.kcal).toBe(day.target.kcal);
  });
  it("el cambio de comida mantiene los macros de la original (±10 % kcal)", () => {
    const day = buildDay(TODAY, SEED_TRAININGS);
    const dinner = day.meals.find((m) => m.slot === "Cena")!;
    const r = runTool("proponer_cambio_comida", { momento: "Cena" }, snap);
    const action = r.actions?.[0];
    expect(action?.kind).toBe("swap");
    if (action?.kind !== "swap") return;
    expect(action.meal.title).not.toBe(dinner.title);
    const before = mealMacros(dinner).kcal;
    expect(Math.abs(mealMacros(action.meal).kcal - before) / before).toBeLessThan(0.1);
  });
  it("aplicar el cambio con overrides cambia la comida del día", () => {
    const r = runTool("proponer_cambio_comida", { momento: "Cena" }, snap);
    const a = r.actions![0];
    if (a.kind !== "swap") throw new Error();
    const day = buildDay(TODAY, SEED_TRAININGS, { [a.mealId]: a.meal });
    const dinner = day.meals.find((m) => m.slot === "Cena")!;
    expect(dinner.title).toBe(a.meal.title);
    expect(dinner.swapped).toBe(true);
  });
  it("proponer entrenamiento calcula el nuevo objetivo sin guardarlo", () => {
    const r = runTool("proponer_entrenamiento", { deporte: "Ciclismo", minutos: 120, fecha: "2026-12-11" }, snap);
    expect(r.actions?.[0].kind).toBe("addTraining");
    expect(r.summary).toMatch(/kcal/);
  });
});

describe("orquestador", () => {
  it("riesgo: responde el sistema sin llamar a la IA", async () => {
    const p = scripted([() => ({ content: "no debería", toolCalls: [] })]);
    const r = await respond(ask("tengo dolor en el pecho al entrenar"), { provider: p });
    expect(p.calls.length).toBe(0);
    expect(r.provider).toBe("sistema");
    expect(r.text).toMatch(/atención médica/);
  });

  it("la IA pide una herramienta y responde con los números del sistema", async () => {
    const day = buildDay(TODAY, SEED_TRAININGS);
    const p = scripted([
      () => ({ content: "", toolCalls: [{ id: "1", name: "resumen_del_dia", args: {} }] }),
      (msgs) => {
        const tool = JSON.parse(msgs[msgs.length - 1].role === "tool" ? msgs[msgs.length - 1].content : "{}");
        return { content: `Tu objetivo hoy es ${tool.datos.objetivo.kcal} kcal.`, toolCalls: [] };
      },
    ]);
    const r = await respond(ask("¿cuánto me toca hoy?"), { provider: p });
    expect(r.tools).toEqual(["resumen_del_dia"]);
    expect(r.verified).toBe(true);
    expect(numbersIn(r.text)).toContain(day.target.kcal);
  });

  it("si la IA inventa un número, reintenta y si insiste usa el resumen del sistema", async () => {
    const p = scripted([
      () => ({ content: "", toolCalls: [{ id: "1", name: "resumen_del_dia", args: {} }] }),
      () => ({ content: "Te quedan 9.999 kcal.", toolCalls: [] }),
      () => ({ content: "Te quedan 8.888 kcal.", toolCalls: [] }),
    ]);
    const r = await respond(ask("¿cuánto me queda?"), { provider: p });
    expect(p.calls.length).toBe(3);
    expect(r.verified).toBe(false);
    expect(r.text).not.toMatch(/9\.999|8\.888/);
    expect(r.text).toMatch(/kcal/);
  });

  it("no envía datos a un proveedor externo sin consentimiento", async () => {
    const p = scripted([() => ({ content: "hola", toolCalls: [] })], true);
    const r = await respond(ask("¿qué ceno?"), { provider: p });
    expect(p.calls.length).toBe(0);
    expect(r.provider).toBe("mock");
    expect(r.notice).toMatch(/nube/);
  });

  it("si el proveedor falla, responde el modo simulado", async () => {
    const p: ChatProvider = { id: "ollama", external: false, chat: async () => { throw new Error("apagado"); } };
    const r = await respond(ask("cámbiame la cena"), { provider: p });
    expect(r.provider).toBe("mock");
    expect(r.actions[0]?.kind).toBe("swap");
    expect(r.notice).toMatch(/ollama/);
  });

  it("el prompt lleva el contexto mínimo, sin nombre completo ni anamnesis", async () => {
    const p = scripted([() => ({ content: "Listo.", toolCalls: [] })]);
    await respond(ask("hola"), { provider: p });
    const system = p.calls[0][0].content;
    expect(system).toContain("CONTEXTO DEL DÍA");
    expect(system).not.toMatch(/anamnesis|patolog|alergia/i);
  });

  it("el modo simulado elige herramientas por intención", () => {
    expect(pickTools("cámbiame el almuerzo")[0]).toMatchObject({ name: "proponer_cambio_comida", args: { momento: "Almuerzo" } });
    expect(pickTools("¿qué como antes de pedalear?")[0].name).toBe("estrategia_entrenamiento");
    expect(pickTools("almorcé porotos con riendas")[0].name).toBe("estimar_comida_texto");
    expect(pickTools("mañana voy a correr 60 min")[0]).toMatchObject({ name: "proponer_entrenamiento", args: { deporte: "Running", minutos: 60 } });
  });
});

describe("proveedores", () => {
  it("AI_PROVIDER=mock no usa red", async () => {
    expect((await getProvider({ AI_PROVIDER: "mock" })).id).toBe("mock");
  });
  it("los proveedores en la nube se marcan como externos", async () => {
    expect((await getProvider({ AI_PROVIDER: "groq", GROQ_API_KEY: "x" })).external).toBe(true);
    expect((await getProvider({ AI_PROVIDER: "ollama" })).external).toBe(false);
  });
});

describe("otra opción", () => {
  it("propone la siguiente alternativa de la misma comida", async () => {
    const first = await respond(ask("Cámbiame el almuerzo"), { env: { AI_PROVIDER: "mock" } });
    const second = await respond({ ...ask(""), messages: [
      { role: "user", content: "Cámbiame el almuerzo" },
      { role: "assistant", content: first.text },
      { role: "user", content: "Otra opción" },
    ] }, { env: { AI_PROVIDER: "mock" } });
    expect(first.actions[0].label).toMatch(/^Cambiar almuerzo/);
    expect(second.actions[0].label).toMatch(/^Cambiar almuerzo/);
    expect(second.actions[0].label).not.toBe(first.actions[0].label);
  });
});

describe("formato compatible con OpenAI (Ollama, Groq, Gemini, Cloudflare)", () => {
  it("envía herramientas, recibe tool_calls y quita el razonamiento <think>", async () => {
    const { createServer } = await import("node:http");
    const bodies: { messages: { role: string; content: string | null; tool_calls?: unknown[] }[]; tools?: unknown[]; model: string }[] = [];
    const server = createServer((req, res) => {
      let raw = "";
      req.on("data", (c) => (raw += c));
      req.on("end", () => {
        const body = JSON.parse(raw);
        bodies.push(body);
        const last = body.messages[body.messages.length - 1];
        const message =
          last.role === "tool"
            ? { role: "assistant", content: `<think>calculando</think>Tu objetivo es ${JSON.parse(last.content).datos.objetivo.kcal} kcal.` }
            : { role: "assistant", content: null, tool_calls: [{ id: "c1", type: "function", function: { name: "resumen_del_dia", arguments: "{}" } }] };
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ choices: [{ message }] }));
      });
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
    const port = (server.address() as { port: number }).port;
    try {
      const provider = await getProvider({ AI_PROVIDER: "ollama", OLLAMA_URL: `http://127.0.0.1:${port}` });
      const r = await respond(ask("¿cuánto me toca hoy?"), { provider });
      expect(r.provider).toBe("ollama");
      expect(r.verified).toBe(true);
      expect(r.text).not.toContain("think");
      expect(r.text).toBe(`Tu objetivo es ${buildDay(TODAY, SEED_TRAININGS).target.kcal} kcal.`);
      expect(bodies[0].model).toBe("qwen3:8b");
      expect(bodies[0].tools?.length).toBeGreaterThan(0);
      expect(bodies[0].messages[0].content).toContain("/no_think");
      expect(bodies[1].messages.some((m) => m.role === "tool")).toBe(true);
      expect(bodies[1].messages.some((m) => m.role === "assistant" && m.tool_calls?.length)).toBe(true);
    } finally {
      server.close();
    }
  });
});
