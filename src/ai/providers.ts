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

/** Proveedor con un reintento si el modelo arma mal una llamada a herramienta (Groq: 400 "tool_use_failed"). */
export function openAICompatible(c: Config): ChatProvider {
  const p = rawProvider(c);
  return {
    ...p,
    async chat(messages, tools) {
      try {
        return await p.chat(messages, tools);
      } catch (e) {
        if (e instanceof ProviderError && e.retryable)
          return p.chat(messages, tools);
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
      if (res.status === 429)
        throw new ProviderError(
          "rate_limited",
          `${c.id}: límite de uso alcanzado`,
        );
      if (res.status === 401 || res.status === 403)
        throw new ProviderError("auth", `${c.id}: clave inválida`);
      if (res.status === 400) {
        const detail = await res.text().catch(() => "");
        if (
          /tool_use_failed|failed_generation|tool call validation/i.test(detail)
        )
          throw new ProviderError(
            "bad_response",
            `${c.id}: llamada a herramienta mal formada`,
            true,
          );
      }
      if (!res.ok)
        throw new ProviderError(
          res.status === 404 ? "unavailable" : "bad_response",
          `${c.id} respondió ${res.status}`,
        );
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
