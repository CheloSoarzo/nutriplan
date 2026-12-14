import type { FoodRules } from "@/core/restrictions";
// Tipos del asistente. Formato de mensajes y herramientas compatible con OpenAI (Ollama, Groq, Gemini, Cloudflare lo hablan).
import type { BodyEval, Measurement } from "@/core/body";
import type { Training } from "@/core/day-type";
import type { CommunicationProfile } from "@/core/personality";
import type { DayType, Macros } from "@/core/nutrition";
import type { PlannedMeal } from "@/mocks/plan";

export type ToolCall = {
  id: string;
  name: string;
  args: Record<string, unknown>;
  /** Datos propios del proveedor que hay que devolver tal cual (Gemini 3: extra_content.google.thought_signature). */
  extra?: Record<string, unknown>;
};

export type ChatMessage =
  | { role: "system"; content: string }
  /** images: fotos como data URL (solo en el mensaje actual; nunca se guardan). */
  | { role: "user"; content: string; images?: string[] }
  | { role: "assistant"; content: string; toolCalls?: ToolCall[] }
  | { role: "tool"; toolCallId: string; name: string; content: string };

export type ToolSpec = {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
};

export type Usage = { promptTokens: number; completionTokens: number };
export type ProviderReply = {
  content: string;
  toolCalls: ToolCall[];
  usage?: Usage;
};

/** Error de proveedor clasificado, para métricas y para decidir el respaldo. */
export type ProviderErrorKind =
  | "timeout"
  | "rate_limited"
  | "auth"
  | "unavailable"
  | "bad_response";
export class ProviderError extends Error {
  constructor(
    public kind: ProviderErrorKind,
    message: string,
    /** Vale la pena reintentar una vez (respuesta del modelo mal formada). */
    public retryable = false,
    /** Cuánto pide esperar el proveedor antes de reintentar (cabecera retry-after). */
    public retryAfterMs?: number,
    /** Código corto para métricas (sin contenido), p. ej. "tool_not_offered". */
    public code?: string,
    /** Tokens de entrada estimados de los intentos fallidos (para contarlos en el costo). */
    public estimatedPromptTokens?: number,
  ) {
    super(message);
  }
}

export interface ChatProvider {
  readonly id: string;
  /** true = los mensajes salen del equipo hacia un servicio externo (requiere consentimiento). */
  readonly external: boolean;
  /** Modelo usado (para métricas). */
  readonly model?: string;
  /** El modelo puede ver fotos. */
  readonly vision?: boolean;
  chat(messages: ChatMessage[], tools: ToolSpec[]): Promise<ProviderReply>;
}

/** Datos del usuario que el sistema usa para calcular. En la Etapa B vienen de la base de datos. */
export type UserSnapshot = {
  today: string;
  trainings: Training[];
  bodyEvals: BodyEval[];
  measurements: Measurement[];
  overrides: Record<string, PlannedMeal>;
  /** Objetivos calculados con el perfil de la persona (sin el perfil: solo números). */
  targets?: Record<DayType, Macros> | null;
  /** Peso más reciente (evaluación, medida o perfil). */
  weightKg?: number | null;
  /** Próxima competencia que la persona agregó en su perfil. */
  competition?: { name: string; date: string; expectedMin: number } | null;
  /** Memoria del asistente para esta persona (la pone el servidor, no el teléfono). */
  memory?: MemoryItem[];
  /** Alergias, restricciones y gustos (los pone el servidor desde el perfil guardado, no el teléfono). */
  rules?: FoodRules;
  /** Sin plan calórico automático (situación de salud que requiere un profesional, o perfil incompleto). */
  planBlocked?: boolean;
  /** Diario real por fecha (hoy y ayer), armado por el servidor desde PostgreSQL. El teléfono no lo puede cambiar. */
  diary?: Record<string, DiaryDay>;
  /** Minuta guardada vigente (fase C2), armada por el servidor: solo fechas, momentos, títulos y referencias. */
  plan?: PlanContext | null;
  /**
   * Porción estándar y valores por 100 g del catálogo completo (cierre A5: sopaipillas, charquicán y otras
   * preparaciones chilenas). La pone el servidor; null si el alimento no tiene macros completos (no se inventan).
   */
  catalogPortion?: (id: string) => CatalogPortion | null;
};

export type CatalogPortion = {
  name: string;
  per100: { kcal: number; protein: number; carbs: number; fat: number };
  portion: { name: string; g: number };
};

export type PlanContext = {
  id: string;
  start: string;
  end: string;
  days: { date: string; meals: { ref: string; slot: string; label: string; title: string; locked: boolean; kcal?: number }[] }[];
};

/** Lo registrado en un día, tal como lo calculó el servidor. */
export type DiaryDay = {
  consumed: Macros;
  target: Macros | null;
  /** Calorías que quedan según el servidor (la misma cifra que Hoy y el diario). */
  remainingKcal?: number | null;
  meals: { slot: string; title: string | null; kcal: number; foods: string[] }[];
  waterMl: number;
};

/** Ítem propuesto para registrar: referencia del catálogo y gramos (o un alimento sin datos que hay que resolver). */
export type LogItemProposal = { ref?: string; label: string; grams?: number; count?: number };

/** Algo que el asistente recuerda de la persona. Nunca datos clínicos: esos van en la anamnesis. */
export type MemoryKind = "preferencia" | "evita" | "objetivo" | "contexto";
export type MemoryItem = {
  id: string;
  kind: MemoryKind;
  text: string;
  createdAt: string;
};

/** De dónde salió la respuesta: IA real, respaldo del sistema (sin IA) o regla del sistema (riesgo, límites). */
export type ReplyMode = "ia" | "respaldo" | "sistema";

/** Acción que propone el asistente; la persona la confirma con un toque. */
export type AssistantAction =
  | { kind: "swap"; label: string; mealId: string; meal: PlannedMeal }
  | { kind: "addTraining"; label: string; training: Omit<Training, "id"> }
  /** Registrar en el diario: abre la confirmación editable; solo se guarda cuando la persona confirma. */
  | { kind: "logMeal"; label: string; date: string; slot: string; origin: "asistente" | "foto"; items: LogItemProposal[] }
  /** Abrir una pantalla de la app (generador, cambio de comida, descarga, compras). La pantalla pide la confirmación y
   *  solo el servidor guarda: el asistente nunca escribe en la base de datos ni dice que algo quedó guardado. */
  | { kind: "open"; label: string; href: string };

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
  mode: ReplyMode;
  /** true si la IA respondió con la herramienta `responder` (respuesta estructurada y validada). */
  structured: boolean;
  /** Lo que se guardó en la memoria en esta respuesta. */
  remembered: MemoryItem[];
};
