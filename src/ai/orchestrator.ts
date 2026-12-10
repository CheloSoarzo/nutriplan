// Orquestador del asistente: la IA conversa y pide herramientas; el sistema calcula y verifica.
// Flujo: riesgo → respuesta fija | prompt con contexto mínimo → herramientas (máx. 4 rondas) →
// verificador de números (1 reintento; si no, resúmenes del sistema) → vocabulario autorizado → acciones.
import type { CommunicationProfile } from "@/core/personality";
import { RISK_REPLY, allowedNumbers, enforceVocabulary, isRisk, unverifiedNumbers } from "./guard";
import { mockProvider } from "./mock-provider";
import { getProvider } from "./providers";
import { systemPrompt } from "./prompt";
import { TOOL_SPECS, dayContext, runTool } from "./tools";
import type { AssistantAction, AssistantReply, ChatMessage, ChatProvider, UserSnapshot } from "./types";

export type Turn = { role: "user" | "assistant"; content: string };

export type ChatInput = {
  messages: Turn[];
  snapshot: UserSnapshot;
  profile: CommunicationProfile;
  /** La persona autorizó enviar su conversación a un proveedor en la nube (Ajustes). */
  consentExternal: boolean;
};

const MAX_ROUNDS = 4;
const HISTORY = 8;

export async function respond(input: ChatInput, opts: { provider?: ChatProvider; env?: Record<string, string | undefined> } = {}): Promise<AssistantReply> {
  const userText = [...input.messages].reverse().find((m) => m.role === "user")?.content.trim() ?? "";
  if (!userText) return { text: "¿En qué te ayudo?", actions: [], suggestions: [], provider: "sistema", verified: true, tools: [] };

  // Riesgo: no pasa por la IA ni lleva humor.
  if (isRisk(userText)) return { text: RISK_REPLY, actions: [], suggestions: [], provider: "sistema", verified: true, tools: [] };

  let provider = opts.provider ?? (await getProvider(opts.env));
  let notice: string | undefined;
  if (provider.external && !input.consentExternal) {
    provider = mockProvider;
    notice = "La IA en la nube está desactivada en Ajustes, así que respondí en modo simulado.";
  }

  try {
    return { ...(await run(provider, input)), ...(notice ? { notice } : {}) };
  } catch {
    // El modelo no respondió (apagado, sin clave, límite gratis agotado): el sistema responde igual.
    const r = await run(mockProvider, input);
    return { ...r, notice: `No pude conectar con ${provider.id}; respondí en modo simulado.` };
  }
}

async function run(provider: ChatProvider, input: ChatInput): Promise<AssistantReply> {
  const context = dayContext(input.snapshot);
  const history = input.messages.slice(-HISTORY).map<ChatMessage>((m) => ({ role: m.role, content: m.content }));
  const msgs: ChatMessage[] = [{ role: "system", content: systemPrompt(input.profile, context) }, ...history];

  const sources = [JSON.stringify(context), ...input.messages.filter((m) => m.role === "user").map((m) => m.content)];
  const summaries: string[] = [];
  const actions: AssistantAction[] = [];
  const used: string[] = [];

  let text = "";
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const reply = await provider.chat(msgs, TOOL_SPECS);
    if (!reply.toolCalls.length) {
      text = reply.content.trim();
      break;
    }
    msgs.push({ role: "assistant", content: reply.content, toolCalls: reply.toolCalls });
    for (const tc of reply.toolCalls) {
      const r = runTool(tc.name, tc.args ?? {}, input.snapshot);
      used.push(tc.name);
      if (r.summary) summaries.push(r.summary);
      if (r.actions) actions.push(...r.actions);
      const content = JSON.stringify({ resumen: r.summary, datos: r.data });
      sources.push(content);
      msgs.push({ role: "tool", toolCallId: tc.id, name: tc.name, content });
    }
  }

  const fallback = () => summaries.join(" ") || "No tengo ese dato calculado todavía. Pregúntame por tu día, tu entrenamiento, tu progreso o pídeme cambiar una comida.";
  let verified = true;
  if (!text) {
    text = fallback();
    verified = false;
  }

  // Verificador de números: todo número debe venir del sistema.
  const allowed = allowedNumbers(sources);
  let bad = unverifiedNumbers(text, allowed);
  if (bad.length && provider !== mockProvider) {
    msgs.push({ role: "assistant", content: text });
    msgs.push({
      role: "system",
      content: `Estos números no vienen del sistema: ${bad.join(", ")}. Reescribe la respuesta usando solo números de las herramientas o del contexto, sin calcular. No llames herramientas.`,
    });
    try {
      const retry = await provider.chat(msgs, []);
      if (retry.content.trim()) text = retry.content.trim();
    } catch {
      /* se usa el respaldo */
    }
    bad = unverifiedNumbers(text, allowed);
    verified = false;
  }
  if (bad.length) {
    text = fallback();
    verified = false;
  }

  const vocab = enforceVocabulary(text, input.profile);
  if (vocab.changed) verified = false;

  return {
    text: vocab.text,
    actions: dedupe(actions),
    suggestions: suggestionsFor(used, input.snapshot),
    provider: provider.id,
    verified,
    tools: used,
  };
}

function dedupe(list: AssistantAction[]) {
  const seen = new Set<string>();
  return list.filter((a) => (seen.has(a.label) ? false : (seen.add(a.label), true)));
}

function suggestionsFor(tools: string[], s: UserSnapshot): string[] {
  const trains = s.trainings.some((t) => t.date === s.today);
  if (tools.includes("proponer_cambio_comida")) return ["Otra opción", "¿Cómo va mi día?"];
  if (tools.includes("estrategia_entrenamiento")) return ["¿Y después de entrenar?", "Cámbiame la cena"];
  if (tools.includes("progreso_corporal")) return ["¿Cómo va mi día?", "¿Qué como antes de entrenar?"];
  if (tools.includes("proponer_entrenamiento")) return ["¿Qué como antes?", "¿Cómo queda mi día?"];
  return [trains ? "¿Qué como antes de entrenar?" : "¿Por qué menos carbohidratos hoy?", "Cámbiame la cena", "¿Cómo va mi progreso?"];
}
