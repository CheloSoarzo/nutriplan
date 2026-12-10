"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowUp, Sparkles } from "lucide-react";
import { Card } from "./ui";

/** Entrada al asistente dentro del dashboard, con sugerencias según el estado del día. */
export function AssistantEntry({ suggestions }: { suggestions: string[] }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const go = (text: string) => text.trim() && router.push(`/asistente?q=${encodeURIComponent(text.trim())}`);

  return (
    <Card className="mt-3">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          go(q);
        }}
        className="flex items-center gap-2"
      >
        <Sparkles className="size-5 shrink-0 text-accent-strong" aria-hidden />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Pregúntale a tu asistente…"
          aria-label="Pregúntale a tu asistente"
          className="h-11 min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-ink-3"
        />
        <button type="submit" aria-label="Enviar pregunta" disabled={!q.trim()} className="grid size-11 shrink-0 place-items-center rounded-full bg-accent text-accent-ink disabled:opacity-40">
          <ArrowUp className="size-5" />
        </button>
      </form>
      <div className="no-scrollbar -mx-4 mt-2 flex gap-2 overflow-x-auto px-4">
        {suggestions.map((s) => (
          <button key={s} onClick={() => go(s)} className="h-11 shrink-0 rounded-full border border-line px-3.5 text-[13px] font-medium text-ink-2">
            {s}
          </button>
        ))}
      </div>
    </Card>
  );
}
