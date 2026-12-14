"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import { usePrototype } from "./prototype-provider";
import type { AssistantAction, AssistantReply } from "@/ai/types";

/** Propuesta de registro del asistente → pantalla de confirmación editable (nada se guarda sin confirmar). */
export function proposalHref(a: Extract<AssistantAction, { kind: "logMeal" }>): string {
  const json = JSON.stringify({ date: a.date, slot: a.slot, origin: a.origin, items: a.items });
  const b64 = btoa(unescape(encodeURIComponent(json))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return `/registro/resultado?propuesta=${b64}`;
}

/** `local` = no quedó guardado en el servidor (por ejemplo, un error de conexión). */
export type ChatMsg = {
  role: "user" | "assistant";
  text: string;
  reply?: AssistantReply;
  applied?: number[];
  local?: boolean;
  /** Miniatura de la foto enviada; solo en memoria, no se guarda. */
  photo?: string;
};
export type ProviderInfo = {
  provider: string;
  external: boolean;
  model?: string | null;
  dataMode?: string;
  /** El modelo configurado puede leer fotos. */
  vision?: boolean;
};

type Ctx = {
  msgs: ChatMsg[];
  busy: boolean;
  info: ProviderInfo | null;
  send: (text: string, image?: string) => Promise<void>;
  apply: (msgIndex: number, actionIndex: number) => void;
  clear: () => void;
  /**
   * Desde qué mensaje empieza «esta apertura» de la app. La tarjeta de Hoy muestra solo desde aquí (parte en blanco
   * cada vez que se abre o se vuelve a la app); la conversación completa queda en /asistente.
   */
  sessionStart: number;
};

const AssistantContext = createContext<Ctx | null>(null);

// Conversación compartida entre el dashboard y la pantalla del asistente. Vive en memoria: no se guarda en el teléfono.
export function AssistantProvider({ children }: { children: React.ReactNode }) {
  const { setMealOverride, addTraining } = usePrototype();
  const router = useRouter();
  const [msgs, setMsgs] = useState<ChatMsg[]>([]);
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState<ProviderInfo | null>(null);
  const [sessionStart, setSessionStart] = useState(0);
  const count = useRef(0);
  count.current = msgs.length;

  // Al volver a la app (después de al menos un minuto fuera), la tarjeta de Hoy vuelve a partir en blanco.
  useEffect(() => {
    let hiddenAt: number | null = null;
    const onVis = () => {
      if (document.visibilityState === "hidden") hiddenAt = Date.now();
      else if (hiddenAt != null && Date.now() - hiddenAt >= 60_000) setSessionStart(count.current);
    };
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) setSessionStart(count.current);
    };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pageshow", onShow);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pageshow", onShow);
    };
  }, []);

  // Estado del asistente y conversación guardada en el servidor para esta sesión.
  useEffect(() => {
    fetch("/api/chat", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!j) return;
        setInfo({
          provider: j.provider,
          external: j.external,
          model: j.model,
          dataMode: j.dataMode,
          vision: j.vision === true,
        });
        if (Array.isArray(j.history) && j.history.length)
        {
          // Lo guardado es de antes de abrir la app: va a la conversación completa, no a la tarjeta de Hoy.
          if (!count.current) setSessionStart(j.history.length);
          setMsgs((m) => (m.length ? m : j.history));
        }
      })
      .catch(() => {});
  }, []);

  const send = useCallback(
    async (text: string, image?: string) => {
      const q = text.trim();
      if ((!q && !image) || busy) return;
      setMsgs((m) => [
        ...m,
        {
          role: "user" as const,
          text: image ? `📷 ${q || "¿Cuánto tiene este plato?"}` : q,
          ...(image ? { photo: image } : {}),
        },
      ]);
      setBusy(true);
      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          cache: "no-store",
          body: JSON.stringify({
            message: q,
            // El contexto (perfil, objetivos, diario, agua) lo arma el servidor: el teléfono solo manda el mensaje.
            ...(image ? { image } : {}),
          }),
        });
        const json = (await res.json().catch(() => null)) as {
          reply?: AssistantReply;
        } | null;
        if (!json?.reply) throw new Error(String(res.status));
        const reply = json.reply;
        setMsgs((m) => [...m, { role: "assistant", text: reply.text, reply }]);
      } catch {
        setMsgs((m) => [
          ...m.map((x, i) => (i === m.length - 1 ? { ...x, local: true } : x)),
          {
            role: "assistant",
            text: "No pude responder ahora. Revisa tu conexión y vuelve a intentarlo.",
            local: true,
          },
        ]);
      } finally {
        setBusy(false);
      }
    },
    [busy],
  );

  const apply = (msgIndex: number, actionIndex: number) => {
    const a = msgs[msgIndex]?.reply?.actions[actionIndex];
    if (!a || msgs[msgIndex].applied?.includes(actionIndex)) return;
    // Registrar no se marca como aplicado aquí: se abre la confirmación y solo el servidor confirma el guardado.
    if (a.kind === "logMeal") return router.push(proposalHref(a));
    // Abrir una pantalla de la minuta: la confirmación y el guardado ocurren allí, nunca se marca «Listo» aquí.
    if (a.kind === "open") return router.push(a.href);
    if (a.kind === "swap") setMealOverride(a.mealId, a.meal);
    else addTraining(a.training);
    setMsgs((all) =>
      all.map((m, i) =>
        i === msgIndex
          ? { ...m, applied: [...(m.applied ?? []), actionIndex] }
          : m,
      ),
    );
    void fetch("/api/chat", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        index: msgs.slice(0, msgIndex).filter((m) => !m.local).length,
        action: actionIndex,
      }),
    }).catch(() => {});
  };
  const clear = () => {
    setMsgs([]);
    setSessionStart(0);
    void fetch("/api/chat", { method: "DELETE" }).catch(() => {});
  };

  return (
    <AssistantContext.Provider value={{ msgs, busy, info, send, apply, clear, sessionStart }}>
      {children}
    </AssistantContext.Provider>
  );
}

export function useAssistant(): Ctx {
  const ctx = useContext(AssistantContext);
  if (!ctx) throw new Error("useAssistant fuera de AssistantProvider");
  return ctx;
}

/** Etiqueta corta del modo de IA activo. */
export function providerLabel(p: string | undefined): string {
  switch (p) {
    case "ollama":
      return "IA local";
    case "groq":
      return "IA · Groq";
    case "gemini":
      return "IA · Gemini";
    case "openai":
      return "IA · OpenAI";
    case "cloudflare":
      return "IA · Cloudflare";
    case "sistema":
      return "Respuesta del sistema";
    default:
      return "Sin IA · respaldo";
  }
}
