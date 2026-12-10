"use client";

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowUp, Camera, Check, Mic, Sparkles } from "lucide-react";
import { usePrototype, useDay } from "@/components/prototype-provider";
import { dayConsumed, mealMacros } from "@/lib/meals";
import { fuelPlan } from "@/core/sport-fuel";
import { DemoBadge, PageHeader, cx } from "@/components/ui";
import { mockChat, type ChatReply } from "@/adapters/ai";
import { render } from "@/core/personality";
import { DAY_TYPE_LABEL, formatNumber } from "@/core/nutrition";
import { TODAY } from "@/mocks/plan";

type Msg = { role: "user" | "assistant"; text: string; reply?: ChatReply; applied?: boolean };

export function AssistantChat() {
  const { profile, bodyEvals } = usePrototype();
  const params = useSearchParams();
  const day = useDay(TODAY);
  const [msgs, setMsgs] = useState<Msg[]>([
    {
      role: "assistant",
      text: render("intro_asistente", profile, { tipo: DAY_TYPE_LABEL[day.type].toLowerCase(), kcal: formatNumber(day.target.kcal) }),
      reply: {
        text: "",
        suggestions: [
          day.trainings[0] ? `¿Qué como antes de ${day.trainings[0].sport.toLowerCase()}?` : "¿Por qué tantos carbohidratos hoy?",
          "Cámbiame la cena",
          "Voy a un restaurante",
        ],
      },
    },
  ]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const sentInitial = useRef(false);

  async function send(text: string) {
    if (!text.trim() || busy) return;
    setInput("");
    setMsgs((m) => [...m, { role: "user", text }]);
    setBusy(true);
    const weight = bodyEvals[bodyEvals.length - 1]?.weightKg ?? 80;
    const main = [...day.trainings].sort((a, b) => b.durationMin - a.durationMin)[0];
    const dinner = day.meals.find((m) => m.slot === "Cena");
    const reply = await mockChat.reply(text, {
      type: day.type,
      target: day.target,
      remainingKcal: day.target.kcal - dayConsumed(day).kcal,
      fuel: main ? fuelPlan(main, day.trainings, weight) : undefined,
      dinner: dinner ? { title: dinner.title, kcal: mealMacros(dinner).kcal } : undefined,
    });
    setMsgs((m) => [...m, { role: "assistant", text: reply.text, reply }]);
    setBusy(false);
  }

  useEffect(() => {
    const q = params.get("q");
    if (q && !sentInitial.current) {
      sentInitial.current = true;
      void send(q);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [msgs, busy]);

  return (
    <main className="flex min-h-[calc(100dvh-140px)] flex-col">
      <PageHeader
        title="Asistente"
        subtitle="Sabe de tu plan, no inventa números"
        right={<DemoBadge label="IA simulada" />}
      />

      <div className="flex-1 space-y-3 pb-4">
        {msgs.map((m, i) => (
          <div key={i} className={cx("rise flex", m.role === "user" ? "justify-end" : "gap-2")}>
            {m.role === "assistant" && (
              <span className="mt-1 grid size-7 shrink-0 place-items-center rounded-full bg-accent text-accent-ink">
                <Sparkles className="size-3.5" />
              </span>
            )}
            <div className="max-w-[82%]">
              <p
                className={cx(
                  "rounded-3xl px-4 py-2.5 text-[15px] leading-snug",
                  m.role === "user" ? "rounded-br-md bg-ink text-bg" : "rounded-tl-md border border-line bg-surface",
                )}
              >
                {m.text}
              </p>
              {m.reply?.action && (
                <button
                  disabled={m.applied}
                  onClick={() => setMsgs((all) => all.map((x, j) => (j === i ? { ...x, applied: true } : x)))}
                  className={cx(
                    "mt-2 inline-flex h-10 items-center gap-2 rounded-2xl px-4 text-[14px] font-semibold",
                    m.applied ? "bg-surface-2 text-ink-3" : "bg-accent text-accent-ink",
                  )}
                >
                  {m.applied ? (
                    <>
                      <Check className="size-4" /> Aplicado (simulado)
                    </>
                  ) : (
                    m.reply.action.label
                  )}
                </button>
              )}
              {m.reply?.suggestions && i === msgs.length - 1 && !busy && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {m.reply.suggestions.map((s) => (
                    <button key={s} onClick={() => send(s)} className="rounded-full border border-line bg-surface px-3 py-1.5 text-[13px] font-medium">
                      {s}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}
        {busy && (
          <div className="flex gap-2">
            <span className="grid size-7 place-items-center rounded-full bg-accent text-accent-ink">
              <Sparkles className="size-3.5" />
            </span>
            <span className="flex items-center gap-1 rounded-3xl border border-line bg-surface px-4 py-3">
              {[0, 1, 2].map((d) => (
                <i key={d} className="size-1.5 animate-bounce rounded-full bg-ink-3" style={{ animationDelay: `${d * 120}ms` }} />
              ))}
            </span>
          </div>
        )}
        <div ref={endRef} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send(input);
        }}
        className="sticky bottom-[calc(env(safe-area-inset-bottom)+84px)] flex items-center gap-2 rounded-full border border-line bg-surface p-1.5 shadow-lg shadow-black/5"
      >
        <a href="/registro?modo=camara" aria-label="Foto" className="grid size-10 place-items-center rounded-full text-ink-2">
          <Camera className="size-5" />
        </a>
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Pregunta o cuéntame qué comiste"
          className="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-ink-3"
        />
        {input ? (
          <button type="submit" aria-label="Enviar" className="grid size-10 place-items-center rounded-full bg-accent text-accent-ink">
            <ArrowUp className="size-5" />
          </button>
        ) : (
          <a href="/registro?modo=voz" aria-label="Voz" className="grid size-10 place-items-center rounded-full bg-surface-2">
            <Mic className="size-5" />
          </a>
        )}
      </form>
    </main>
  );
}
