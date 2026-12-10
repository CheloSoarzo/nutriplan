"use client";

import { Check, Info } from "lucide-react";
import { useAssistant, type ChatMsg } from "./assistant-provider";
import { cx } from "./ui";

/** Botones para confirmar lo que propuso el asistente. Nada se cambia sin este toque. */
export function AssistantActions({ msg, index }: { msg: ChatMsg; index: number }) {
  const { apply } = useAssistant();
  const actions = msg.reply?.actions ?? [];
  if (!actions.length) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {actions.map((a, j) => {
        const done = msg.applied?.includes(j);
        return (
          <button
            key={a.label}
            disabled={done}
            onClick={() => apply(index, j)}
            className={cx(
              "inline-flex min-h-11 items-center gap-2 rounded-2xl px-4 text-left text-[14px] font-semibold",
              done ? "bg-surface-2 text-ink-3" : "bg-accent text-accent-ink",
            )}
          >
            {done ? (
              <>
                <Check className="size-4" /> Listo
              </>
            ) : (
              a.label
            )}
          </button>
        );
      })}
    </div>
  );
}

export function AssistantNotice({ msg }: { msg: ChatMsg }) {
  if (!msg.reply?.notice) return null;
  return (
    <p className="mt-1.5 flex items-start gap-1.5 text-[12px] text-ink-3">
      <Info className="mt-0.5 size-3.5 shrink-0" /> {msg.reply.notice}
    </p>
  );
}

export function TypingDots() {
  return (
    <span className="inline-flex items-center gap-1 rounded-3xl border border-line bg-surface px-4 py-3" aria-label="El asistente está escribiendo">
      {[0, 1, 2].map((d) => (
        <i key={d} className="size-1.5 animate-bounce rounded-full bg-ink-3" style={{ animationDelay: `${d * 120}ms` }} />
      ))}
    </span>
  );
}
