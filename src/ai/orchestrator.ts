// Orquestador del asistente: la IA conversa y pide herramientas; el motor calcula; el sistema valida.
// 1. Riesgo → respuesta fija sin IA.
// 2. Proveedor permitido según el modo de datos (ficticios/reales) y el permiso de la persona.
// 3. Herramientas (máx. 4 rondas). La respuesta final llega por la herramienta `responder`, con cifras
//    citadas como {clave}: el sistema pone los valores del motor y rechaza claves o números inventados.
// 4. Si algo falla: 1 reintento; si no, respuesta de respaldo escrita por el motor, marcada como tal.
import type { CommunicationProfile } from "@/core/personality";
import { changeButton, claimsChange, confirmIntent, notChangedYet, planIntent, savedMeal } from "./plan-intents";
import {
  fillFigures,
  hasArithmetic,
  hasTokens,
  withoutTokens,
} from "./figures";
import {
  riskReply,
  allowedNumbers,
  unverifiedNutritionNumbers,
  enforceVocabulary,
  isRisk,
} from "./guard";
import {
  norm,
  addMemory,
  detectMemory,
  memoryForPrompt,
  type MemoryInput,
} from "./memory";
import { mockProvider, pickTools, previousSlot, wantsMealSwap } from "./mock-provider";
import { estimateTokens, getProvider } from "./providers";
import { systemPrompt } from "./prompt";
import {
  RECORDAR,
  RESPOND_SPEC,
  TOOL_SPECS,
  contextFigures,
  dayContext,
  runTool,
} from "./tools";
import {
  ProviderError,
  type AssistantAction,
  type AssistantReply,
  type ChatMessage,
  type ChatProvider,
  type MemoryItem,
  type ProviderErrorKind,
  type ToolCall,
  type ProviderReply,
  type UserSnapshot,
} from "./types";

export type Turn = { role: "user" | "assistant"; content: string };

export type ChatInput = {
  /** Historial de la conversación (lo guarda el servidor) con el mensaje nuevo al final. */
  messages: Turn[];
  snapshot: UserSnapshot;
  profile: CommunicationProfile;
  /** La persona autorizó enviar su conversación a un proveedor en la nube (Perfil → Privacidad). */
  consentExternal: boolean;
  /** Foto de comida (data URL) que acompaña al último mensaje. Se usa en esta llamada y no se guarda. */
  image?: string;
};

/** Datos de la llamada para métricas: sin contenido de la conversación. */
export type CallStats = {
  provider: string;
  model?: string;
  mode: AssistantReply["mode"];
  calls: number;
  promptTokens: number;
  completionTokens: number;
  latencyMs: number;
  tools: string[];
  error?: ProviderErrorKind;
  /** Código corto del proveedor (sin contenido), para diagnosticar. */
  errorCode?: string;
  /** Motivo si la respuesta de la IA se reemplazó por la del motor. */
  fallback?: FallbackReason;
  structured: boolean;
  /** Llamadas al modelo que fallaron (se cuentan en el costo con tokens de entrada estimados). */
  failedCalls?: number;
};
type Counters = {
  calls: number;
  promptTokens: number;
  completionTokens: number;
  failedCalls?: number;
};

const MAX_ROUNDS = 4;
/** Máximo de llamadas al modelo por mensaje (rondas, reintento de validación y de herramientas incluidos). */
export const maxCallsPerRequest = (env: Env = process.env) =>
  Math.min(6, Math.max(1, Number(env.AI_MAX_CALLS_PER_REQUEST) || 4));
/** Mensajes previos que se envían (no todo el historial) y largo máximo de cada uno: ahorra tokens. */
const HISTORY = 6;
const HISTORY_CHARS = 400;
export const PHOTO_NEEDS_AI =
  "Para leer fotos necesito la IA en la nube y ahora no está disponible. Cuéntame qué comiste, por ejemplo «arroz con pollo y ensalada», y lo calculo.";
type Env = Record<string, string | undefined>;

/**
 * Modo de datos efectivo (SEG-04). «ficticios» (sin permiso de la persona) solo existe en desarrollo y pruebas:
 * en producción SIEMPRE se trata como «reales», aunque la variable falte o diga otra cosa, para que nunca se
 * envíen datos reales a la nube sin el consentimiento guardado en la base.
 */
export function aiDataMode(env: Env): "ficticios" | "reales" {
  if (env.NODE_ENV === "production") return "reales";
  return env.AI_DATA_MODE === "reales" ? "reales" : "ficticios";
}

/** ¿Se puede mandar esta conversación a un proveedor externo? (D17, requisito 10 de Chelo) */
export function externalAllowed(
  provider: ChatProvider,
  consent: boolean,
  env: Env,
): { ok: boolean; reason?: string } {
  if (!provider.external) return { ok: true };
  if (aiDataMode(env) === "ficticios") return { ok: true };
  // A6 (decisión de Chelo 13/12): la IA en la nube queda APAGADA para el público hasta completar las validaciones
  // nutricional y legal. Se enciende solo con E4F_AI_PUBLIC=1 (además de AI_VERIFIED_PROVIDERS y el consentimiento).
  if (env.E4F_AI_PUBLIC !== "1")
    return {
      ok: false,
      reason: "La IA en la nube todavía no está habilitada en eat4fun (faltan revisiones profesionales).",
    };
  const verified = (env.AI_VERIFIED_PROVIDERS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (!verified.includes(provider.id))
    return {
      ok: false,
      reason:
        "Con datos reales solo se usan proveedores con condiciones de privacidad verificadas, y este todavía no lo está.",
    };
  if (!consent)
    return {
      ok: false,
      reason: "La IA en la nube está desactivada en tu perfil.",
    };
  return { ok: true };
}

export async function respond(
  input: ChatInput,
  opts: {
    provider?: ChatProvider;
    env?: Env;
    now?: () => number;
    /** Motivo para usar el respaldo (p. ej. presupuesto del día). */ fallbackReason?: string;
  } = {},
): Promise<{ reply: AssistantReply; stats: CallStats; memory: MemoryItem[] }> {
  const env = opts.env ?? process.env;
  const now = opts.now ?? Date.now;
  const started = now();
  const memory = input.snapshot.memory ?? [];
  const userText =
    [...input.messages]
      .reverse()
      .find((m) => m.role === "user")
      ?.content.trim() ?? "";
  const sys = (text: string): AssistantReply => ({
    text,
    actions: [],
    suggestions: [],
    provider: "sistema",
    verified: true,
    tools: [],
    mode: "sistema",
    structured: false,
    remembered: [],
  });
  const statsOf = (
    r: AssistantReply,
    extra: Partial<CallStats> = {},
  ): CallStats => ({
    provider: r.provider,
    mode: r.mode,
    calls: 0,
    promptTokens: 0,
    completionTokens: 0,
    latencyMs: now() - started,
    tools: r.tools,
    structured: r.structured,
    ...extra,
  });

  if (!userText) {
    const r = sys("¿En qué te ayudo?");
    return { reply: r, stats: statsOf(r), memory };
  }
  // Riesgo: no pasa por la IA ni lleva humor.
  if (isRisk(userText)) {
    const r = sys(riskReply(userText));
    return { reply: r, stats: statsOf(r), memory };
  }

  // Pedidos sobre la minuta guardada: se resuelven sin IA (0 tokens) y solo proponen abrir la pantalla que confirma.
  const pi = planIntent(userText, input.snapshot) ?? confirmIntent(userText, previousSlot(input.messages), input.snapshot, userWishes(input.messages));
  if (pi && !input.image) {
    const r: AssistantReply = { ...sys(pi.text), actions: pi.actions, suggestions: pi.suggestions, tools: [pi.intent] };
    return { reply: r, stats: statsOf(r), memory };
  }

  let provider = opts.provider ?? (await getProvider(env));
  let notice: string | undefined;
  const gate = externalAllowed(provider, input.consentExternal, env);
  if (!gate.ok) {
    provider = mockProvider;
    notice = `${gate.reason} Respondí con el respaldo del sistema, sin IA.`;
  } else if (provider === mockProvider) {
    notice = `${opts.fallbackReason ?? "No hay un proveedor de IA configurado."} Respondí con el respaldo del sistema, sin IA.`;
  }

  // Foto sin un modelo que pueda verla: el motor no adivina, pide la descripción.
  if (input.image && !provider.vision) {
    const r: AssistantReply = {
      ...sys(PHOTO_NEEDS_AI),
      provider: provider.id,
      mode: "respaldo",
      suggestions: ["Almorcé arroz con pollo y ensalada"],
      ...(notice ? { notice } : {}),
    };
    return { reply: r, stats: statsOf(r, { model: provider.model }), memory };
  }

  // Cierre A5: porciones estándar del catálogo completo para estimar preparaciones chilenas (solo en el servidor).
  if (!input.snapshot.catalogPortion && typeof window === "undefined") {
    try {
      const { catalogPortionLookup } = await import("@/server/catalog");
      input = { ...input, snapshot: { ...input.snapshot, catalogPortion: await catalogPortionLookup() } };
    } catch {
      // Sin catálogo completo: lo reconocido queda «por confirmar porción», como antes.
    }
  }

  const counters: Counters = { calls: 0, promptTokens: 0, completionTokens: 0 };
  try {
    const out = await run(
      provider,
      input,
      memory,
      counters,
      maxCallsPerRequest(env),
    );
    if (out.fallback)
      notice = `${FALLBACK_NOTICE[out.fallback]} Respondí con el cálculo del motor, sin IA.`;
    const reply = { ...out.reply, ...(notice ? { notice } : {}) };
    return {
      reply,
      stats: statsOf(reply, {
        ...counters,
        model: provider.model,
        ...(out.fallback ? { fallback: out.fallback } : {}),
      }),
      memory: out.memory,
    };
  } catch (e) {
    // El proveedor falló (sin clave, límite gratis agotado, caído, lento): el sistema responde igual.
    const kind: ProviderErrorKind =
      e instanceof ProviderError ? e.kind : "bad_response";
    const out = await run(mockProvider, input, memory, {
      calls: 0,
      promptTokens: 0,
      completionTokens: 0,
    });
    const reply = {
      ...out.reply,
      notice: `${FAIL_NOTICE[kind]} Respondí con el respaldo del sistema, sin IA.`,
    };
    return {
      reply,
      stats: statsOf(reply, {
        ...counters,
        model: provider.model,
        error: kind,
        ...(e instanceof ProviderError && e.code ? { errorCode: e.code } : {}),
        provider: provider.id,
      }),
      memory: out.memory,
    };
  }
}

const FAIL_NOTICE: Record<ProviderErrorKind, string> = {
  timeout: "La IA tardó demasiado.",
  rate_limited: "Se alcanzó el límite gratis del proveedor de IA por ahora.",
  auth: "Falta o no sirve la clave del proveedor de IA.",
  unavailable: "El proveedor de IA no está disponible.",
  bad_response: "La IA respondió algo que no pude usar.",
};

export { fillFigures } from "./figures";

/** Recorta un mensaje antiguo del historial (los recientes y el actual van completos). */
export function clip(text: string, max: number) {
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}

/**
 * Quita un trozo repetido seguido («es día de descanso porque es día de descanso porque…»), que aparece cuando
 * la IA escribe la misma idea que ya trae una clave.
 */
export function collapseRepeats(text: string): string {
  let out = text;
  for (let i = 0; i < 3; i++) {
    const next = out.replace(/(\b[^.!?]{12,120}?)(?:[\s,;:]+\1)+/giu, "$1");
    if (next === out) break;
    out = next;
  }
  return out;
}

/** Quita saludos al inicio cuando la conversación ya empezó (requisito 2: sin saludos innecesarios). */
export function stripGreeting(
  text: string,
  conversationStarted: boolean,
): string {
  if (!conversationStarted) return text;
  const out = text.replace(
    /^\s*[¡]?\s*(hola|buenas|buenos d[ií]as|buenas tardes|buenas noches|qu[eé] tal|qu[eé] onda)\b[^.!?\n]{0,25}[.!?,]\s*/i,
    "",
  );
  return out ? out[0].toUpperCase() + out.slice(1) : text;
}

async function run(
  provider: ChatProvider,
  input: ChatInput,
  memory: MemoryItem[],
  counters: Counters,
  maxCalls = 4,
): Promise<{
  reply: AssistantReply;
  memory: MemoryItem[];
  fallback?: FallbackReason;
}> {
  const s = input.snapshot;
  const lastUserText = [...input.messages].reverse().find((m) => m.role === "user")?.content ?? "";
  const context: Record<string, unknown> = { ...dayContext(s) };
  const figures: Record<string, string> = { ...contextFigures(s) };
  // A5: la explicación técnica del tipo de día solo va cuando la persona pregunta por qué o por los carbohidratos;
  // si no, el modelo la pegaba en cualquier respuesta y sonaba a contador de calorías.
  if (!asksWhyDayType(lastUserText)) {
    delete context.por_que_este_tipo_de_dia;
    delete figures.razon_tipo_dia;
    delete figures.comparacion_carbohidratos;
  }
  // A5: proponer_cambio_comida solo se ofrece si la persona pidió cambiar una comida.
  // 14/12: un «sí, no quiero cazuela» terminó en «Agregar pesas de 60 min»: proponer un entrenamiento solo si la
  // persona habla de entrenar.
  const talksTraining = /entren|pesas|corr[oei]|trot|bici|pedal|nad[oa]|natacion|futbol|gym|gimnasio|deporte|ejercicio|cardio|yoga|pilates|crossfit|partido/.test(norm(lastUserText));
  const offered = TOOL_SPECS.filter(
    (t) => (t.name !== "proponer_cambio_comida" || wantsMealSwap(lastUserText)) && (t.name !== "proponer_entrenamiento" || talksTraining),
  );
  const recent = input.messages.slice(-HISTORY);
  const history = recent.map<ChatMessage>((m, i) => {
    const last = i === recent.length - 1;
    const content = last ? m.content : clip(m.content, HISTORY_CHARS);
    return last && m.role === "user" && input.image
      ? { role: "user", content, images: [input.image] }
      : { role: m.role, content };
  });
  const started = input.messages
    .slice(0, -1)
    .some((m) => m.role === "assistant");
  const msgs: ChatMessage[] = [
    {
      role: "system",
      content: systemPrompt(input.profile, context, {
        figures: Object.keys(figures),
        memory: memoryForPrompt(memory),
        started,
      }),
    },
    ...history,
  ];

  const sources = [
    JSON.stringify(context),
    ...input.messages.filter((m) => m.role === "user").map((m) => m.content),
  ];
  const summaries: string[] = [];
  const actions: AssistantAction[] = [];
  const used: string[] = [];
  const toRemember: MemoryInput[] = [];
  const chat = async (tools = [...offered, RESPOND_SPEC]) => {
    // Tope duro de llamadas al modelo por solicitud: nunca hay reintentos ilimitados.
    if (counters.calls >= maxCalls)
      throw new ProviderError(
        "bad_response",
        "se alcanzó el máximo de llamadas por solicitud",
        false,
        undefined,
        "max_llamadas",
      );
    counters.calls++;
    let r: ProviderReply;
    try {
      r = await provider.chat(msgs, tools);
    } catch (e) {
      // La llamada fallida igual cuenta en el costo: tokens de entrada estimados.
      counters.failedCalls = (counters.failedCalls ?? 0) + 1;
      counters.promptTokens +=
        e instanceof ProviderError && e.estimatedPromptTokens != null
          ? e.estimatedPromptTokens
          : provider.external
            ? estimateTokens(msgs, tools)
            : 0;
      throw e;
    }
    if (r.usage) {
      counters.promptTokens += r.usage.promptTokens;
      counters.completionTokens += r.usage.completionTokens;
    }
    return r;
  };

  let proposal: { title: string; summary: string } | null = null;
  const done = new Set<string>();
  const execTool = (tc: ToolCall) => {
    // Si el modelo pide algo que el sistema ya le entregó, no se repite (ahorra tokens).
    const key = `${tc.name}:${JSON.stringify(tc.args ?? {})}`;
    if (
      done.has(key) ||
      (tc.name !== "proponer_cambio_comida" &&
        tc.name !== "recordar" &&
        [...done].some((k) => k.startsWith(`${tc.name}:`)))
    ) {
      msgs.push({
        role: "tool",
        toolCallId: tc.id,
        name: tc.name,
        content: '{"nota":"ya entregado arriba"}',
      });
      return;
    }
    done.add(key);
    const r = runTool(tc.name, tc.args ?? {}, s);
    used.push(tc.name);
    if (r.summary) summaries.push(r.summary);
    if (r.actions) actions.push(...r.actions);
    if (r.actions?.some((a) => a.kind === "swap"))
      proposal = {
        title: String(r.figures.propuesta_plato ?? ""),
        summary: r.summary,
      };
    if (r.remember) toRemember.push(r.remember);
    Object.assign(figures, r.figures);
    // Al modelo va lo justo: el resumen, las cifras citables y los datos (sin repetir lo que ya está en cifras).
    const content = JSON.stringify({
      resumen: r.summary,
      cifras: r.figures,
      datos: r.data,
    });
    sources.push(content);
    msgs.push({ role: "tool", toolCallId: tc.id, name: tc.name, content });
  };

  // El sistema adelanta las herramientas que la pregunta claramente necesita. Así casi siempre basta una
  // llamada al modelo (solo `responder`), lo que cuida el límite de tokens por minuto del plan gratis.
  const userText =
    [...input.messages].reverse().find((m) => m.role === "user")?.content ?? "";
  // Con foto el sistema no adivina qué hay en el plato: primero la mira el modelo.
  const pre = (
    input.image ? [] : pickTools(userText, previousSlot(input.messages), { strict: true })
  ).map((t, i) => ({
    ...t,
    id: `pre_${i}`,
  }));
  if (pre.length) {
    msgs.push({ role: "assistant", content: "", toolCalls: pre });
    pre.forEach(execTool);
  }

  let final: { mensaje: string; sugerencias?: string[] } | null = null;
  let plain = "";
  let retried = false;
  let emptyRetried = false;
  let invalidFinal = false;
  for (let round = 0; round < MAX_ROUNDS && !final; round++) {
    const tools =
      round === MAX_ROUNDS - 1 || retried
        ? [RESPOND_SPEC]
        : round === 0 && pre.length
          ? // Con datos adelantados: responder, recordar y las mismas herramientas adelantadas (por si pide «otra»).
            // Ofrecer menos de lo que el modelo quiere llamar hace que Groq responda 400.
            [
              RESPOND_SPEC,
              RECORDAR,
              ...offered.filter(
                (t) =>
                  t.name !== "recordar" && pre.some((x) => x.name === t.name),
              ),
            ]
          : [...offered, RESPOND_SPEC];
    let reply: ProviderReply;
    try {
      reply = await chat(tools);
    } catch (e) {
      // Si el modelo intentó usar una herramienta que no se le ofreció, se repite la ronda con todas.
      if (
        e instanceof ProviderError &&
        e.kind === "bad_response" &&
        tools.length < offered.length + 1
      )
        reply = await chat([...offered, RESPOND_SPEC]);
      else throw e;
    }
    if (!reply.toolCalls.length) {
      plain = reply.content.trim();
      // Respuesta vacía (por ejemplo, el razonamiento se comió el tope de salida): un reintento pidiendo solo `responder`.
      if ((!plain || isStall(plain)) && !emptyRetried && round < MAX_ROUNDS - 1) {
        emptyRetried = true;
        retried = true;
        msgs.push({
          role: "user",
          content:
            "(Sistema) Tu respuesta llegó vacía o solo pedía tiempo. Responde ahora con la herramienta `responder`, usando los datos que ya tienes.",
        });
        continue;
      }
      break;
    }
    msgs.push({
      role: "assistant",
      content: reply.content,
      toolCalls: reply.toolCalls,
    });
    // Primero las herramientas de datos, al final `responder`, para que pueda citar sus cifras.
    for (const tc of [...reply.toolCalls].sort(
      (a, b) => Number(a.name === "responder") - Number(b.name === "responder"),
    )) {
      if (tc.name !== "responder") {
        execTool(tc);
        continue;
      }
      const check = validateFinal(tc.args, figures, sources);
      if (check.ok) {
        final = check.value;
        msgs.push({
          role: "tool",
          toolCallId: tc.id,
          name: tc.name,
          content: '{"ok":true}',
        });
      } else if (!retried) {
        retried = true;
        msgs.push({
          role: "tool",
          toolCallId: tc.id,
          name: tc.name,
          content: JSON.stringify({ ok: false, error: check.error }),
        });
      } else {
        msgs.push({
          role: "tool",
          toolCallId: tc.id,
          name: tc.name,
          content: '{"ok":false}',
        });
        invalidFinal = true;
        round = MAX_ROUNDS; // se usa el respaldo
      }
    }
  }

  const isMock = provider === mockProvider;
  let structured = false;
  let verified = true;
  let text = "";
  let fallback: FallbackReason | undefined;
  if (final) {
    structured = true;
    text = fillFigures(final.mensaje, figures).text;
    verified = !retried;
  } else if (plain && !isStall(plain)) {
    // Respuesta sin estructura: se acepta solo si sus cifras se resuelven y vienen del sistema.
    const filled = fillFigures(plain, figures);
    const allowed = allowedNumbers([...sources, ...Object.values(figures)]);
    if (filled.unknown.length || hasArithmetic(filled.text))
      fallback = "expresion_invalida";
    else if (unverifiedNutritionNumbers(withoutTokens(plain), allowed).length)
      fallback = "cifras_a_mano";
    else text = filled.text;
    verified = false; // válida, pero sin estructura
  } else fallback = invalidFinal ? "validacion" : "sin_respuesta";

  if (fallback || !text) {
    fallback ??= "sin_respuesta";
    text =
      summaries.join(" ") ||
      "No tengo ese dato calculado todavía. Pregúntame por tu día, tu entrenamiento, tu progreso o pídeme cambiar una comida.";
    verified = false;
  }
  const usedFallback = !!fallback;

  text = collapseRepeats(stripGreeting(text, started));
  // Si hay una propuesta de cambio, el texto tiene que decir qué se propone; el botón confirma, no el chat.
  const prop = proposal as { title: string; summary: string } | null; // se asigna dentro de execTool
  if (prop && !usedFallback) {
    text = text
      .replace(/[^.!?]*\b(confirm[ae]s?|confirmar)\b[^.!?]*\?/gi, "")
      .trim();
    const key = norm(prop.title).split(" ").slice(0, 2).join(" ");
    if (key && !norm(text).includes(key))
      text = `${prop.summary} ${text}`.trim();
    text ||= prop.summary;
  }
  // El chat no cambia la minuta ni registra comidas (eso pasa con un botón que el servidor valida). Si la IA dice que
  // ya lo hizo, la respuesta se reemplaza por lo que de verdad pasó y se ofrece el botón real.
  if (claimsChange(text, used.includes("recordar"))) {
    const slot = SLOT_FROM_TEXT(lastUserText) ?? previousSlot(input.messages);
    const meal = savedMeal(s, slot);
    text = meal
      ? notChangedYet(meal)
      : prop
        ? `${(prop as { summary: string }).summary} Para aplicarlo, toca el botón: hasta entonces no cambia nada.`
        : "Todavía no cambié ni registré nada: los cambios se confirman con un botón. Puedes cambiar una comida desde Plan con «Cambiar».";
    // Solo el botón que corresponde: otras acciones que la IA haya sumado (un entrenamiento, por ejemplo) confunden aquí.
    if (meal) actions.splice(0, actions.length, changeButton(meal, userWishes(input.messages)));
    else if (!prop) actions.push({ kind: "open", label: "Ver mi minuta", href: "/plan" });
    verified = false;
  }
  const vocab = enforceVocabulary(text, input.profile);
  if (vocab.changed) verified = false;

  // Memoria: con IA, lo que pidió guardar con `recordar`; en respaldo, frases explícitas de la persona.
  if (isMock || usedFallback)
    toRemember.push(
      ...detectMemory(
        [...input.messages].reverse().find((m) => m.role === "user")?.content ??
          "",
      ),
    );
  let mem = memory;
  const remembered: MemoryItem[] = [];
  for (const m of toRemember) {
    const r = addMemory(mem, m);
    mem = r.list;
    if (r.added) remembered.push(r.added);
  }

  const suggestions = final?.sugerencias
    ?.filter((x) => typeof x === "string" && x.length < 60 && !hasTokens(x))
    .slice(0, 3);
  return {
    reply: {
      text: vocab.text,
      actions: dedupe(actions),
      suggestions: suggestions?.length ? suggestions : suggestionsFor(used, s),
      provider: provider.id,
      verified: verified && !usedFallback,
      tools: used,
      mode: isMock || usedFallback ? "respaldo" : "ia",
      structured,
      remembered,
    },
    memory: mem,
    fallback: isMock ? undefined : fallback,
  };
}

/** Lo que la persona pidió en sus últimos mensajes («con pollo», «no quiero cazuela»), para preparar la opción. */
const userWishes = (messages: { role: string; content: string }[]) =>
  messages
    .filter((m) => m.role === "user")
    .slice(-3)
    .map((m) => m.content)
    .join(" ")
    .slice(0, 200);

const SLOT_FROM_TEXT = (t: string) => previousSlot([{ role: "user", content: t }, { role: "user", content: "" }]);

/** Por qué una respuesta de la IA no se usó (para métricas y para mejorar el prompt). */
export type FallbackReason =
  | "validacion"
  | "expresion_invalida"
  | "cifras_a_mano"
  | "sin_respuesta";
const FALLBACK_NOTICE: Record<FallbackReason, string> = {
  validacion: "La respuesta de la IA no pasó la validación de cifras.",
  expresion_invalida: "La IA intentó un cálculo que no pude verificar.",
  cifras_a_mano: "La IA escribió cifras que no vienen del motor.",
  sin_respuesta: "La IA no terminó su respuesta.",
};

/** La persona pregunta por qué el día es de este tipo o por sus carbohidratos. */
export function asksWhyDayType(text: string): boolean {
  const t = text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  return /por ?que|carbo|tipo de dia|dia de (descanso|fuerza|aerobico)|si entreno|cambia algo/.test(t);
}

/** A5 (Gemini real): «dame un segundo», «déjame revisar»… sin respuesta. No sirve: el turno termina ahí. */
export function isStall(text: string): boolean {
  const t = text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[!¡.…,]/g, " ").replace(/\s+/g, " ").trim();
  if (t.length > 90) return false;
  return /^(ok |ya |listo |perfecto |claro |bueno |vale )?(dame|deja ?me|espera|un|un momento|un segundo|enseguida|altiro|al tiro|ahora|voy|estoy|permiteme)\b.*\b(segundo|momento|revis\w*|calcul\w*|busc\w*|mir\w*|ver(lo)?|chequ\w*|consult\w*)\b/.test(t)
    && !/\d/.test(t);
}

/** Valida la respuesta estructurada: claves conocidas, sin números de nutrición escritos a mano. */
export function validateFinal(
  args: Record<string, unknown>,
  figures: Record<string, string>,
  sources: string[],
):
  | { ok: true; value: { mensaje: string; sugerencias?: string[] } }
  | { ok: false; error: string } {
  const mensaje = typeof args.mensaje === "string" ? args.mensaje.trim() : "";
  if (!mensaje) return { ok: false, error: "Falta «mensaje»." };
  if (isStall(mensaje))
    return { ok: false, error: "No pidas tiempo («dame un segundo»): ya tienes los datos. Da la respuesta completa ahora." };
  if (mensaje.length > 900)
    return { ok: false, error: "El mensaje es muy largo: máximo 4 frases." };
  const { unknown } = fillFigures(mensaje, figures);
  if (unknown.length)
    return {
      ok: false,
      error: `No pude resolver: ${unknown.map((u) => `{${u}}`).join(", ")}. Dentro de {} va solo una clave, o una resta o suma de dos claves de la misma unidad. Claves disponibles: ${Object.keys(figures).join(", ")}.`,
    };
  if (hasArithmetic(fillFigures(mensaje, figures).text))
    return {
      ok: false,
      error:
        "No hagas cuentas con cifras (ni restas ni sumas): usa la clave que ya trae el resultado, por ejemplo {restante_carbohidratos} o {consumido_carbohidratos}.",
    };
  const handWritten = unverifiedNutritionNumbers(
    withoutTokens(mensaje),
    allowedNumbers(sources),
  );
  if (handWritten.length)
    return {
      ok: false,
      error: `Escribiste a mano ${handWritten.join(", ")}: cada valor nutricional va como {clave}, y la clave ya incluye la unidad.`,
    };
  const sugerencias = Array.isArray(args.sugerencias)
    ? args.sugerencias.map(String)
    : undefined;
  return { ok: true, value: { mensaje, sugerencias } };
}

function dedupe(list: AssistantAction[]) {
  const seen = new Set<string>();
  return list.filter((a) =>
    seen.has(a.label) ? false : (seen.add(a.label), true),
  );
}

function suggestionsFor(tools: string[], s: UserSnapshot): string[] {
  const trains = s.trainings.some((t) => t.date === s.today);
  if (tools.includes("proponer_cambio_comida"))
    return ["Otra opción", "¿Cómo va mi día?"];
  if (tools.includes("estrategia_entrenamiento"))
    return ["¿Y después de entrenar?", "Cámbiame la cena"];
  if (tools.includes("progreso_corporal"))
    return ["¿Cómo va mi día?", "¿Qué como antes de entrenar?"];
  if (tools.includes("proponer_entrenamiento"))
    return ["¿Qué como antes?", "¿Cómo queda mi día?"];
  return [
    trains
      ? "¿Qué como antes de entrenar?"
      : "¿Por qué menos carbohidratos hoy?",
    "Cámbiame la cena",
    "¿Cómo va mi progreso?",
  ];
}
