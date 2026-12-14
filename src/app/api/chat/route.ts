// /api/chat — asistente. Corre solo en el servidor: las claves de IA nunca llegan al teléfono.
// No se registra el contenido de la conversación en logs ni en métricas (datos de salud).
import { aiDataMode, respond } from "@/ai/orchestrator";
import { mockProvider } from "@/ai/mock-provider";
import { getProvider } from "@/ai/providers";
import type { AssistantReply } from "@/ai/types";
import { DEFAULT_PROFILE, type CommunicationProfile } from "@/core/personality";
import { privateJson, unauthorized } from "@/server/session";
import { currentUser } from "@/server/auth";
import { accessDenied } from "@/server/access";
import { userStore, type StoredTurn } from "@/server/store";
import { budgetLeft, checkUser, checkUserPersistent, hydrateGlobal, spend } from "@/server/rate-limit";
import { recordMetric } from "@/server/metrics";
import { addSpend, releaseBudget, reserveBudget } from "@/server/budget";
import { once, requestKey } from "@/server/dedupe";
import { foreignOrigin } from "@/server/session";
import { hasDatabase } from "@/server/db";
import { buildSnapshot } from "@/server/snapshot";
import { consentDenied } from "@/server/api-guard";
import { localDate } from "@/core/dates";
import { todaysConversation } from "@/server/conversation-day";

type Body = {
  message: string;
  /** Solo se usa sin base de datos (desarrollo): con base, el trato sale de la cuenta. */
  profile?: Partial<CommunicationProfile>;
  /** Foto de comida como data URL (el teléfono la achica antes). Se usa y se descarta: no se guarda. */
  image?: string;
};

/** Hasta ~1,5 MB en base64: el teléfono la reduce a 1024 px en JPEG, que pesa mucho menos. */
const MAX_IMAGE_CHARS = 1_500_000;
const IMAGE_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

const BUDGET_TEXT = {
  proyecto: "Se alcanzó el presupuesto de IA de este mes.",
  usuario: "Llegaste al tope de uso de IA de este mes.",
  grupo: "Tu grupo llegó al tope de uso de IA de este mes.",
};

const LIMIT_TEXT = {
  minuto: "Vas muy rápido: espera un minuto y seguimos.",
  dia: "Llegaste al máximo de mensajes de hoy con el asistente. Mañana seguimos; mientras, todo el plan sigue disponible.",
  presupuesto:
    "Se alcanzó el presupuesto de IA. Mientras, todo el plan sigue disponible.",
};

export async function POST(request: Request) {
  const bad = foreignOrigin(request);
  if (bad) return bad;
  const user = await currentUser(request.headers);
  if (!user) return unauthorized();
  const denied = await accessDenied(user);
  if (denied) return denied;
  const userId = user.id;
  void import("@/server/events").then((m) => m.recordEvent("asistente_usado", userId));
  const fileStore = await userStore();
  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return privateJson(
      { error: "Solicitud inválida" },
      { status: 400 },
    );
  }
  const image =
    typeof body?.image === "string" && body.image ? body.image : undefined;
  if (image && (image.length > MAX_IMAGE_CHARS || !IMAGE_RE.test(image)))
    return privateJson(
      { error: "La foto no es válida o es muy grande" },
      { status: 413 },
    );
  const typed =
    typeof body?.message === "string" ? body.message.trim().slice(0, 1000) : "";
  const message = typed || (image ? "¿Cuánto tiene este plato?" : "");
  if (!message) return privateJson({ error: "Faltan datos" }, { status: 400 });
  // Sin consentimiento vigente para datos de salud, el asistente no procesa nada nuevo (fase B).
  const noConsent = await consentDenied(userId);
  if (noConsent) return noConsent;

  const mem = checkUser(userId);
  const limit = mem.ok ? await checkUserPersistent(userId) : mem;
  if (!limit.ok) {
    const reply: AssistantReply = {
      text: LIMIT_TEXT[limit.reason],
      actions: [],
      suggestions: [],
      provider: "sistema",
      verified: true,
      tools: [],
      mode: "sistema",
      structured: false,
      remembered: [],
    };
    await recordMetric(
      userId,
      {
        provider: "sistema",
        mode: "sistema",
        calls: 0,
        promptTokens: 0,
        completionTokens: 0,
        latencyMs: 0,
        tools: [],
        structured: false,
      },
      { limited: true },
    );
    return privateJson(
      { reply },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
    );
  }

  const key = requestKey(userId, [message, image ?? "", localDate()]);
  try {
    const { value: reply, duplicate } = await once(key, () =>
      answer(userId, message, image, body),
    );
    if (duplicate)
      await recordMetric(
        userId,
        {
          provider: reply.provider,
          mode: reply.mode,
          calls: 0,
          promptTokens: 0,
          completionTokens: 0,
          latencyMs: 0,
          tools: [],
          structured: reply.structured,
        },
        { duplicate: true },
      );
    return privateJson({ reply });
  } catch {
    return privateJson(
      { error: "El asistente no pudo responder" },
      { status: 500 },
    );
  }
}

async function answer(
  userId: string,
  message: string,
  image: string | undefined,
  body: Body,
): Promise<AssistantReply> {
  const fileStore = await userStore();
  const [memory, conversation] = await Promise.all([
    fileStore.getMemory(userId),
    todaysConversation(fileStore, userId),
  ]);
  // En el historial queda solo el texto; la foto nunca se guarda (D28).
  const stored = image ? `📷 ${message}` : message;
  const turns = [
    ...conversation.map(({ role, content }) => ({ role, content })),
    { role: "user" as const, content: stored },
  ];
  const server = (await serverContext(userId)) ?? devContext(body);
  // Reserva el costo máximo antes de llamar al modelo (candado en PostgreSQL contra solicitudes simultáneas).
  const budget = await reserveBudget(userId);
  await hydrateGlobal();
  const inBudget = budgetLeft();
  try {
  const {
    reply,
    stats,
    memory: newMemory,
  } = await respond(
    {
      messages: turns,
      // Todo el contexto sale del servidor (SEG-14): el teléfono no puede cambiar el balance ni los objetivos.
      snapshot: { ...server.snapshot, memory },
      profile: server.profile,
      // El permiso sale de la base (app.consent), nunca de lo que diga el teléfono (P0-5).
      consentExternal: server.consentExternal,
      image,
    },
    !budget.ok
      ? { provider: mockProvider, fallbackReason: BUDGET_TEXT[budget.scope] }
      : inBudget
        ? {}
        : {
            provider: mockProvider,
            fallbackReason: "Se acabó el cupo de IA del día.",
          },
  );
  spend(stats.calls, stats.promptTokens + stats.completionTokens);
  // Lo que se estimó desde una foto se marca como tal al registrarlo.
  if (image) reply.actions = reply.actions.map((a) => (a.kind === "logMeal" ? { ...a, origin: "foto" as const } : a));
  const at = new Date().toISOString();
  const saved: StoredTurn[] = [
    ...conversation,
    { role: "user", content: stored, at },
    { role: "assistant", content: reply.text, at, meta: { reply } },
  ];
  const [, , line] = await Promise.all([
    fileStore.setConversation(userId, saved),
    newMemory !== memory ? fileStore.setMemory(userId, newMemory) : null,
    recordMetric(userId, stats, {
      ...(image ? { image: true } : {}),
      ...(budget.ok ? {} : { overBudget: budget.scope }),
    }),
  ]);
  if (line.costUsd) await addSpend(userId, line.costUsd);
  return reply;
  } finally {
    if (budget.ok) await releaseBudget(budget.id);
  }
}

/** Contexto completo armado en el servidor (producción siempre tiene base de datos). */
async function serverContext(userId: string) {
  if (!hasDatabase()) return null;
  return buildSnapshot(userId);
}

/**
 * Solo desarrollo sin base de datos (archivos en .data): sin datos de la persona, sin IA en la nube y con el trato
 * que mande el teléfono. Nunca se usa en producción.
 */
function devContext(body: Body) {
  return {
    snapshot: { today: localDate(), trainings: [], bodyEvals: [], measurements: [], overrides: {}, targets: null },
    profile: { ...DEFAULT_PROFILE, name: "", nickname: "", ...(body.profile && typeof body.profile === "object" ? body.profile : {}) },
    consentExternal: false,
  };
}

/** Estado del asistente y conversación guardada de esta persona. */
export async function GET(request: Request) {
  const user = await currentUser(request.headers);
  if (!user) return unauthorized();
  const denied = await accessDenied(user);
  if (denied) return denied;
  const userId = user.id;
  const fileStore = await userStore();
  const p = await getProvider();
  const turns = await todaysConversation(fileStore, userId);
  const env = process.env;
  return privateJson(
    {
      provider: p.id,
      model: p.model ?? null,
      external: p.external,
      vision: !!p.vision,
      dataMode: aiDataMode(env),
      history: turns.map((t) => ({
        role: t.role,
        text: t.content,
        reply: (t.meta?.reply as AssistantReply | undefined) ?? undefined,
        applied: (t.meta?.applied as number[] | undefined) ?? undefined,
      })),
    },
  );
}

/** Marca una acción como aplicada (para que el botón siga en "Listo" al volver). */
export async function PATCH(request: Request) {
  const bad = foreignOrigin(request);
  if (bad) return bad;
  const user = await currentUser(request.headers);
  if (!user) return unauthorized();
  const denied = await accessDenied(user);
  if (denied) return denied;
  const userId = user.id;
  const fileStore = await userStore();
  const { index, action } = (await request.json().catch(() => ({}))) as {
    index?: number;
    action?: number;
  };
  const turns = await fileStore.getConversation(userId);
  const t = typeof index === "number" ? turns[index] : undefined;
  if (!t || t.role !== "assistant" || typeof action !== "number")
    return privateJson({ error: "No encontrado" }, { status: 404 });
  const applied = new Set((t.meta?.applied as number[] | undefined) ?? []);
  applied.add(action);
  t.meta = { ...t.meta, applied: [...applied] };
  await fileStore.setConversation(userId, turns);
  return privateJson({ ok: true });
}

/** Nueva conversación: borra el historial (la memoria se administra aparte). Borrar lo propio no exige cuenta habilitada. */
export async function DELETE(request: Request) {
  const bad = foreignOrigin(request);
  if (bad) return bad;
  const user = await currentUser(request.headers);
  if (!user) return unauthorized();
  const userId = user.id;
  const fileStore = await userStore();
  await fileStore.setConversation(userId, []);
  return privateJson({ ok: true });
}
