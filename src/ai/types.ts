// Tipos del asistente. Formato de mensajes y herramientas compatible con OpenAI (Ollama, Groq, Gemini, Cloudflare lo hablan).
import type { BodyEval, Measurement } from "@/core/body";
import type { Training } from "@/core/day-type";
import type { CommunicationProfile } from "@/core/personality";
import type { PlannedMeal } from "@/mocks/plan";

export type ToolCall = { id: string; name: string; args: Record<string, unknown> };

export type ChatMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string; toolCalls?: ToolCall[] }
  | { role: "tool"; toolCallId: string; name: string; content: string };

export type ToolSpec = { name: string; description: string; parameters: Record<string, unknown> };

export type ProviderReply = { content: string; toolCalls: ToolCall[] };

export interface ChatProvider {
  readonly id: string;
  /** true = los mensajes salen del equipo hacia un servicio externo (requiere consentimiento). */
  readonly external: boolean;
  chat(messages: ChatMessage[], tools: ToolSpec[]): Promise<ProviderReply>;
}

/** Datos del usuario que el sistema usa para calcular. En la Etapa B vienen de la base de datos. */
export type UserSnapshot = {
  today: string;
  trainings: Training[];
  bodyEvals: BodyEval[];
  measurements: Measurement[];
  overrides: Record<string, PlannedMeal>;
};

/** Acción que propone el asistente; la persona la confirma con un toque. */
export type AssistantAction =
  | { kind: "swap"; label: string; mealId: string; meal: PlannedMeal }
  | { kind: "addTraining"; label: string; training: Omit<Training, "id"> };

export type AssistantReply = {
  text: string;
  actions: AssistantAction[];
  suggestions: string[];
  provider: string;
  /** true si la respuesta pasó el verificador de números y vocabulario sin cambios. */
  verified: boolean;
  /** Herramientas que se usaron (para depurar y para las pruebas). */
  tools: string[];
  /** Aviso para la persona, por ejemplo si se usó el modo simulado porque el modelo no respondió. */
  notice?: string;
};
