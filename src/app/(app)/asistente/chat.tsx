"use client";

import { useToday } from "@/components/use-today";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowUp, RotateCcw, Sparkles } from "lucide-react";
import { usePrototype, useDay } from "@/components/prototype-provider";
import { providerLabel, useAssistant } from "@/components/assistant-provider";
import { AssistantActions, AssistantNotice, ComposerExtras, TypingDots } from "@/components/assistant-bits";
import { Chip, PageHeader, cx } from "@/components/ui";
import { render } from "@/core/personality";
import { DAY_TYPE_LABEL, formatNumber } from "@/core/nutrition";

function Avatar() {
  return (
    <span className="mt-1 grid size-7 shrink-0 place-items-center rounded-full bg-accent text-accent-ink">
      <Sparkles className="size-3.5" />
    </span>
  );
}

/** `panel`: dentro del panel lateral de escritorio (sin encabezado propio y con el campo al pie del panel). */
export function AssistantChat({ panel = false }: { panel?: boolean }) {
  const TODAY = useToday();
  const { profile, planBlocked } = usePrototype();
  const { msgs, busy, info, send, clear } = useAssistant();
  const params = useSearchParams();
  const day = useDay(TODAY);
  const [input, setInput] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const prefilled = useRef(false);

  const intro = planBlocked
    ? "Puedo ayudarte a registrar lo que comes y responder dudas generales. Tus objetivos los define tu profesional de salud."
    : render("intro_asistente", profile, { tipo: DAY_TYPE_LABEL[day.type].toLowerCase(), kcal: formatNumber(day.target.kcal) }, { variant: Number(TODAY.slice(8)) });
  const lastReply = [...msgs].reverse().find((m) => m.role === "assistant");
  const suggestions = lastReply?.reply?.suggestions?.length
    ? lastReply.reply.suggestions
    : [day.trainings[0] ? `¿Qué como antes de ${day.trainings[0].sport.toLowerCase()}?` : "¿Por qué menos carbohidratos hoy?", "Cámbiame la cena", "¿Cómo va mi progreso?"];

  // Un enlace con ?q= solo deja el texto escrito: la persona decide si lo envía (no se envía solo, corrección fase A).
  useEffect(() => {
    const q = params.get("q");
    if (q && !prefilled.current) {
      prefilled.current = true;
      setInput(q.slice(0, 500));
    }
  }, [params]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [msgs, busy]);

  return (
    <div className={cx("flex flex-col", panel ? "min-h-full pt-4" : "min-h-[calc(100dvh-140px)] lg:min-h-[calc(100dvh-var(--topbar-h)-80px)]")}>
      {panel ? (
        <p className="mb-3 text-caption text-ink-3">
          Los números los calcula eat4fun. {providerLabel(info?.provider)}.
        </p>
      ) : (
        <PageHeader
          title="Asistente"
          subtitle="Conversa contigo; los números los calcula eat4fun"
          back="/hoy"
          right={<Chip>{providerLabel(info?.provider)}</Chip>}
        />
      )}

      <div className="flex-1 space-y-3 pb-4" aria-live="polite">
        <div className="flex gap-2">
          <Avatar />
          <p className="max-w-[82%] rounded-3xl rounded-tl-md border border-line bg-surface px-4 py-2.5 text-[15px] leading-snug">{intro}</p>
        </div>
        {msgs.map((m, i) => (
          <div key={i} className={cx("rise flex", m.role === "user" ? "justify-end" : "gap-2")}>
            {m.role === "assistant" && <Avatar />}
            <div className="max-w-[82%]">
              {m.photo && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={m.photo} alt="Foto enviada" className="mb-1 ml-auto max-h-48 rounded-2xl" />
              )}
              <p
                className={cx(
                  "whitespace-pre-line rounded-3xl px-4 py-2.5 text-[15px] leading-snug",
                  m.role === "user" ? "rounded-br-md bg-ink text-bg" : "rounded-tl-md border border-line bg-surface",
                )}
              >
                {m.text}
              </p>
              <AssistantActions msg={m} index={i} />
              <AssistantNotice msg={m} />
            </div>
          </div>
        ))}
        {busy && (
          <div className="flex gap-2">
            <Avatar />
            <TypingDots />
          </div>
        )}
        {!busy && (
          <div className="flex flex-wrap gap-2 pl-9">
            {suggestions.map((s) => (
              <button key={s} onClick={() => send(s)} className="h-11 rounded-full border border-line bg-surface px-3.5 text-[13px] font-medium">
                {s}
              </button>
            ))}
            {msgs.length > 0 && (
              <button onClick={clear} className="inline-flex h-11 items-center gap-1 rounded-full px-3 text-[13px] font-medium text-ink-3">
                <RotateCcw className="size-3.5" /> Nueva conversación
              </button>
            )}
          </div>
        )}
        <div ref={endRef} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          const t = input;
          setInput("");
          void send(t);
        }}
        className={cx(
          "sticky flex items-center gap-2 rounded-full border border-line bg-surface p-1.5 shadow-lg shadow-black/5",
          panel ? "bottom-4" : "bottom-[calc(env(safe-area-inset-bottom)+84px)] lg:bottom-6",
        )}
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Pregunta o cuéntame qué comiste"
          aria-label="Mensaje para el asistente"
          className="min-w-0 flex-1 bg-transparent pl-3 text-[15px] outline-none placeholder:text-ink-3"
        />
        <ComposerExtras
          disabled={busy}
          onDictate={setInput}
          onPhoto={(img) => {
            const t = input;
            setInput("");
            void send(t, img);
          }}
        />
        <button type="submit" disabled={busy || !input.trim()} aria-label="Enviar" className="grid size-11 shrink-0 place-items-center rounded-full bg-accent text-accent-ink disabled:opacity-40">
          <ArrowUp className="size-5" />
        </button>
      </form>
    </div>
  );
}
