// /api/chat — asistente. Corre solo en el servidor: las claves de IA nunca llegan al teléfono.
// No se registra el contenido de la conversación en logs ni en métricas (datos de salud).
import { aiDataMode, respond } from "@/ai/orchestrator";
import { mockProvider } from "@/ai/mock-provider";
import { getProvider } from "@/ai/providers";
import type { AssistantReply, UserSnapshot } from "@/ai/types";
import type { CommunicationProfile } from "@/core/personality";
import { privateJson, unauthorized } from "@/server/session";
import { currentUser } from "@/server/auth";
import { accessDenied } from "@/server/access";
import { userStore, type StoredTurn } from "@/server/store";
import { budgetLeft, checkUser, spend } from "@/server/rate-limit";
import { recordMetric } from "@/server/metrics";
import { addSpend, checkBudget } from "@/server/budget";
import { once, requestKey } from "@/server/dedupe";
import { foreignOrigin } from "@/server/session";
import { hasDatabase } from "@/server/db";
import { getConsents } from "@/server/consent";
import { getState } from "@/server/user-state";
import { computeTargets, sanitizeBody } from "@/core/targets";
import { rulesFor } from "@/core/restrictions";
import { todayIso } from "@/mocks/plan";

type Body = {
  message: string;
  snapshot: Omit<UserSnapshot, "memory">;
  profile: CommunicationProfile;
  /** Foto de comida como data URL (el teléfono la achica antes). Se usa y se descarta: no se guarda. */
  image?: string;
};

/** Hasta ~1,5 MB en base64: el teléfono la reduce a 1024 px en JPEG, que pesa mucho menos. */
const MAX_IMAGE_CHARS = 1_500_000;
const IMAGE_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

const BUDGET_TEXT = {
  proyecto: "Se alcanzó el presupuesto de IA de este mes.",
  usuario: "Llegaste al tope de uso de IA de este mes.",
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
  if (!message || !body.snapshot || !body.profile)
    return privateJson({ error: "Faltan datos" }, { status: 400 });

  const limit = checkUser(userId);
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

  const key = requestKey(userId, [
    message,
    image ?? "",
    body.snapshot,
    body.profile,
  ]);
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
    fileStore.getConversation(userId),
  ]);
  // En el historial queda solo el texto; la foto nunca se guarda (D28).
  const stored = image ? `📷 ${message}` : message;
  const turns = [
    ...conversation.map(({ role, content }) => ({ role, content })),
    { role: "user" as const, content: stored },
  ];
  const server = await serverContext(userId);
  const budget = await checkBudget(userId);
  const inBudget = budgetLeft();
  const {
    reply,
    stats,
    memory: newMemory,
  } = await respond(
    {
      messages: turns,
      snapshot: { ...body.snapshot, memory, ...server.snapshot },
      profile: body.profile,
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
}

/**
 * Lo que el servidor sabe de la persona y no acepta del teléfono: permiso de IA en la nube, objetivos calculados
 * con el perfil guardado y reglas de alergias y restricciones. Sin base de datos (desarrollo con archivos), el
 * permiso queda apagado y se usan los objetivos que manda el teléfono.
 */
async function serverContext(userId: string) {
  if (!hasDatabase()) return { consentExternal: false, snapshot: {} };
  const today = todayIso();
  const [state, consents] = await Promise.all([getState(userId), getConsents(userId)]);
  const checked = state.body ? sanitizeBody(state.body, today) : null;
  const profile = checked && "body" in checked ? checked.body : null;
  return {
    consentExternal: consents.ia_nube.granted,
    snapshot: {
      targets: profile ? computeTargets(profile, today) : null,
      rules: rulesFor(profile),
      ...(profile ? { competition: profile.competition } : {}),
    },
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
  const turns = await fileStore.getConversation(userId);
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

/** Nueva conversación: borra el historial (la memoria se administra aparte). */
export async function DELETE(request: Request) {
  const bad = foreignOrigin(request);
  if (bad) return bad;
  const user = await currentUser(request.headers);
  if (!user) return unauthorized();
  const denied = await accessDenied(user);
  if (denied) return denied;
  const userId = user.id;
  const fileStore = await userStore();
  await fileStore.setConversation(userId, []);
  return privateJson({ ok: true });
}
