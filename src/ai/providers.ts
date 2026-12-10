// Proveedores de IA intercambiables (AI_PROVIDER en .env.local). Todos usan el formato compatible con OpenAI,
// así que basta con fetch: sin SDK ni dependencias. Las claves solo se leen en el servidor.
import {
  ProviderError,
  type ChatMessage,
  type ChatProvider,
  type ProviderReply,
  type ToolSpec,
} from "./types";
import { mockProvider } from "./mock-provider";

type Config = {
  id: string;
  baseUrl: string;
  model: string;
  apiKey?: string;
  external: boolean;
  noThink?: boolean;
  timeoutMs?: number;
  toolChoice?: "auto" | "required";
  extraBody?: Record<string, unknown>;
  /** Tokens por minuto que nos damos (bajo el límite del proveedor). */
  tokensPerMinute?: number;
  /** Máxima espera para no chocar con el límite; si hay que esperar más, se usa el respaldo. */
  maxWaitMs?: number;
};

function toOpenAI(messages: ChatMessage[]) {
  return messages.map((m) => {
    if (m.role === "tool")
      return { role: "tool", tool_call_id: m.toolCallId, content: m.content };
    if (m.role === "assistant")
      return {
        role: "assistant",
        content: m.content || null,
        ...(m.toolCalls?.length
          ? {
              tool_calls: m.toolCalls.map((t) => ({
                id: t.id,
                type: "function",
                function: { name: t.name, arguments: JSON.stringify(t.args) },
              })),
            }
          : {}),
      };
    return { role: m.role, content: m.content };
  });
}

/** Quita el razonamiento interno que algunos modelos locales devuelven (<think>…</think>). */
export function stripThinking(s: string) {
  return s.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
}

// ---- Control de ritmo (plan gratis) ----
// Groq gratis limita tokens por minuto (gpt-oss-20b: 8.000). Antes de cada llamada se estima su tamaño y,
// si no cabe en la ventana del último minuto, se espera un poco; si la espera sería larga, se responde con
// el respaldo en vez de chocar con el límite.
const windowByProvider = new Map<string, { at: number; tokens: number }[]>();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Código corto del error del proveedor, para métricas. Nunca se guarda el detalle: puede traer
 * texto de la conversación (por ejemplo "failed_generation").
 */
export function errorCode(status: number, detail: string): string {
  if (
    /not in request\.tools|was not in request|unknown tool|tool .* not found/i.test(
      detail,
    )
  )
    return "tool_not_offered";
  if (
    /did not match schema|parameters for tool|tool call validation/i.test(
      detail,
    )
  )
    return "tool_schema";
  if (/tool_use_failed|failed_generation/i.test(detail))
    return "tool_use_failed";
  if (/context_length|maximum context|too many tokens/i.test(detail))
    return "context_length";
  let code = "";
  try {
    const j = JSON.parse(detail);
    code = String(j?.error?.code ?? j?.error?.type ?? "");
  } catch {}
  return /^[a-z_]{1,40}$/.test(code) ? code : `http_${status}`;
}

export function estimateTokens(
  messages: ChatMessage[],
  tools: ToolSpec[],
): number {
  // ~3,2 caracteres por token en español, más la respuesta y el razonamiento corto.
  return (
    Math.ceil(
      JSON.stringify(messages).length / 3.2 +
        JSON.stringify(tools).length / 3.2,
    ) + 400
  );
}

export async function waitForBudget(
  id: string,
  need: number,
  perMinute: number,
  maxWaitMs: number,
  now = Date.now,
): Promise<void> {
  const list = (windowByProvider.get(id) ?? []).filter(
    (x) => now() - x.at < 60_000,
  );
  windowByProvider.set(id, list);
  let used = list.reduce((a, x) => a + x.tokens, 0);
  if (used + need <= perMinute) return;
  // Cuándo se libera lo suficiente.
  let wait = 0;
  for (const x of list) {
    used -= x.tokens;
    wait = 60_000 - (now() - x.at);
    if (used + need <= perMinute) break;
  }
  if (wait > maxWaitMs)
    throw new ProviderError(
      "rate_limited",
      `${id}: se alcanzó el ritmo del plan gratis`,
      false,
      wait,
    );
  await sleep(Math.max(0, wait));
}

export function recordTokens(id: string, tokens: number, now = Date.now()) {
  const list = windowByProvider.get(id) ?? [];
  list.push({ at: now, tokens });
  windowByProvider.set(id, list);
}

export function resetRate() {
  windowByProvider.clear();
}

/**
 * Proveedor con control de ritmo y reintentos acotados: una vez si el modelo arma mal una llamada a herramienta
 * (Groq: 400 "tool_use_failed") y una vez tras un 429 si el proveedor pide esperar poco.
 */
export function openAICompatible(c: Config): ChatProvider {
  const p = rawProvider(c);
  const perMinute = c.tokensPerMinute ?? Infinity;
  const maxWait = c.maxWaitMs ?? 10_000;
  const call = async (messages: ChatMessage[], tools: ToolSpec[]) => {
    const need = estimateTokens(messages, tools);
    if (Number.isFinite(perMinute))
      await waitForBudget(c.id, need, perMinute, maxWait);
    try {
      const r = await p.chat(messages, tools);
      recordTokens(
        c.id,
        r.usage ? r.usage.promptTokens + r.usage.completionTokens : need,
      );
      return r;
    } catch (e) {
      recordTokens(c.id, need);
      throw e;
    }
  };
  return {
    ...p,
    async chat(messages, tools) {
      try {
        return await call(messages, tools);
      } catch (e) {
        if (!(e instanceof ProviderError)) throw e;
        if (e.retryable) return call(messages, tools);
        if (
          e.kind === "rate_limited" &&
          e.retryAfterMs != null &&
          e.retryAfterMs <= maxWait
        ) {
          await sleep(e.retryAfterMs);
          return call(messages, tools);
        }
        throw e;
      }
    },
  };
}

function rawProvider(c: Config): ChatProvider {
  return {
    id: c.id,
    external: c.external,
    model: c.model,
    async chat(
      messages: ChatMessage[],
      tools: ToolSpec[],
    ): Promise<ProviderReply> {
      if (c.external && !c.apiKey)
        throw new ProviderError(
          "auth",
          `${c.id}: falta la clave en .env.local`,
        );
      let res: Response;
      try {
        res = await fetch(`${c.baseUrl.replace(/\/$/, "")}/chat/completions`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(c.apiKey ? { Authorization: `Bearer ${c.apiKey}` } : {}),
          },
          body: JSON.stringify({
            model: c.model,
            temperature: 0.5,
            // Qwen3 razona en voz alta por defecto; "/no_think" lo apaga y responde mucho más rápido en local.
            messages: toOpenAI(
              c.noThink
                ? messages.map((m) =>
                    m.role === "system"
                      ? { ...m, content: `${m.content}\n/no_think` }
                      : m,
                  )
                : messages,
            ),
            // "required" obliga a terminar con la herramienta `responder` (respuesta estructurada).
            ...(tools.length
              ? {
                  tools: tools.map((t) => ({ type: "function", function: t })),
                  tool_choice: c.toolChoice ?? "auto",
                }
              : {}),
            ...c.extraBody,
          }),
          signal: AbortSignal.timeout(c.timeoutMs ?? 30_000),
        });
      } catch (e) {
        const name = (e as Error)?.name;
        if (name === "TimeoutError" || name === "AbortError")
          throw new ProviderError("timeout", `${c.id} no respondió a tiempo`);
        throw new ProviderError("unavailable", `${c.id} no está disponible`);
      }
      if (res.status === 429) {
        const ra = Number(res.headers.get("retry-after"));
        throw new ProviderError(
          "rate_limited",
          `${c.id}: límite de uso alcanzado`,
          false,
          Number.isFinite(ra) && ra > 0 ? ra * 1000 : undefined,
        );
      }
      if (res.status === 401 || res.status === 403)
        throw new ProviderError("auth", `${c.id}: clave inválida`);
      if (!res.ok) {
        const detail = await res.text().catch(() => "");
        const code = errorCode(res.status, detail);
        if (res.status === 404)
          throw new ProviderError(
            "unavailable",
            `${c.id} respondió 404`,
            false,
            undefined,
            code,
          );
        // Llamada a herramienta mal formada: vale la pena un reintento.
        // (Si pidió una herramienta que no se le ofreció, reintentar igual no sirve: el orquestador ofrece todas.)
        const retry =
          res.status === 400 &&
          (code === "tool_use_failed" || code === "tool_schema");
        throw new ProviderError(
          "bad_response",
          `${c.id} respondió ${res.status}`,
          retry,
          undefined,
          code,
        );
      }
      let json: {
        choices?: {
          message?: {
            content?: string | null;
            tool_calls?: {
              id?: string;
              function: { name: string; arguments: string | object };
            }[];
          };
        }[];
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      };
      try {
        json = await res.json();
      } catch {
        throw new ProviderError(
          "bad_response",
          `${c.id} devolvió una respuesta ilegible`,
        );
      }
      const msg = json.choices?.[0]?.message;
      if (!msg)
        throw new ProviderError(
          "bad_response",
          `${c.id} devolvió una respuesta vacía`,
        );
      const toolCalls = (msg.tool_calls ?? []).map((t, i) => ({
        id: t.id ?? `call_${i}`,
        name: t.function.name,
        args:
          typeof t.function.arguments === "string"
            ? safeJson(t.function.arguments)
            : (t.function.arguments as Record<string, unknown>),
      }));
      return {
        content: stripThinking(msg.content ?? ""),
        toolCalls,
        usage: json.usage
          ? {
              promptTokens: json.usage.prompt_tokens ?? 0,
              completionTokens: json.usage.completion_tokens ?? 0,
            }
          : undefined,
      };
    },
  };
}

function safeJson(s: string): Record<string, unknown> {
  try {
    return JSON.parse(s || "{}");
  } catch {
    return {};
  }
}

export type ProviderId =
  | "auto"
  | "groq"
  | "cloudflare"
  | "gemini"
  | "ollama"
  | "mock";

/**
 * Elige el proveedor según el entorno (solo en el servidor). Arquitectura de producción: la IA es una API
 * externa llamada desde el backend; ningún modelo corre en el computador de Chelo ni en el servidor.
 * "auto" = Groq si hay clave; si no, Cloudflare si hay credenciales; si no, el respaldo del sistema (sin IA).
 */
export async function getProvider(
  env: Record<string, string | undefined> = process.env,
): Promise<ChatProvider> {
  const id = (env.AI_PROVIDER ?? "auto") as ProviderId;
  const timeoutMs = Number(env.AI_TIMEOUT_MS) || 25_000;
  const groq = () =>
    openAICompatible({
      id: "groq",
      baseUrl: "https://api.groq.com/openai/v1",
      model: env.GROQ_MODEL ?? "openai/gpt-oss-20b",
      apiKey: env.GROQ_API_KEY,
      external: true,
      timeoutMs,
      toolChoice: env.AI_TOOL_CHOICE === "auto" ? "auto" : "required",
      // Groq gratis, gpt-oss-20b: 8.000 tokens por minuto. Nos damos 6.500 para tener margen.
      tokensPerMinute: Number(env.AI_TOKENS_PER_MINUTE) || 6_500,
      maxWaitMs: Number(env.AI_MAX_WAIT_MS) || 10_000,
      // gpt-oss razona antes de responder; "low" gasta menos tokens del cupo gratis y responde más rápido.
      ...((env.GROQ_MODEL ?? "openai/gpt-oss").startsWith("openai/gpt-oss")
        ? {
            extraBody: { reasoning_effort: env.GROQ_REASONING_EFFORT ?? "low" },
          }
        : {}),
    });
  const cloudflare = () =>
    openAICompatible({
      id: "cloudflare",
      baseUrl: `https://api.cloudflare.com/client/v4/accounts/${env.CLOUDFLARE_ACCOUNT_ID}/ai/v1`,
      model: env.CLOUDFLARE_MODEL ?? "@cf/qwen/qwen3-30b-a3b-fp8",
      apiKey: env.CLOUDFLARE_API_TOKEN,
      external: true,
      timeoutMs,
    });
  switch (id) {
    case "mock":
      return mockProvider;
    case "groq":
      return groq();
    case "cloudflare":
      return cloudflare();
    case "gemini":
      // Disponible por compatibilidad, no recomendado: el plan gratis puede usar los datos para mejorar sus productos.
      return openAICompatible({
        id: "gemini",
        baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
        model: env.GEMINI_MODEL ?? "gemini-2.5-flash",
        apiKey: env.GEMINI_API_KEY,
        external: true,
        timeoutMs,
      });
    case "ollama":
      // Opcional y solo para quien quiera probar un modelo local. No es parte de la arquitectura.
      return openAICompatible({
        id: "ollama",
        baseUrl: `${env.OLLAMA_URL ?? "http://localhost:11434"}/v1`,
        model: env.OLLAMA_MODEL ?? "qwen3:8b",
        external: false,
        noThink: true,
        timeoutMs: 60_000,
      });
    default:
      if (env.GROQ_API_KEY) return groq();
      if (env.CLOUDFLARE_API_TOKEN && env.CLOUDFLARE_ACCOUNT_ID)
        return cloudflare();
      return mockProvider;
  }
}
