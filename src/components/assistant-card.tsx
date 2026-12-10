"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowUp, ChevronRight, Sparkles } from "lucide-react";
import { providerLabel, useAssistant } from "./assistant-provider";
import {
  AssistantActions,
  AssistantNotice,
  ComposerExtras,
  TypingDots,
} from "./assistant-bits";
import { Card, cx } from "./ui";

/** Asistente protagonista del dashboard: va justo después del saludo y responde aquí mismo. */
export function AssistantCard({
  intro,
  suggestions,
}: {
  intro: string;
  suggestions: string[];
}) {
  const { msgs, busy, info, send } = useAssistant();
  const [q, setQ] = useState("");
  // Últimos dos intercambios, para no alargar el dashboard.
  const lastUser = msgs
    .map((m, i) => (m.role === "user" ? i : -1))
    .filter((i) => i >= 0);
  const from = lastUser.length > 2 ? lastUser[lastUser.length - 2] : 0;
  const recent = msgs.slice(from).map((m, k) => ({ m, i: from + k }));
  const lastReply = [...msgs].reverse().find((m) => m.role === "assistant");
  const chips =
    !busy && lastReply?.reply?.suggestions?.length
      ? lastReply.reply.suggestions
      : suggestions;

  const submit = (text: string) => {
    if (!text.trim()) return;
    setQ("");
    void send(text);
  };

  return (
    <section aria-label="Asistente" className="mt-3">
      <Card className="border-accent/50">
        <div className="flex items-center gap-2">
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-accent text-accent-ink">
            <Sparkles className="size-4" />
          </span>
          <p className="flex-1 text-[15px] font-semibold">Tu asistente</p>
          <span className="text-[11px] font-medium text-ink-3">
            {providerLabel(info?.provider)}
          </span>
        </div>

        <div className="mt-3 space-y-2" aria-live="polite">
          {recent.length === 0 && (
            <p className="text-[15px] leading-snug text-ink-2">{intro}</p>
          )}
          {recent.map(({ m, i }) =>
            m.role === "user" ? (
              <div key={i} className="ml-auto w-fit max-w-[85%]">
                {m.photo && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={m.photo}
                    alt="Foto enviada"
                    className="mb-1 ml-auto max-h-40 rounded-2xl"
                  />
                )}
                <p className="rounded-3xl rounded-br-md bg-ink px-4 py-2 text-[14px] text-bg">
                  {m.text}
                </p>
              </div>
            ) : (
              <div key={i}>
                <p className="rounded-3xl rounded-tl-md bg-surface-2 px-4 py-2.5 text-[15px] leading-snug">
                  {m.text}
                </p>
                <AssistantActions msg={m} index={i} />
                <AssistantNotice msg={m} />
              </div>
            ),
          )}
          {busy && <TypingDots />}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit(q);
          }}
          className="mt-3 flex items-center gap-1 rounded-full border border-line bg-surface p-1 pl-4"
        >
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Pregúntame algo…"
            aria-label="Pregúntale a tu asistente"
            className="h-11 min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-ink-3"
          />
          <ComposerExtras
            disabled={busy}
            onDictate={setQ}
            onPhoto={(img) => {
              const text = q;
              setQ("");
              void send(text, img);
            }}
          />
          <button
            type="submit"
            aria-label="Enviar pregunta"
            disabled={!q.trim() || busy}
            className="grid size-11 shrink-0 place-items-center rounded-full bg-accent text-accent-ink disabled:opacity-40"
          >
            <ArrowUp className="size-5" />
          </button>
        </form>

        <div className="no-scrollbar -mx-4 mt-2 flex gap-2 overflow-x-auto px-4">
          {chips.map((s) => (
            <button
              key={s}
              disabled={busy}
              onClick={() => submit(s)}
              className="h-11 shrink-0 rounded-full border border-line px-3.5 text-[13px] font-medium text-ink-2 disabled:opacity-50"
            >
              {s}
            </button>
          ))}
        </div>

        {msgs.length > 0 && (
          <Link
            href="/asistente"
            className={cx(
              "-mb-2 mt-1 flex h-11 items-center justify-end gap-1 text-[13px] font-semibold text-accent-strong",
            )}
          >
            Ver conversación completa <ChevronRight className="size-4" />
          </Link>
        )}
      </Card>
    </section>
  );
}
