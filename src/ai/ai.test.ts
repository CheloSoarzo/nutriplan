import { describe, expect, it } from "vitest";
import { DEFAULT_PROFILE, type CommunicationProfile } from "@/core/personality";
import { BODY_EVALS, MEASUREMENTS } from "@/mocks/demo";
import { SEED_TRAININGS, buildDay, todayIso } from "@/mocks/plan";

const TODAY = todayIso();
import { mealMacros } from "@/lib/meals";
import {
  allowedNumbers,
  enforceVocabulary,
  numbersIn,
  unverifiedNumbers,
} from "./guard";
import {
  respond as respondFull,
  fillFigures,
  stripGreeting,
  validateFinal,
  externalAllowed,
} from "./orchestrator";
import { pickTools } from "./mock-provider";
import { claimsChange } from "./plan-intents";
import { TOOL_SPECS, contextFigures, excludedFoods, runTool } from "./tools";
import { getProvider } from "./providers";
import {
  ProviderError,
  type ChatMessage,
  type ChatProvider,
  type ProviderReply,
  type UserSnapshot,
} from "./types";

const respond = async (...a: Parameters<typeof respondFull>) =>
  (await respondFull(...a)).reply;
const MOCK = { env: { AI_PROVIDER: "mock" } };
const snap: UserSnapshot = {
  today: TODAY,
  trainings: SEED_TRAININGS,
  bodyEvals: BODY_EVALS,
  measurements: MEASUREMENTS,
  overrides: {},
};
const ask = (text: string) => ({
  messages: [{ role: "user" as const, content: text }],
  snapshot: snap,
  profile: DEFAULT_PROFILE,
  consentExternal: false,
});

/** Proveedor falso que imita a un modelo con tool calling: sigue un guion de respuestas. */
function scripted(
  steps: ((msgs: ChatMessage[]) => ProviderReply)[],
  external = false,
): ChatProvider & { calls: ChatMessage[][] } {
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
    expect(
      unverifiedNumbers(
        "Te quedan 1.930 kcal y 152 g de proteína a las 18:30, en 3 comidas.",
        allowed,
      ),
    ).toEqual([]);
    expect(unverifiedNumbers("Te quedan 2.100 kcal.", allowed)).toEqual([2100]);
  });
});

describe("vocabulario autorizado", () => {
  const sinfiltro: CommunicationProfile = {
    ...DEFAULT_PROFILE,
    style: "sinfiltro",
    authorizedTerms: ["compadre"],
  };
  it("quita garabatos no autorizados y deja los autorizados", () => {
    const r = enforceVocabulary("Ya po compadre, ¡bien ahí, weón!", sinfiltro);
    expect(r.text).toContain("compadre");
    expect(r.text).not.toMatch(/weón/);
    expect(r.changed).toBe(true);
  });
  it("nunca deja términos prohibidos aunque el modelo los escriba", () => {
    expect(
      enforceVocabulary("culia, ctm, vamos", {
        ...sinfiltro,
        authorizedTerms: [],
      }).text,
    ).not.toMatch(/culia|ctm/);
  });
});

describe("herramientas del motor", () => {
  it("el resumen del día usa los mismos números que la pantalla", () => {
    const day = buildDay(TODAY, SEED_TRAININGS);
    const r = runTool("resumen_del_dia", {}, snap);
    expect((r.data as { objetivo: { kcal: number } }).objetivo.kcal).toBe(
      day.target.kcal,
    );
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
    expect(
      Math.abs(mealMacros(action.meal).kcal - before) / before,
    ).toBeLessThan(0.1);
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
    const r = runTool(
      "proponer_entrenamiento",
      { deporte: "Ciclismo", minutos: 120, fecha: "2026-12-11" },
      snap,
    );
    expect(r.actions?.[0].kind).toBe("addTraining");
    expect(r.summary).toMatch(/kcal/);
  });
});

describe("orquestador", () => {
  it("riesgo: responde el sistema sin llamar a la IA", async () => {
    const p = scripted([() => ({ content: "no debería", toolCalls: [] })]);
    const r = await respond(ask("tengo dolor en el pecho al entrenar"), {
      provider: p,
    });
    expect(p.calls.length).toBe(0);
    expect(r.provider).toBe("sistema");
    expect(r.text).toMatch(/atención médica/);
  });

  it("la IA pide una herramienta y responde estructurado con {clave}; el sistema pone la cifra", async () => {
    const day = buildDay(TODAY, SEED_TRAININGS);
    const p = scripted([
      () => ({
        content: "",
        toolCalls: [{ id: "1", name: "resumen_del_dia", args: {} }],
      }),
      () => ({
        content: "",
        toolCalls: [
          {
            id: "2",
            name: "responder",
            args: {
              mensaje: "Tu objetivo hoy es {objetivo_kcal}.",
              sugerencias: ["¿Y mañana?"],
            },
          },
        ],
      }),
    ]);
    const r = await respond(ask("¿cuánto me toca hoy?"), { provider: p });
    expect(r.tools).toEqual(["resumen_del_dia"]);
    expect(r.structured).toBe(true);
    expect(r.mode).toBe("ia");
    expect(r.verified).toBe(true);
    expect(r.text).toBe(
      `Tu objetivo hoy es ${day.target.kcal.toLocaleString("es-CL")} kcal.`,
    );
    expect(r.suggestions).toEqual(["¿Y mañana?"]);
  });

  it("respuesta en texto plano con números del sistema: se acepta pero no cuenta como estructurada", async () => {
    const day = buildDay(TODAY, SEED_TRAININGS);
    const p = scripted([
      () => ({
        content: `Tu objetivo es ${day.target.kcal} kcal.`,
        toolCalls: [],
      }),
    ]);
    const r = await respond(ask("¿cuánto me toca?"), { provider: p });
    expect(r.structured).toBe(false);
    expect(r.mode).toBe("ia");
    expect(r.text).toContain("kcal");
  });

  it("clave inventada: reintenta una vez y si insiste responde el motor (marcado como respaldo)", async () => {
    const p = scripted([
      () => ({
        content: "",
        toolCalls: [{ id: "1", name: "resumen_del_dia", args: {} }],
      }),
      () => ({
        content: "",
        toolCalls: [
          {
            id: "2",
            name: "responder",
            args: { mensaje: "Te quedan {kcal_magicas}." },
          },
        ],
      }),
      () => ({
        content: "",
        toolCalls: [
          {
            id: "3",
            name: "responder",
            args: { mensaje: "Te quedan 1234 kcal." },
          },
        ],
      }),
    ]);
    const r = await respond(ask("¿cuánto me queda?"), { provider: p });
    expect(p.calls.length).toBe(3);
    expect(r.mode).toBe("respaldo");
    expect(r.text).not.toMatch(/kcal_magicas|1234/);
    expect(r.text).toMatch(/kcal/);
  });

  it("número escrito a mano en texto plano: usa el resumen del motor", async () => {
    const p = scripted([
      () => ({
        content: "",
        toolCalls: [{ id: "1", name: "resumen_del_dia", args: {} }],
      }),
      () => ({ content: "Te quedan 9.999 kcal.", toolCalls: [] }),
    ]);
    const r = await respond(ask("¿cuánto me queda?"), { provider: p });
    expect(r.verified).toBe(false);
    expect(r.mode).toBe("respaldo");
    expect(r.text).not.toMatch(/9\.999/);
  });

  it("con datos ficticios se usa el proveedor externo; con datos reales, solo si está verificado y hay permiso", async () => {
    const ext = scripted(
      [
        () => ({
          content: "",
          toolCalls: [
            { id: "1", name: "responder", args: { mensaje: "Listo." } },
          ],
        }),
      ],
      true,
    );
    expect(externalAllowed(ext, false, { AI_DATA_MODE: "ficticios" }).ok).toBe(
      true,
    );
    expect(externalAllowed(ext, true, { AI_DATA_MODE: "reales" }).ok).toBe(
      false,
    );
    expect(
      externalAllowed(ext, false, {
        AI_DATA_MODE: "reales",
        AI_VERIFIED_PROVIDERS: "falso",
      }).ok,
    ).toBe(false);
    expect(
      externalAllowed(ext, true, {
        AI_DATA_MODE: "reales",
        AI_VERIFIED_PROVIDERS: "falso",
        E4F_AI_PUBLIC: "1",
      }).ok,
    ).toBe(true);
    // A6: sin E4F_AI_PUBLIC=1 la IA en la nube queda apagada con datos reales, aunque esté verificada y haya permiso.
    expect(
      externalAllowed(ext, true, {
        AI_DATA_MODE: "reales",
        AI_VERIFIED_PROVIDERS: "falso",
      }).ok,
    ).toBe(false);
    const r = await respond(ask("¿qué ceno?"), {
      provider: ext,
      env: { AI_DATA_MODE: "reales" },
    });
    expect(ext.calls.length).toBe(0);
    expect(r.mode).toBe("respaldo");
    expect(r.notice).toMatch(/sin IA/);
  });

  it("si el proveedor falla (límite gratis), responde el respaldo y lo registra", async () => {
    const p: ChatProvider = {
      id: "groq",
      external: true,
      chat: async () => {
        throw new ProviderError("rate_limited", "429");
      },
    };
    const full = await respondFull(ask("cámbiame la cena"), {
      provider: p,
      env: {},
    });
    expect(full.reply.provider).toBe("mock");
    expect(full.reply.mode).toBe("respaldo");
    expect(full.reply.actions[0]?.kind).toBe("swap");
    expect(full.reply.notice).toMatch(/límite gratis/);
    expect(full.stats.error).toBe("rate_limited");
  });

  it("el prompt lleva el contexto mínimo y la memoria, sin anamnesis", async () => {
    const p = scripted([() => ({ content: "Listo.", toolCalls: [] })]);
    await respond(ask("hola"), { provider: p });
    const system = p.calls[0][0].content;
    expect(system).toContain("CONTEXTO DEL DÍA");
    expect(system).not.toMatch(/patolog|alergia|@/i);
  });

  it("el modo simulado elige herramientas por intención", () => {
    expect(pickTools("cámbiame el almuerzo")[0]).toMatchObject({
      name: "proponer_cambio_comida",
      args: { momento: "Almuerzo" },
    });
    expect(pickTools("¿qué como antes de pedalear?")[0].name).toBe(
      "estrategia_entrenamiento",
    );
    expect(pickTools("almorcé porotos con riendas")[0].name).toBe(
      "estimar_comida_texto",
    );
    expect(pickTools("mañana voy a correr 60 min")[0]).toMatchObject({
      name: "proponer_entrenamiento",
      args: { deporte: "Running", minutos: 60 },
    });
  });
});

describe("proveedores", () => {
  it("AI_PROVIDER=mock no usa red", async () => {
    expect((await getProvider({ AI_PROVIDER: "mock" })).id).toBe("mock");
  });
  it("los proveedores en la nube se marcan como externos", async () => {
    expect(
      (await getProvider({ AI_PROVIDER: "groq", GROQ_API_KEY: "x" })).external,
    ).toBe(true);
    expect(
      (
        await getProvider({
          AI_PROVIDER: "cloudflare",
          CLOUDFLARE_API_TOKEN: "x",
          CLOUDFLARE_ACCOUNT_ID: "y",
        })
      ).external,
    ).toBe(true);
  });
  it("auto: Groq si hay clave, si no Cloudflare, si no respaldo (nunca un modelo local)", async () => {
    expect((await getProvider({ GROQ_API_KEY: "x" })).id).toBe("groq");
    expect(
      (
        await getProvider({
          CLOUDFLARE_API_TOKEN: "x",
          CLOUDFLARE_ACCOUNT_ID: "y",
        })
      ).id,
    ).toBe("cloudflare");
    expect((await getProvider({})).id).toBe("mock");
  });
});

describe("otra opción", () => {
  it("propone la siguiente alternativa de la misma comida", async () => {
    const first = await respond(ask("Cámbiame el almuerzo"), MOCK);
    const second = await respond(
      {
        ...ask(""),
        messages: [
          { role: "user", content: "Cámbiame el almuerzo" },
          { role: "assistant", content: first.text },
          { role: "user", content: "Otra opción" },
        ],
      },
      { env: { AI_PROVIDER: "mock" } },
    );
    expect(first.actions[0].label).toMatch(/^Cambiar almuerzo/);
    expect(second.actions[0].label).toMatch(/^Cambiar almuerzo/);
    expect(second.actions[0].label).not.toBe(first.actions[0].label);
  });
});

describe("formato compatible con OpenAI (Ollama, Groq, Gemini, Cloudflare)", () => {
  it("envía herramientas, recibe tool_calls y quita el razonamiento <think>", async () => {
    const { createServer } = await import("node:http");
    const bodies: {
      messages: {
        role: string;
        content: string | null;
        tool_calls?: unknown[];
      }[];
      tools?: unknown[];
      model: string;
    }[] = [];
    const server = createServer((req, res) => {
      let raw = "";
      req.on("data", (c) => (raw += c));
      req.on("end", () => {
        const body = JSON.parse(raw);
        bodies.push(body);
        const last = body.messages[body.messages.length - 1];
        const message =
          last.role === "tool"
            ? {
                role: "assistant",
                content: "<think>calculando</think>",
                tool_calls: [
                  {
                    id: "c2",
                    type: "function",
                    function: {
                      name: "responder",
                      arguments: JSON.stringify({
                        mensaje: "Tu objetivo es {objetivo_kcal}.",
                      }),
                    },
                  },
                ],
              }
            : {
                role: "assistant",
                content: null,
                tool_calls: [
                  {
                    id: "c1",
                    type: "function",
                    function: { name: "resumen_del_dia", arguments: "{}" },
                  },
                ],
              };
        res.setHeader("Content-Type", "application/json");
        res.end(
          JSON.stringify({
            choices: [{ message }],
            usage: { prompt_tokens: 1200, completion_tokens: 40 },
          }),
        );
      });
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
    const port = (server.address() as { port: number }).port;
    try {
      const provider = await getProvider({
        AI_PROVIDER: "ollama",
        OLLAMA_URL: `http://127.0.0.1:${port}`,
      });
      const { reply: r, stats } = await respondFull(
        ask("¿cuánto me toca hoy?"),
        { provider },
      );
      expect(r.provider).toBe("ollama");
      expect(r.verified).toBe(true);
      expect(r.structured).toBe(true);
      expect(r.text).toBe(
        `Tu objetivo es ${buildDay(TODAY, SEED_TRAININGS).target.kcal.toLocaleString("es-CL")} kcal.`,
      );
      // El sistema adelantó resumen_del_dia: una sola llamada al modelo.
      expect(stats.calls).toBe(1);
      expect(stats.promptTokens).toBe(1200);
      expect(bodies[0].model).toBe("qwen3:8b");
      // Con datos adelantados solo se ofrecen responder y recordar (menos tokens).
      expect(bodies[0].tools?.length).toBe(3); // responder, recordar y la herramienta adelantada
      expect(bodies[0].messages[0].content).toContain("/no_think");
      expect(JSON.stringify(bodies[0].tools)).toContain("responder");
      expect(bodies).toHaveLength(1);
      expect(bodies[0].messages.some((m) => m.role === "tool")).toBe(true);
      expect(
        bodies[0].messages.some(
          (m) => m.role === "assistant" && m.tool_calls?.length,
        ),
      ).toBe(true);
    } finally {
      server.close();
    }
  });
});

describe("cifras y saludos", () => {
  it("rellena {clave} y avisa las claves desconocidas", () => {
    expect(
      fillFigures("Te quedan {restante_kcal} y {x}.", {
        restante_kcal: "1.185 kcal",
      }),
    ).toEqual({ text: "Te quedan 1.185 kcal y {x}.", unknown: ["x"] });
  });
  it("valida que no haya números escritos a mano", () => {
    expect(validateFinal({ mensaje: "Come 300 g de arroz" }, {}, []).ok).toBe(
      false,
    );
    expect(
      validateFinal(
        { mensaje: "Come {almuerzo_kcal} en 2 platos" },
        { almuerzo_kcal: "600 kcal" },
        [],
      ).ok,
    ).toBe(true);
  });
  it("no saluda de nuevo cuando la conversación ya empezó", () => {
    expect(stripGreeting("¡Hola, Mati! Te quedan 1.185 kcal.", true)).toBe(
      "Te quedan 1.185 kcal.",
    );
    expect(stripGreeting("¡Hola, Mati! Te quedan 1.185 kcal.", false)).toBe(
      "¡Hola, Mati! Te quedan 1.185 kcal.",
    );
  });
});

describe("memoria del asistente", () => {
  it("recuerda lo que no te gusta y el motor no lo propone", async () => {
    const full = await respondFull(ask("No me gusta el salmón"), MOCK);
    expect(full.memory.map((m) => m.text)).toContain("salmon");
    const withMemory = { ...snap, memory: full.memory };
    for (let i = 0; i < 2; i++) {
      const r = runTool(
        "proponer_cambio_comida",
        { momento: "Cena", preferencia: i ? "otra" : "" },
        withMemory,
      );
      const a = r.actions?.[0];
      if (a?.kind === "swap")
        expect(a.meal.title.toLowerCase()).not.toContain("salmón");
    }
  });
  it("la herramienta recordar guarda lo que pide la IA, pero nunca datos clínicos", async () => {
    const p = scripted([
      () => ({
        content: "",
        toolCalls: [
          {
            id: "1",
            name: "recordar",
            args: { tipo: "objetivo", texto: "bajar 3 kg antes de marzo" },
          },
          {
            id: "2",
            name: "recordar",
            args: {
              tipo: "contexto",
              texto: "toma pastillas para la tiroides",
            },
          },
          { id: "3", name: "responder", args: { mensaje: "Anotado." } },
        ],
      }),
    ]);
    const full = await respondFull(ask("quiero bajar 3 kg antes de marzo"), {
      provider: p,
    });
    expect(full.memory.map((m) => m.text)).toEqual([
      "bajar 3 kg antes de marzo",
    ]);
    expect(full.reply.remembered).toHaveLength(1);
  });
  it("la memoria va en las instrucciones del modelo", async () => {
    const p = scripted([
      () => ({
        content: "",
        toolCalls: [{ id: "1", name: "responder", args: { mensaje: "Ok." } }],
      }),
    ]);
    await respond(
      {
        ...ask("hola"),
        snapshot: {
          ...snap,
          memory: [{ id: "a", kind: "evita", text: "salmon", createdAt: "" }],
        },
      },
      { provider: p },
    );
    expect(p.calls[0][0].content).toContain("Evita: salmon");
  });
});

describe("Groq", () => {
  it("la clave va solo en el encabezado del servidor; pide respuesta estructurada y razonamiento bajo", async () => {
    const original = globalThis.fetch;
    let sent: {
      url: string;
      headers: Record<string, string>;
      body: Record<string, unknown>;
    } | null = null;
    globalThis.fetch = (async (url: string, init: RequestInit) => {
      sent = {
        url,
        headers: init.headers as Record<string, string>,
        body: JSON.parse(String(init.body)),
      };
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: null,
                tool_calls: [
                  {
                    id: "x",
                    type: "function",
                    function: {
                      name: "responder",
                      arguments: '{"mensaje":"Ok."}',
                    },
                  },
                ],
              },
            },
          ],
        }),
      );
    }) as typeof fetch;
    try {
      const p = await getProvider({ GROQ_API_KEY: "gsk_prueba" });
      await p.chat(
        [{ role: "user", content: "hola" }],
        [{ name: "responder", description: "", parameters: {} }],
      );
      expect(sent!.url).toBe("https://api.groq.com/openai/v1/chat/completions");
      expect(sent!.headers.Authorization).toBe("Bearer gsk_prueba");
      expect(sent!.body.tool_choice).toBe("required");
      expect(sent!.body.reasoning_effort).toBe("low");
      expect(sent!.body.model).toBe("openai/gpt-oss-20b");
      expect(JSON.stringify(sent!.body)).not.toContain("gsk_prueba");
    } finally {
      globalThis.fetch = original;
    }
  });
  it("sin clave falla como error de autenticación (y el orquestador usa el respaldo)", async () => {
    const p = await getProvider({ AI_PROVIDER: "groq" });
    await expect(p.chat([], [])).rejects.toMatchObject({ kind: "auth" });
  });
  it("429 del plan gratis se clasifica como límite", async () => {
    const original = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response("{}", { status: 429 })) as unknown as typeof fetch;
    try {
      const p = await getProvider({ GROQ_API_KEY: "x" });
      await expect(p.chat([], [])).rejects.toMatchObject({
        kind: "rate_limited",
      });
    } finally {
      globalThis.fetch = original;
    }
  });
});

describe("errores vistos con Groq real (10/12)", () => {
  it("1) no duplica unidades si la IA las escribe después de la clave", () => {
    const f = {
      consumido_kcal: "745 kcal",
      consumido_carbohidratos: "88 g",
      peso: "78,4 kg",
    };
    expect(
      fillFigures(
        "Llevas {consumido_kcal} kcal y {consumido_carbohidratos} g de carbos; pesas {peso} kilos.",
        f,
      ).text,
    ).toBe("Llevas 745 kcal y 88 g de carbos; pesas 78,4 kg.");
    expect(fillFigures("{consumido_carbohidratos} gramos", f).text).toBe(
      "88 g de carbohidratos",
    );
    // "g" dentro de otra palabra no se toca
    // (cierre A5: además dice qué macro es, aunque la IA escriba otra palabra después)
    expect(fillFigures("{consumido_carbohidratos} grasas", f).text).toBe(
      "88 g de carbohidratos grasas",
    );
  });

  it("2) el sistema resuelve la resta de dos claves y rechaza fórmulas que no puede verificar", () => {
    const f = {
      objetivo_carbohidratos: "212 g",
      consumido_carbohidratos: "88 g",
      objetivo_kcal: "1.930 kcal",
    };
    expect(
      fillFigures(
        "Te faltan {objetivo_carbohidratos - consumido_carbohidratos}.",
        f,
      ),
    ).toEqual({ text: "Te faltan 124 g de carbohidratos.", unknown: [] });
    expect(
      fillFigures("{objetivo_kcal - consumido_carbohidratos}", f).unknown,
    ).toHaveLength(1);
    expect(fillFigures("{objetivo_carbohidratos * 2}", f).unknown).toHaveLength(
      1,
    );
    expect(
      validateFinal(
        { mensaje: "Te faltan {objetivo_carbohidratos * 2}." },
        f,
        [],
      ).ok,
    ).toBe(false);
    // Las claves restante_* ya vienen calculadas.
    const r = runTool("resumen_del_dia", {}, snap);
    expect(Object.keys(r.figures)).toEqual(
      expect.arrayContaining([
        "restante_proteina",
        "restante_carbohidratos",
        "restante_grasas",
        "restante_kcal",
      ]),
    );
  });

  it("3) la comparación entre comidas la calcula el motor y no dice «casi igual» si no lo es", () => {
    const r = runTool(
      "proponer_cambio_comida",
      { momento: "Cena", preferencia: "otra" },
      snap,
    );
    const fig = r.figures;
    const orig = numbersIn(fig.original_kcal)[0];
    const prop = numbersIn(fig.propuesta_kcal)[0];
    const pct = Math.abs(prop - orig) / orig;
    if (pct > 0.05) expect(r.summary).not.toMatch(/casi/);
    expect(fig.comparacion).toBeTruthy();
    expect(fig.diferencia_kcal).toMatch(/kcal$/);
    // La primera opción es la más parecida.
    const first = runTool("proponer_cambio_comida", { momento: "Cena" }, snap);
    expect(
      Math.abs(numbersIn(first.figures.diferencia_kcal)[0]),
    ).toBeLessThanOrEqual(Math.abs(numbersIn(fig.diferencia_kcal)[0]));
  });

  it("4) un tool call mal formado de Groq (400 tool_use_failed) se reintenta una vez", async () => {
    const original = globalThis.fetch;
    let n = 0;
    globalThis.fetch = (async () => {
      n++;
      if (n === 1)
        return new Response(
          JSON.stringify({
            error: { code: "tool_use_failed", failed_generation: "..." },
          }),
          { status: 400 },
        );
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: null,
                tool_calls: [
                  {
                    id: "a",
                    type: "function",
                    function: {
                      name: "responder",
                      arguments: '{"mensaje":"Te quedan {restante_kcal}."}',
                    },
                  },
                ],
              },
            },
          ],
        }),
      );
    }) as unknown as typeof fetch;
    try {
      const provider = await getProvider({ GROQ_API_KEY: "x" });
      const full = await respondFull(ask("¿cuánto me queda?"), { provider });
      expect(n).toBe(2);
      expect(full.reply.mode).toBe("ia");
      expect(full.reply.text).toMatch(/^Te quedan [\d.]+ kcal\.$/);
    } finally {
      globalThis.fetch = original;
    }
  });

  it("4b) minutos y horas escritos a mano no tumban la respuesta; los gramos inventados sí, con motivo registrado", async () => {
    const ok = scripted([
      () => ({
        content: "",
        toolCalls: [
          {
            id: "1",
            name: "responder",
            args: {
              mensaje:
                "Come unos 90 minutos antes, son {restante_kcal} por cubrir.",
            },
          },
        ],
      }),
    ]);
    expect((await respond(ask("¿cuándo como?"), { provider: ok })).mode).toBe(
      "ia",
    );
    const bad = scripted([
      () => ({
        content: "",
        toolCalls: [
          {
            id: "1",
            name: "responder",
            args: { mensaje: "Come 437 g de arroz." },
          },
        ],
      }),
      () => ({
        content: "",
        toolCalls: [
          {
            id: "2",
            name: "responder",
            args: { mensaje: "Come 437 g de arroz." },
          },
        ],
      }),
    ]);
    const full = await respondFull(ask("¿cuánto arroz?"), { provider: bad });
    expect(full.reply.mode).toBe("respaldo");
    expect(full.stats.fallback).toBe("validacion");
    expect(full.reply.notice).toMatch(/validación de cifras/);
  });
});

describe("segunda prueba con Groq real (10/12)", () => {
  it("1) «{a}- {b}» lo resta el sistema y una cuenta a la vista se rechaza", () => {
    const f = {
      objetivo_carbohidratos: "212 g",
      restante_carbohidratos: "124 g",
    };
    expect(
      fillFigures(
        "Llevas {objetivo_carbohidratos}- {restante_carbohidratos}.",
        f,
      ).text,
    ).toBe("Llevas 88 g de carbohidratos.");
    expect(
      fillFigures(
        "Llevas {objetivo_carbohidratos} − {restante_carbohidratos}.",
        f,
      ).text,
    ).toBe("Llevas 88 g de carbohidratos.");
    expect(
      validateFinal({ mensaje: "Llevas 212- 124 g." }, f, ['{"a":212,"b":124}'])
        .ok,
    ).toBe(false);
    expect(
      validateFinal({ mensaje: "Come 1-2 h antes, 30-60 g/h no." }, f, [
        "30 60",
      ]).ok,
    ).toBe(true);
  });

  it("2) «cena sin carne roja» propone una cena sin carne, también en el respaldo", async () => {
    expect(excludedFoods("cena sin carne roja")).toContain("carne");
    expect(excludedFoods("sin carne roja y con arroz")).not.toContain("arroz");
    const r = await respond(ask("cena sin carne roja"), MOCK);
    expect(r.actions[0]?.kind).toBe("swap");
    if (r.actions[0]?.kind === "swap")
      expect(r.actions[0].meal.items.some((i) => i.foodId === "carne")).toBe(
        false,
      );
    expect(r.text).toMatch(/en vez de/);
    // Los esquemas ya no tienen "enum" (Groq rechaza con 400 un valor que no calza, como "cena" en minúscula).
    expect(JSON.stringify(TOOL_SPECS)).not.toContain("enum");
    expect(
      runTool(
        "proponer_cambio_comida",
        { momento: "cena", preferencia: "sin carne roja" },
        snap,
      ).actions?.[0].kind,
    ).toBe("swap");
  });

  it("3) preguntas comunes usan una sola llamada al modelo", async () => {
    for (const q of [
      "¿Cuánto me queda hoy?",
      "Cámbiame la cena",
      "cena sin carne roja",
      "¿Qué como antes de pedalear?",
      "¿Cómo va mi progreso?",
    ]) {
      const p = scripted([
        () => ({
          content: "",
          toolCalls: [
            {
              id: "r",
              name: "responder",
              args: { mensaje: "Listo, te quedan {restante_kcal}." },
            },
          ],
        }),
      ]);
      const full = await respondFull(ask(q), { provider: p });
      expect(full.stats.calls, q).toBe(1);
      expect(
        p.calls[0].some((m) => m.role === "tool"),
        q,
      ).toBe(true);
    }
  });

  it("3b) control de ritmo: espera si cabe en la ventana, si no usa el respaldo", async () => {
    const { waitForBudget, recordTokens, resetRate } =
      await import("./providers");
    resetRate();
    let t = 1_000_000;
    recordTokens("g", 6000, t);
    await expect(
      waitForBudget("g", 1000, 6500, 10_000, () => t),
    ).rejects.toMatchObject({ kind: "rate_limited" });
    t += 55_000; // a 5 s de liberarse
    const start = Date.now();
    await waitForBudget("g", 1000, 6500, 10_000, () => t);
    expect(Date.now() - start).toBeGreaterThanOrEqual(4_000);
    resetRate();
  }, 15_000);

  it("3c) un 429 con retry-after corto se reintenta una vez", async () => {
    const original = globalThis.fetch;
    let n = 0;
    globalThis.fetch = (async () => {
      n++;
      if (n === 1)
        return new Response("{}", {
          status: 429,
          headers: { "retry-after": "1" },
        });
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: null,
                tool_calls: [
                  {
                    id: "a",
                    type: "function",
                    function: {
                      name: "responder",
                      arguments: '{"mensaje":"Ok."}',
                    },
                  },
                ],
              },
            },
          ],
        }),
      );
    }) as unknown as typeof fetch;
    try {
      const p = await getProvider({ GROQ_API_KEY: "x" });
      await p.chat([{ role: "user", content: "hola" }], []);
      expect(n).toBe(2);
    } finally {
      globalThis.fetch = original;
    }
  });

  it("4) al proponer un cambio el texto dice qué plato propone, aunque la IA no lo nombre", async () => {
    const p = scripted([
      () => ({
        content: "",
        toolCalls: [
          {
            id: "r",
            name: "responder",
            args: { mensaje: "¿Quieres que confirmes la propuesta?" },
          },
        ],
      }),
    ]);
    const r = await respond(ask("Cámbiame la cena"), { provider: p });
    const a = r.actions[0];
    expect(a?.kind).toBe("swap");
    if (a?.kind === "swap")
      expect(r.text.toLowerCase()).toContain(a.meal.title.toLowerCase());
    expect(r.text).not.toMatch(/confirm/);
  });
});

describe("tercera prueba con Groq real (10/12)", () => {
  it("1) si el modelo pide una herramienta no ofrecida (400), se repite la ronda con todas y responde la IA", async () => {
    const original = globalThis.fetch;
    const offered: string[][] = [];
    globalThis.fetch = (async (_u: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      const names = (body.tools ?? []).map(
        (t: { function: { name: string } }) => t.function.name,
      );
      offered.push(names);
      if (!names.includes("estrategia_entrenamiento"))
        return new Response(
          JSON.stringify({
            error: {
              message:
                "tool call validation failed: attempted to call tool 'estrategia_entrenamiento' which was not in request.tools",
              code: "tool_use_failed",
            },
          }),
          { status: 400 },
        );
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: null,
                tool_calls: [
                  {
                    id: "a",
                    type: "function",
                    function: {
                      name: "responder",
                      arguments:
                        '{"mensaje":"Te propongo {propuesta_plato}: {comparacion}."}',
                    },
                  },
                ],
              },
            },
          ],
        }),
      );
    }) as unknown as typeof fetch;
    try {
      const provider = await getProvider({ GROQ_API_KEY: "x" });
      const full = await respondFull(ask("Cámbiame la cena"), { provider });
      expect(offered[0]).toContain("proponer_cambio_comida");
      expect(offered).toHaveLength(2);
      expect(full.reply.mode).toBe("ia");
      expect(full.reply.text).toMatch(/^Te propongo .+: tiene/);
    } finally {
      globalThis.fetch = original;
    }
  });

  it("1b) el código del error queda en las métricas sin el contenido", async () => {
    const { errorCode } = await import("./providers");
    expect(
      errorCode(
        400,
        JSON.stringify({
          error: {
            message:
              "attempted to call tool 'x' which was not in request.tools",
          },
        }),
      ),
    ).toBe("tool_not_offered");
    expect(
      errorCode(
        400,
        JSON.stringify({
          error: {
            code: "tool_use_failed",
            failed_generation: "texto privado",
          },
        }),
      ),
    ).toBe("tool_use_failed");
    expect(errorCode(500, "<html>")).toBe("http_500");
  });

  it("2) «¿por qué menos carbohidratos hoy?» trae la razón del tipo de día", async () => {
    const figs = runTool("resumen_del_dia", {}, snap).figures;
    const p = scripted([
      () => ({
        content: "",
        toolCalls: [
          {
            id: "r",
            name: "responder",
            args: {
              mensaje: "Hoy es día de {tipo_dia} porque {razon_tipo_dia}.",
            },
          },
        ],
      }),
    ]);
    const r = await respond(ask("¿Por qué menos carbohidratos hoy?"), {
      provider: p,
    });
    expect(p.calls[0][0].content).toMatch(
      /por_que_este_tipo_de_dia.*no tienes entrenamientos/,
    );
    expect(r.text).toMatch(/descanso porque no tienes entrenamientos/);
    expect(r.mode).toBe("ia");
    // También el respaldo explica el porqué.
    const fb = await respond(ask("¿Por qué menos carbohidratos hoy?"), MOCK);
    expect(fb.text).toMatch(/porque no tienes entrenamientos/);
    void figs;
  });
});

describe("IA de pago: Gemini 2.5 Flash-Lite y alternativas (0.4.0)", () => {
  const capture = () => {
    const original = globalThis.fetch;
    const sent: { url: string; body: Record<string, unknown> }[] = [];
    globalThis.fetch = (async (url: string, init: RequestInit) => {
      sent.push({ url, body: JSON.parse(String(init.body)) });
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: "",
                tool_calls: [
                  {
                    id: "c1",
                    type: "function",
                    function: {
                      name: "responder",
                      arguments: '{"mensaje":"Ok."}',
                    },
                  },
                ],
              },
            },
          ],
          usage: { prompt_tokens: 1000, completion_tokens: 100 },
        }),
      );
    }) as typeof fetch;
    return { sent, restore: () => (globalThis.fetch = original) };
  };

  it("auto elige Gemini si hay clave, antes que Groq", async () => {
    const p = await getProvider({ GEMINI_API_KEY: "k", GROQ_API_KEY: "g" });
    expect(p.id).toBe("gemini");
    expect(p.model).toBe("gemini-3.1-flash-lite");
    expect(p.vision).toBe(true);
    expect(p.external).toBe(true);
  });
  it("Gemini: sin razonamiento, tope de salida y la clave solo en la cabecera", async () => {
    const c = capture();
    try {
      const p = await getProvider({
        AI_PROVIDER: "gemini",
        GEMINI_API_KEY: "AIza_prueba",
        GEMINI_MODEL: "gemini-2.5-flash-lite",
      });
      await p.chat(
        [{ role: "user", content: "hola" }],
        [{ name: "responder", description: "", parameters: {} }],
      );
      expect(c.sent[0].url).toBe(
        "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
      );
      expect(c.sent[0].body.model).toBe("gemini-2.5-flash-lite");
      expect(c.sent[0].body.reasoning_effort).toBe("none");
      expect(c.sent[0].body.max_tokens).toBe(700);
      expect(JSON.stringify(c.sent[0].body)).not.toContain("AIza_prueba");
    } finally {
      c.restore();
    }
  });
  it("Gemini 3.x no permite apagar el razonamiento: se pide el mínimo", async () => {
    const c = capture();
    try {
      const p = await getProvider({
        AI_PROVIDER: "gemini",
        GEMINI_API_KEY: "k",
        GEMINI_MODEL: "gemini-3.1-flash-lite",
      });
      await p.chat([{ role: "user", content: "hola" }], []);
      expect(c.sent[0].body.reasoning_effort).toBe("low");
    } finally {
      c.restore();
    }
  });
  it("GPT-6 Luna: razonamiento apagado y max_completion_tokens", async () => {
    const c = capture();
    try {
      const p = await getProvider({
        AI_PROVIDER: "openai",
        OPENAI_API_KEY: "sk",
      });
      expect(p.model).toBe("gpt-6-luna");
      await p.chat([{ role: "user", content: "hola" }], []);
      expect(c.sent[0].url).toBe("https://api.openai.com/v1/chat/completions");
      expect(c.sent[0].body.reasoning_effort).toBe("none");
      expect(c.sent[0].body.max_completion_tokens).toBe(700);
    } finally {
      c.restore();
    }
  });
  it("la foto va como image_url solo en el mensaje actual y el motor calcula las kcal", async () => {
    const calls: ChatMessage[][] = [];
    const vision: ChatProvider = {
      id: "gemini",
      external: true,
      vision: true,
      model: "gemini-2.5-flash-lite",
      async chat(messages): Promise<ProviderReply> {
        calls.push(messages);
        if (calls.length === 1)
          return {
            content: "",
            toolCalls: [
              {
                id: "t1",
                name: "estimar_comida_texto",
                args: { texto: "arroz 150 g, pollo 120 g" },
              },
            ],
            usage: { promptTokens: 1500, completionTokens: 60 },
          };
        return {
          content: "",
          toolCalls: [
            {
              id: "t2",
              name: "responder",
              args: {
                mensaje:
                  "Veo arroz y pollo: son {estimado_kcal}, con porciones estimadas.",
              },
            },
          ],
          usage: { promptTokens: 1700, completionTokens: 40 },
        };
      },
    };
    const img = "data:image/jpeg;base64,AAAA";
    const { reply, stats } = await respondFull(
      {
        messages: [
          { role: "user", content: "antes" },
          { role: "assistant", content: "x".repeat(900) },
          { role: "user", content: "¿Cuánto tiene este plato?" },
        ],
        snapshot: snap,
        profile: DEFAULT_PROFILE,
        consentExternal: true,
        image: img,
      },
      { provider: vision, env: {} },
    );
    const users = calls[0].filter((m) => m.role === "user");
    expect(users.at(-1)).toMatchObject({ images: [img] });
    expect(users.slice(0, -1).some((m) => "images" in m)).toBe(false);
    // El historial antiguo va recortado.
    const old = calls[0].find(
      (m) => m.role === "assistant" && m.content.startsWith("xxx"),
    );
    expect(old!.content.length).toBeLessThanOrEqual(400);
    expect(reply.mode).toBe("ia");
    expect(reply.tools).toContain("estimar_comida_texto");
    expect(reply.text).toMatch(/\d+ kcal/);
    expect(stats.promptTokens).toBe(3200);
  });
  it("A5: con un alimento sin sumar, la suma parcial no se presenta como total del plato", async () => {
    const calls: ChatMessage[][] = [];
    const vision: ChatProvider = {
      id: "gemini",
      external: true,
      vision: true,
      model: "gemini-2.5-flash-lite",
      async chat(messages): Promise<ProviderReply> {
        calls.push(messages);
        if (calls.length === 1)
          return {
            content: "",
            toolCalls: [
              {
                id: "t1",
                name: "estimar_comida_texto",
                args: { texto: "arroz 150 g, pollo 120 g, salsa rara 20 g" },
              },
            ],
            usage: { promptTokens: 1500, completionTokens: 60 },
          };
        return {
          content: "",
          toolCalls: [
            {
              id: "t2",
              name: "responder",
              args: {
                mensaje:
                  "Veo arroz y pollo: son {estimado_kcal}, con porciones estimadas.",
              },
            },
          ],
          usage: { promptTokens: 1700, completionTokens: 40 },
        };
      },
    };
    const img = "data:image/jpeg;base64,AAAA";
    const { reply, stats } = await respondFull(
      {
        messages: [
          { role: "user", content: "antes" },
          { role: "assistant", content: "x".repeat(900) },
          { role: "user", content: "¿Cuánto tiene este plato?" },
        ],
        snapshot: snap,
        profile: DEFAULT_PROFILE,
        consentExternal: true,
        image: img,
      },
      { provider: vision, env: {} },
    );
    const users = calls[0].filter((m) => m.role === "user");
    expect(users.at(-1)).toMatchObject({ images: [img] });
    expect(users.slice(0, -1).some((m) => "images" in m)).toBe(false);
    // El historial antiguo va recortado.
    const old = calls[0].find(
      (m) => m.role === "assistant" && m.content.startsWith("xxx"),
    );
    expect(old!.content.length).toBeLessThanOrEqual(400);
    // {estimado_kcal} no existe cuando falta sumar algo: la IA no puede dar un total; responde el motor con «parcial».
    expect(reply.text).not.toMatch(/son \d[\d.]* kcal, con porciones/);
    expect(reply.text).toMatch(/parcial|falta|no lo sum/i);
    expect(stats.calls).toBeGreaterThanOrEqual(2);
  });
  it("con gramos explícitos el motor usa esos gramos y avisa lo que no conoce", () => {
    const r = runTool(
      "estimar_comida_texto",
      { texto: "arroz 150 g, pollo 120 g, salsa rara 20 g" },
      snap,
    );
    expect(r.summary).toMatch(/arroz blanco cocido 150 g/i);
    expect(r.summary).toMatch(/pollo.* 120 g/i);
    expect(r.summary).toMatch(/No tengo datos de salsa rara/);
  });
  it("foto sin un modelo que vea: no adivina, pide la descripción", async () => {
    const { reply, stats } = await respondFull(
      {
        ...ask("¿Cuánto tiene este plato?"),
        image: "data:image/jpeg;base64,AAAA",
      },
      MOCK,
    );
    expect(reply.mode).toBe("respaldo");
    expect(reply.text).toMatch(/Para leer fotos necesito la IA/);
    expect(stats.calls).toBe(0);
  });
});

describe("precios y costo por usuario", () => {
  it("calcula el costo con la tabla y permite reemplazar el precio por .env.local", async () => {
    const { costUsd } = await import("./pricing");
    expect(
      costUsd("gemini-2.5-flash-lite", 1_000_000, 1_000_000, {}),
    ).toBeCloseTo(0.5);
    expect(costUsd("gpt-6-luna", 2000, 200, {})).toBeCloseTo(0.0003);
    // Modelo nuevo sin precio: estimación alta para que el bloqueo no quede ciego.
    expect(costUsd("gemini-9-nuevo", 1_000_000, 0, {})).toBe(1);
    expect(costUsd(undefined, 1000, 1000, {})).toBe(0);
    expect(
      costUsd("gemini-2.5-flash-lite", 1_000_000, 0, {
        AI_PRICE_INPUT_PER_M: "1",
      }),
    ).toBe(1);
  });
});

describe("reintentos acotados", () => {
  it("nunca llama al modelo más de AI_MAX_CALLS_PER_REQUEST veces y responde el motor", async () => {
    let calls = 0;
    const loop: ChatProvider = {
      id: "gemini",
      external: true,
      model: "gemini-2.5-flash-lite",
      async chat(): Promise<ProviderReply> {
        calls++;
        return {
          content: "",
          toolCalls: [
            { id: `t${calls}`, name: "progreso_corporal", args: { n: calls } },
          ],
        };
      },
    };
    const { reply, stats } = await respondFull(ask("¿Cómo voy?"), {
      provider: loop,
      env: { AI_MAX_CALLS_PER_REQUEST: "3" },
    });
    expect(calls).toBeLessThanOrEqual(3);
    expect(stats.calls).toBeLessThanOrEqual(3);
    expect(reply.mode).toBe("respaldo");
    expect(reply.text.length).toBeGreaterThan(0);
  });
});

describe("prueba real con Gemini 3.1 en el Mac (10/12)", () => {
  it("devuelve la firma de razonamiento que entrega Gemini y usa la comodín en las llamadas adelantadas", async () => {
    const { toOpenAI, SKIP_SIGNATURE } = await import("./providers");
    const sig = { google: { thought_signature: "firma-abc" } };
    const out = toOpenAI(
      [
        { role: "user", content: "hola" },
        {
          role: "assistant",
          content: "",
          toolCalls: [{ id: "pre_0", name: "resumen_del_dia", args: {} }],
        },
        {
          role: "tool",
          toolCallId: "pre_0",
          name: "resumen_del_dia",
          content: "{}",
        },
        {
          role: "assistant",
          content: "",
          toolCalls: [
            { id: "c1", name: "proponer_cambio_comida", args: {}, extra: sig },
            { id: "c2", name: "recordar", args: {} },
          ],
        },
      ],
      true,
    ) as { tool_calls?: { extra_content?: unknown }[] }[];
    expect(out[1].tool_calls![0].extra_content).toEqual({
      google: { thought_signature: SKIP_SIGNATURE },
    });
    expect(out[3].tool_calls![0].extra_content).toEqual(sig);
    expect(out[3].tool_calls![1].extra_content).toBeUndefined();
    // Otros proveedores no reciben campos de Gemini.
    const plain = toOpenAI(
      [
        {
          role: "assistant",
          content: "",
          toolCalls: [{ id: "x", name: "a", args: {} }],
        },
      ],
      false,
    ) as { tool_calls?: { extra_content?: unknown }[] }[];
    expect(plain[0].tool_calls![0].extra_content).toBeUndefined();
  });

  it("lee la firma de la respuesta y la reenvía en la llamada siguiente", async () => {
    const original = globalThis.fetch;
    const bodies: {
      messages: { tool_calls?: { extra_content?: unknown }[] }[];
    }[] = [];
    let n = 0;
    globalThis.fetch = (async (_u: string, init: RequestInit) => {
      bodies.push(JSON.parse(String(init.body)));
      n++;
      const call =
        n === 1
          ? {
              id: "c1",
              type: "function",
              function: { name: "progreso_corporal", arguments: "{}" },
              extra_content: { google: { thought_signature: "s1" } },
            }
          : {
              id: "c2",
              type: "function",
              function: {
                name: "responder",
                arguments: '{"mensaje":"Vas bien."}',
              },
              extra_content: { google: { thought_signature: "s2" } },
            };
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: "", tool_calls: [call] } }],
          usage: { prompt_tokens: 1000, completion_tokens: 50 },
        }),
      );
    }) as typeof fetch;
    try {
      const provider = await getProvider({
        AI_PROVIDER: "gemini",
        GEMINI_API_KEY: "k",
      });
      const { reply } = await respondFull(
        { ...ask("hmm"), consentExternal: true },
        { provider, env: {} },
      );
      expect(reply.mode).toBe("ia");
      const sent = bodies[1].messages.flatMap((m) => m.tool_calls ?? []);
      expect(
        sent.some(
          (t) =>
            JSON.stringify(t.extra_content) ===
            '{"google":{"thought_signature":"s1"}}',
        ),
      ).toBe(true);
    } finally {
      globalThis.fetch = original;
    }
  });

  it("las llamadas fallidas se cuentan en tokens y costo", async () => {
    const original = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response('{"error":{"code":400,"message":"x"}}', {
        status: 400,
      })) as unknown as typeof fetch;
    try {
      const provider = await getProvider({
        AI_PROVIDER: "gemini",
        GEMINI_API_KEY: "k",
      });
      const { reply, stats } = await respondFull(
        { ...ask("¿Cómo voy?"), consentExternal: true },
        { provider, env: {} },
      );
      expect(reply.mode).toBe("respaldo");
      expect(stats.failedCalls).toBeGreaterThan(0);
      expect(stats.promptTokens).toBeGreaterThan(0);
    } finally {
      globalThis.fetch = original;
    }
  });
});

describe("recetas de las comidas propuestas", () => {
  it("toda alternativa del asistente y toda comida del plan tiene preparación escrita", async () => {
    const { SWAPS } = await import("./swaps");
    const { RECIPES } = await import("@/mocks/recipes");
    const titles = Object.values(SWAPS)
      .flat()
      .map((o) => o.title);
    const missing = titles.filter((t) => !RECIPES[t]);
    expect(missing).toEqual([]);
    const days = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(`${TODAY}T12:00:00`);
      d.setDate(d.getDate() + i);
      return d.toISOString().slice(0, 10);
    });
    const planMissing = days
      .flatMap((d) => buildDay(d, SEED_TRAININGS).meals)
      .filter((m) => !m.free && m.items.length && !RECIPES[m.title])
      .map((m) => m.title);
    expect(planMissing).toEqual([]);
  });
  it("una comida cambiada por el asistente llega con su receta", async () => {
    const { RECIPES } = await import("@/mocks/recipes");
    for (const momento of ["desayuno", "almuerzo", "once", "cena"]) {
      const r = runTool("proponer_cambio_comida", { momento }, snap);
      const swap = r.actions?.find((a) => a.kind === "swap");
      if (swap?.kind === "swap")
        expect(RECIPES[swap.meal.title], swap.meal.title).toBeTruthy();
    }
  });
  it("si falta la receta escrita, se arma una básica con los ingredientes", async () => {
    const { recipeFor } = await import("@/mocks/recipes");
    const r = recipeFor({
      title: "Plato nuevo",
      items: [{ foodId: "pollo" }, { foodId: "arroz" }],
    });
    expect(r?.steps.length).toBeGreaterThanOrEqual(3);
  });
});

describe("cuarta prueba con Gemini real (10/12)", () => {
  it("4) sin texto repetido en el motivo del tipo de día", async () => {
    const { collapseRepeats } = await import("./orchestrator");
    expect(
      collapseRepeats(
        "Es día de descanso porque es día de descanso porque no tienes entrenamientos.",
      ),
    ).toBe("Es día de descanso porque no tienes entrenamientos.");
    expect(contextFigures(snap).razon_tipo_dia).not.toMatch(/^es día de/);
    // Una frase normal no cambia.
    const ok = "Te quedan 1.185 kcal; la cena es pollo con quinoa y brócoli.";
    expect(collapseRepeats(ok)).toBe(ok);
  });
  it("2) la tendencia corporal la decide el motor: grasa estable no se convierte en «bajaste 1 kg de grasa»", () => {
    const r = runTool("progreso_corporal", {}, snap);
    expect(r.figures.tendencia_grasa).toMatch(/^estable/);
    expect(r.figures.tendencia_peso).toMatch(/^bajó 1,0 kg/);
    expect(r.figures.grasa_pct).toBe("21,2 %");
    expect(r.summary).not.toMatch(/masa grasa estimada cambió/);
    expect(r.summary).toMatch(/grasa corporal se mantiene estable/);
    expect(r.summary).toMatch(/Tu peso bajó 1,0 kg\./);
    expect(r.figures.tendencia_grasa).toBe("estable");
  });
  it("3) reconoce brócoli (con o sin tilde) y otros alimentos del catálogo en la foto", () => {
    const r = runTool(
      "estimar_comida_texto",
      {
        texto:
          "Brócoli 100 g, posta negra 150 g, pechuga de pollo 120 g; Salmón 90 g",
      },
      snap,
    );
    const rec = (r.data as { reconocidos: string[] }).reconocidos.join(" | ");
    expect(rec).toMatch(/Brócoli cocido 100 g/);
    expect(rec).toMatch(/Posta negra a la plancha \(corte top round\) 150 g/);
    expect(rec).toMatch(/pollo.*120 g/i);
    expect(rec).toMatch(/Salmón del Atlántico de cultivo al horno 90 g/);
    expect((r.data as { no_reconocidos: string[] }).no_reconocidos).toEqual([]);
  });
  it("1) «otra idea para la cena, sin carne roja»: si la IA responde vacío, se reintenta una vez y no cae al respaldo", async () => {
    const p = scripted([
      () => ({ content: "", toolCalls: [] }),
      () => ({
        content: "",
        toolCalls: [
          {
            id: "r",
            name: "responder",
            args: {
              mensaje:
                "Te propongo {propuesta_plato} en vez de {original_plato}: {comparacion}.",
            },
          },
        ],
      }),
    ]);
    const r = await respond(
      ask("Dame otra idea para la cena, sin carne roja"),
      {
        provider: p,
      },
    );
    expect(p.calls).toHaveLength(2);
    expect(r.mode).toBe("ia");
    expect(r.actions.some((a) => a.kind === "swap")).toBe(true);
    expect(r.text).not.toMatch(/posta|carne/i);
  });
  it("Gemini 3 tiene más tope de salida porque su razonamiento cuenta ahí", async () => {
    const original = globalThis.fetch;
    let body: Record<string, unknown> = {};
    globalThis.fetch = (async (_u: string, init: RequestInit) => {
      body = JSON.parse(String(init.body));
      return new Response(
        JSON.stringify({ choices: [{ message: { content: "ok" } }] }),
      );
    }) as typeof fetch;
    try {
      const p = await getProvider({
        AI_PROVIDER: "gemini",
        GEMINI_API_KEY: "k",
      });
      await p.chat([{ role: "user", content: "hola" }], []);
      expect(body.max_tokens).toBe(1500);
    } finally {
      globalThis.fetch = original;
    }
  });
  it("cena ya cambiada a salmón + «sin carne roja»: hay otras opciones y la original vuelve a estar disponible", () => {
    const day = buildDay(TODAY, SEED_TRAININGS);
    const dinner = day.meals.find((m) => m.slot === "Cena")!;
    const salmon = {
      ...dinner,
      title: "Salmón con arroz y brócoli",
      items: [
        { foodId: "salmon", grams: 130 },
        { foodId: "arroz", grams: 180 },
        { foodId: "brocoli", grams: 120 },
      ],
    };
    const s2 = { ...snap, overrides: { [dinner.id]: salmon } };
    const r = runTool(
      "proponer_cambio_comida",
      { momento: "cena", preferencia: "otra idea, sin carne roja" },
      s2,
    );
    const swap = r.actions?.find((a) => a.kind === "swap");
    expect(swap?.kind).toBe("swap");
    if (swap?.kind === "swap") {
      expect(swap.meal.title).not.toBe("Salmón con arroz y brócoli");
      expect(swap.meal.items.some((i) => i.foodId === "carne")).toBe(false);
    }
    const original = runTool(
      "proponer_cambio_comida",
      { momento: "cena", preferencia: dinner.title },
      s2,
    ).actions?.find((a) => a.kind === "swap");
    if (
      original?.kind === "swap" &&
      !dinner.items.some((i) => i.foodId === "carne")
    )
      expect(original.meal.title).toBe(dinner.title);
  });
  it("hay al menos 4 cenas sin carne roja", async () => {
    const { SWAPS } = await import("./swaps");
    expect(
      SWAPS.Cena.filter((o) => !o.items.some((i) => i.foodId === "carne"))
        .length,
    ).toBeGreaterThanOrEqual(4);
  });
});

describe("modo de datos en producción (SEG-04)", () => {
  it("en producción siempre exige consentimiento, aunque AI_DATA_MODE diga «ficticios» o falte", async () => {
    const { aiDataMode, externalAllowed } = await import("./orchestrator");
    const ext = { id: "gemini", external: true, chat: async () => ({ content: "", toolCalls: [] }) } as never;
    expect(aiDataMode({ NODE_ENV: "production" })).toBe("reales");
    expect(aiDataMode({ NODE_ENV: "production", AI_DATA_MODE: "ficticios" })).toBe("reales");
    expect(externalAllowed(ext, false, { NODE_ENV: "production", AI_DATA_MODE: "ficticios", AI_VERIFIED_PROVIDERS: "gemini" }).ok).toBe(false);
    expect(externalAllowed(ext, true, { NODE_ENV: "production", AI_VERIFIED_PROVIDERS: "gemini", E4F_AI_PUBLIC: "1" }).ok).toBe(true);
    // A6: apagada por defecto en producción.
    expect(externalAllowed(ext, true, { NODE_ENV: "production", AI_VERIFIED_PROVIDERS: "gemini" }).ok).toBe(false);
    expect(externalAllowed(ext, true, { NODE_ENV: "production" }).ok).toBe(false);
  });
});

describe("veracidad con la minuta guardada (14/12: «ya está listo el cambio» sin cambio real)", () => {
  const plan = {
    id: "p1",
    start: TODAY,
    end: TODAY,
    days: [
      {
        date: TODAY,
        meals: [
          { ref: "p1:1:0", slot: "desayuno", label: "Desayuno", title: "Marraqueta con huevo revuelto y palta", locked: false, kcal: 820 },
          { ref: "p1:1:1", slot: "almuerzo", label: "Almuerzo", title: "Cazuela de ave", locked: false, kcal: 609 },
          { ref: "p1:1:2", slot: "once", label: "Once", title: "Completo italiano", locked: true, kcal: 548 },
        ],
      },
    ],
  };
  const withPlan: UserSnapshot = { ...snap, plan };
  const convo = (...texts: string[]) => ({
    messages: texts.map((content, i) => ({ role: (i % 2 ? "assistant" : "user") as "user" | "assistant", content })),
    snapshot: withPlan,
    profile: DEFAULT_PROFILE,
    consentExternal: false,
  });

  it("el contexto y el resumen del día usan la minuta guardada, no la de ejemplo", async () => {
    const p = scripted([() => ({ content: "Ok.", toolCalls: [] })]);
    await respond(convo("¿Qué almuerzo hoy con pollo?"), { provider: p });
    expect(p.calls[0][0].content).toContain("Almuerzo: Cazuela de ave");
    const r = runTool("resumen_del_dia", {}, withPlan);
    expect(JSON.stringify(r.data)).toContain("Cazuela de ave");
    expect(JSON.stringify(r.data)).not.toMatch(/Porotos con riendas/);
  });

  it("proponer un cambio con minuta guardada abre la comida real y no ofrece un cambio local", () => {
    const r = runTool("proponer_cambio_comida", { momento: "almuerzo", preferencia: "pollo" }, withPlan);
    expect(r.actions).toEqual([{ kind: "open", label: "Cambiar almuerzo de hoy", href: "/comida/p1:1:1?cambiar=pollo" }]);
    expect(r.summary).toMatch(/nada cambia hasta que lo confirmes/);
  });

  it("«Sí, cámbialo» no pasa por la IA: ofrece el botón real y dice que aún no cambió nada", async () => {
    const p = scripted([() => ({ content: "Bacán, ya está listo el cambio.", toolCalls: [] })]);
    const r = await respond(convo("¿Qué almuerzo hoy con pollo?", "Podemos cambiar tu almuerzo por pollo con quinoa.", "Sí, cámbialo"), { provider: p });
    expect(p.calls).toHaveLength(0);
    expect(r.text).toMatch(/Todavía no cambié nada: tu almuerzo de hoy sigue siendo Cazuela de ave/);
    expect(r.actions[0]).toMatchObject({ kind: "open" });
    // El botón lleva lo pedido («con pollo») para dejar la opción lista para confirmar.
    expect((r.actions[0] as { href: string }).href).toMatch(/^\/comida\/p1:1:1\?cambiar=.*pollo/);
  });

  it("si la IA dice que ya cambió algo, la respuesta se corrige y no queda verificada", async () => {
    const p = scripted([() => ({ content: "Bacán, ya está listo el cambio a pollo con quinoa para tu almuerzo.", toolCalls: [] })]);
    const r = await respond(convo("Ya, pon pollo en el almuerzo"), { provider: p });
    expect(r.text).not.toMatch(/listo el cambio/);
    expect(r.text).toMatch(/Todavía no cambié nada/);
    expect(r.verified).toBe(false);
    expect(r.actions).toHaveLength(1);
    expect(r.actions[0]).toMatchObject({ kind: "open" });
    expect((r.actions[0] as { href: string }).href).toMatch(/^\/comida\/p1:1:1\?cambiar=/);
  });

  it("claimsChange: detecta afirmaciones falsas y deja pasar las propuestas", () => {
    expect(claimsChange("Bacán, ya está listo el cambio a Pollo")).toBe(true);
    expect(claimsChange("Listo, cambié tu almuerzo")).toBe(true);
    expect(claimsChange("Ya registré tu almuerzo")).toBe(true);
    expect(claimsChange("Podemos cambiar tu almuerzo por pollo. ¿Te tinca?")).toBe(false);
    expect(claimsChange("Ya lo guardé en tu memoria", true)).toBe(false);
  });
});

describe("cambio desde el chat (14/12, segunda vuelta)", () => {
  it("la guardia atrapa el presente («te cambio…», «con este cambio…»)", () => {
    expect(claimsChange("Bacán, te cambio la cazuela por Pollo con quinoa y brócoli.")).toBe(true);
    expect(claimsChange("Con este cambio te quedan 1.995 kcal.")).toBe(true);
  });
});
