// Proveedores de IA intercambiables (AI_PROVIDER en .env.local). Todos usan el formato compatible con OpenAI,
// así que basta con fetch: sin SDK ni dependencias. Las claves solo se leen en el servidor.
import type { ChatMessage, ChatProvider, ProviderReply, ToolSpec } from "./types";
import { mockProvider } from "./mock-provider";

type Config = { id: string; baseUrl: string; model: string; apiKey?: string; external: boolean; noThink?: boolean };

function toOpenAI(messages: ChatMessage[]) {
  return messages.map((m) => {
    if (m.role === "tool") return { role: "tool", tool_call_id: m.toolCallId, content: m.content };
    if (m.role === "assistant")
      return {
        role: "assistant",
        content: m.content || null,
        ...(m.toolCalls?.length
          ? { tool_calls: m.toolCalls.map((t) => ({ id: t.id, type: "function", function: { name: t.name, arguments: JSON.stringify(t.args) } })) }
          : {}),
      };
    return { role: m.role, content: m.content };
  });
}

/** Quita el razonamiento interno que algunos modelos locales devuelven (<think>…</think>). */
export function stripThinking(s: string) {
  return s.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
}

export function openAICompatible(c: Config): ChatProvider {
  return {
    id: c.id,
    external: c.external,
    async chat(messages: ChatMessage[], tools: ToolSpec[]): Promise<ProviderReply> {
      const res = await fetch(`${c.baseUrl.replace(/\/$/, "")}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(c.apiKey ? { Authorization: `Bearer ${c.apiKey}` } : {}) },
        body: JSON.stringify({
          model: c.model,
          temperature: 0.5,
          // Qwen3 razona en voz alta por defecto; "/no_think" lo apaga y responde mucho más rápido en local.
          messages: toOpenAI(c.noThink ? messages.map((m) => (m.role === "system" ? { ...m, content: `${m.content}\n/no_think` } : m)) : messages),
          ...(tools.length ? { tools: tools.map((t) => ({ type: "function", function: t })), tool_choice: "auto" } : {}),
        }),
        signal: AbortSignal.timeout(60_000),
      });
      if (!res.ok) throw new Error(`${c.id} respondió ${res.status}`);
      const json = await res.json();
      const msg = json.choices?.[0]?.message ?? {};
      const toolCalls = (msg.tool_calls ?? []).map((t: { id?: string; function: { name: string; arguments: string | object } }, i: number) => ({
        id: t.id ?? `call_${i}`,
        name: t.function.name,
        args: typeof t.function.arguments === "string" ? safeJson(t.function.arguments) : (t.function.arguments as Record<string, unknown>),
      }));
      return { content: stripThinking(msg.content ?? ""), toolCalls };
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

export type ProviderId = "auto" | "ollama" | "groq" | "gemini" | "cloudflare" | "mock";

/** Elige el proveedor según el entorno. "auto" usa Ollama si está corriendo; si no, el simulado. */
export async function getProvider(env: Record<string, string | undefined> = process.env): Promise<ChatProvider> {
  const id = (env.AI_PROVIDER ?? "auto") as ProviderId;
  const ollama = () =>
    openAICompatible({ id: "ollama", baseUrl: `${env.OLLAMA_URL ?? "http://localhost:11434"}/v1`, model: env.OLLAMA_MODEL ?? "qwen3:8b", external: false, noThink: (env.OLLAMA_MODEL ?? "qwen3").startsWith("qwen3") });
  switch (id) {
    case "mock":
      return mockProvider;
    case "ollama":
      return ollama();
    case "groq":
      return openAICompatible({ id: "groq", baseUrl: "https://api.groq.com/openai/v1", model: env.GROQ_MODEL ?? "openai/gpt-oss-20b", apiKey: env.GROQ_API_KEY, external: true });
    case "gemini":
      return openAICompatible({
        id: "gemini",
        baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
        model: env.GEMINI_MODEL ?? "gemini-2.5-flash",
        apiKey: env.GEMINI_API_KEY,
        external: true,
      });
    case "cloudflare":
      return openAICompatible({
        id: "cloudflare",
        baseUrl: `https://api.cloudflare.com/client/v4/accounts/${env.CLOUDFLARE_ACCOUNT_ID}/ai/v1`,
        model: env.CLOUDFLARE_MODEL ?? "@cf/qwen/qwen3-30b-a3b-fp8",
        apiKey: env.CLOUDFLARE_API_TOKEN,
        external: true,
      });
    default: {
      try {
        const r = await fetch(`${env.OLLAMA_URL ?? "http://localhost:11434"}/api/tags`, { signal: AbortSignal.timeout(800) });
        if (r.ok) return ollama();
      } catch {
        /* Ollama no está corriendo */
      }
      return mockProvider;
    }
  }
}
