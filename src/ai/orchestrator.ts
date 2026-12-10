// Orquestador del asistente: la IA conversa y pide herramientas; el motor calcula; el sistema valida.
// 1. Riesgo → respuesta fija sin IA.
// 2. Proveedor permitido según el modo de datos (ficticios/reales) y el permiso de la persona.
// 3. Herramientas (máx. 4 rondas). La respuesta final llega por la herramienta `responder`, con cifras
//    citadas como {clave}: el sistema pone los valores del motor y rechaza claves o números inventados.
// 4. Si algo falla: 1 reintento; si no, respuesta de respaldo escrita por el motor, marcada como tal.
import type { CommunicationProfile } from "@/core/personality";
import {
  RISK_REPLY,
  allowedNumbers,
  enforceVocabulary,
  isRisk,
  unverifiedNumbers,
} from "./guard";
import {
  addMemory,
  detectMemory,
  memoryForPrompt,
  type MemoryInput,
} from "./memory";
import { mockProvider } from "./mock-provider";
import { getProvider } from "./providers";
import { systemPrompt } from "./prompt";
import {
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
  structured: boolean;
};

const MAX_ROUNDS = 4;
const HISTORY = 10;
type Env = Record<string, string | undefined>;

/** ¿Se puede mandar esta conversación a un proveedor externo? (D17, requisito 10 de Chelo) */
export function externalAllowed(
  provider: ChatProvider,
  consent: boolean,
  env: Env,
): { ok: boolean; reason?: string } {
  if (!provider.external) return { ok: true };
  const mode = env.AI_DATA_MODE ?? "ficticios";
  if (mode === "ficticios") return { ok: true };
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
    const r = sys(RISK_REPLY);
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

  const counters = { calls: 0, promptTokens: 0, completionTokens: 0 };
  try {
    const out = await run(provider, input, memory, counters);
    const reply = { ...out.reply, ...(notice ? { notice } : {}) };
    return {
      reply,
      stats: statsOf(reply, { ...counters, model: provider.model }),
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

const PLACEHOLDER = /\{([a-z0-9_]+)\}/g;

/** Reemplaza {clave} por la cifra del motor. Devuelve también las claves que no existen. */
export function fillFigures(
  template: string,
  figures: Record<string, string>,
): { text: string; unknown: string[] } {
  const unknown: string[] = [];
  const text = template.replace(PLACEHOLDER, (all, key: string) => {
    if (key in figures) return figures[key];
    unknown.push(key);
    return all;
  });
  return { text, unknown };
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
  counters: { calls: number; promptTokens: number; completionTokens: number },
): Promise<{ reply: AssistantReply; memory: MemoryItem[] }> {
  const s = input.snapshot;
  const context = dayContext(s);
  const figures: Record<string, string> = { ...contextFigures(s) };
  const history = input.messages
    .slice(-HISTORY)
    .map<ChatMessage>((m) => ({ role: m.role, content: m.content }));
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
  const chat = async (tools = [...TOOL_SPECS, RESPOND_SPEC]) => {
    counters.calls++;
    const r = await provider.chat(msgs, tools);
    if (r.usage) {
      counters.promptTokens += r.usage.promptTokens;
      counters.completionTokens += r.usage.completionTokens;
    }
    return r;
  };

  let final: { mensaje: string; sugerencias?: string[] } | null = null;
  let plain = "";
  let retried = false;
  for (let round = 0; round < MAX_ROUNDS && !final; round++) {
    const reply = await chat(
      round === MAX_ROUNDS - 1 ? [RESPOND_SPEC] : undefined,
    );
    if (!reply.toolCalls.length) {
      plain = reply.content.trim();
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
      if (tc.name === "responder") {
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
          round = MAX_ROUNDS; // se usa el respaldo
        }
        continue;
      }
      const r = runTool(tc.name, tc.args ?? {}, s);
      used.push(tc.name);
      if (r.summary) summaries.push(r.summary);
      if (r.actions) actions.push(...r.actions);
      if (r.remember) toRemember.push(r.remember);
      Object.assign(figures, r.figures);
      const content = JSON.stringify({
        resumen: r.summary,
        cifras: Object.keys(r.figures),
        datos: r.data,
      });
      sources.push(content);
      msgs.push({ role: "tool", toolCallId: tc.id, name: tc.name, content });
    }
  }

  const isMock = provider === mockProvider;
  let structured = false;
  let verified = true;
  let text = "";
  let usedFallback = false;
  if (final) {
    structured = true;
    text = fillFigures(final.mensaje, figures).text;
    verified = !retried;
  } else if (plain) {
    // Respuesta sin estructura: se acepta solo si sus números vienen del sistema.
    const allowed = allowedNumbers([...sources, ...Object.values(figures)]);
    if (unverifiedNumbers(plain, allowed).length) usedFallback = true;
    else text = plain;
    verified = false; // válida, pero sin estructura
  } else usedFallback = true;

  if (usedFallback || !text) {
    text =
      summaries.join(" ") ||
      "No tengo ese dato calculado todavía. Pregúntame por tu día, tu entrenamiento, tu progreso o pídeme cambiar una comida.";
    verified = false;
    usedFallback = true;
  }

  text = stripGreeting(text, started);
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
    ?.filter(
      (x) => typeof x === "string" && x.length < 60 && !PLACEHOLDER.test(x),
    )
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
  };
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
  if (mensaje.length > 900)
    return { ok: false, error: "El mensaje es muy largo: máximo 4 frases." };
  const { unknown } = fillFigures(mensaje, figures);
  if (unknown.length)
    return {
      ok: false,
      error: `Estas claves no existen: ${unknown.join(", ")}. Usa solo: ${Object.keys(figures).join(", ")}.`,
    };
  const handWritten = unverifiedNumbers(
    mensaje.replace(PLACEHOLDER, " "),
    allowedNumbers(sources),
  );
  if (handWritten.length)
    return {
      ok: false,
      error: `No escribas números a mano (${handWritten.join(", ")}): usa {clave}.`,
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
