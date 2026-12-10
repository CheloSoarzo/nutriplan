"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { usePrototype } from "./prototype-provider";
import { TODAY } from "@/mocks/plan";
import type { AssistantReply } from "@/ai/types";

export type ChatMsg = { role: "user" | "assistant"; text: string; reply?: AssistantReply; applied?: number[] };
export type ProviderInfo = { provider: string; external: boolean };

type Ctx = {
  msgs: ChatMsg[];
  busy: boolean;
  info: ProviderInfo | null;
  send: (text: string) => Promise<void>;
  apply: (msgIndex: number, actionIndex: number) => void;
  clear: () => void;
};

const AssistantContext = createContext<Ctx | null>(null);

// Conversación compartida entre el dashboard y la pantalla del asistente. Vive en memoria: no se guarda en el teléfono.
export function AssistantProvider({ children }: { children: React.ReactNode }) {
  const { profile, trainings, bodyEvals, measurements, mealOverrides, setMealOverride, addTraining, aiCloudConsent } = usePrototype();
  const [msgs, setMsgs] = useState<ChatMsg[]>([]);
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState<ProviderInfo | null>(null);

  useEffect(() => {
    fetch("/api/chat")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => j && setInfo(j))
      .catch(() => {});
  }, []);

  const send = useCallback(
    async (text: string) => {
      const q = text.trim();
      if (!q || busy) return;
      const history = [...msgs, { role: "user" as const, text: q }];
      setMsgs(history);
      setBusy(true);
      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            messages: history.map((m) => ({ role: m.role, content: m.text })),
            snapshot: { today: TODAY, trainings, bodyEvals, measurements, overrides: mealOverrides },
            profile,
            consentExternal: aiCloudConsent,
          }),
        });
        if (!res.ok) throw new Error(String(res.status));
        const reply = (await res.json()) as AssistantReply;
        setMsgs((m) => [...m, { role: "assistant", text: reply.text, reply }]);
        setInfo((i) => (i && i.provider === reply.provider ? i : { provider: reply.provider, external: i?.external ?? false }));
      } catch {
        setMsgs((m) => [...m, { role: "assistant", text: "No pude responder ahora. Revisa que la app siga corriendo y vuelve a intentarlo." }]);
      } finally {
        setBusy(false);
      }
    },
    [busy, msgs, trainings, bodyEvals, measurements, mealOverrides, profile, aiCloudConsent],
  );

  const apply = (msgIndex: number, actionIndex: number) => {
    const a = msgs[msgIndex]?.reply?.actions[actionIndex];
    if (!a || msgs[msgIndex].applied?.includes(actionIndex)) return;
    if (a.kind === "swap") setMealOverride(a.mealId, a.meal);
    else addTraining(a.training);
    setMsgs((all) => all.map((m, i) => (i === msgIndex ? { ...m, applied: [...(m.applied ?? []), actionIndex] } : m)));
  };

  return <AssistantContext.Provider value={{ msgs, busy, info, send, apply, clear: () => setMsgs([]) }}>{children}</AssistantContext.Provider>;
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
      return "IA en la nube · Groq";
    case "gemini":
      return "IA en la nube · Gemini";
    case "cloudflare":
      return "IA en la nube · Cloudflare";
    case "sistema":
      return "Respuesta del sistema";
    default:
      return "IA simulada";
  }
}
