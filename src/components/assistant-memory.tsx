"use client";

import { useEffect, useState } from "react";
import { BookmarkCheck, X } from "lucide-react";
import type { MemoryItem } from "@/ai/types";
import { Card } from "./ui";

const LABEL: Record<MemoryItem["kind"], string> = {
  preferencia: "Prefiere",
  evita: "Evita",
  objetivo: "Objetivo",
  contexto: "Contexto",
};

/** Lo que el asistente recuerda de la persona, con opción de borrar cada nota. */
export function AssistantMemory() {
  const [items, setItems] = useState<MemoryItem[] | null>(null);
  useEffect(() => {
    fetch("/api/memory", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setItems(j.items ?? []))
      .catch(() => setItems([]));
  }, []);
  const remove = async (id?: string) => {
    const r = await fetch(
      `/api/memory${id ? `?id=${encodeURIComponent(id)}` : ""}`,
      { method: "DELETE" },
    );
    const j = await r.json().catch(() => ({ items: [] }));
    setItems(j.items ?? []);
  };

  return (
    <Card className="p-0">
      <div className="flex items-center gap-3 px-4 pt-3">
        <BookmarkCheck className="size-5 text-ink-2" />
        <div className="flex-1">
          <p className="text-[15px] font-medium">
            Lo que recuerda el asistente
          </p>
          <p className="text-[13px] text-ink-3">
            Preferencias, lo que evitas y tus objetivos. Nunca datos de salud.
          </p>
        </div>
      </div>
      <ul className="px-2 pb-2 pt-1" data-testid="memory-list">
        {items === null && (
          <li className="px-2 py-2 text-[13px] text-ink-3">Cargando…</li>
        )}
        {items?.length === 0 && (
          <li className="px-2 py-2 text-[13px] text-ink-3">
            Todavía nada. Cuéntale al asistente qué te gusta o qué no.
          </li>
        )}
        {items?.map((m) => (
          <li key={m.id} className="flex items-center gap-2 px-2">
            <p className="flex-1 text-[14px]">
              <span className="text-ink-3">{LABEL[m.kind]}:</span> {m.text}
            </p>
            <button
              onClick={() => remove(m.id)}
              aria-label={`Olvidar ${m.text}`}
              className="grid size-11 place-items-center rounded-full text-ink-3"
            >
              <X className="size-4" />
            </button>
          </li>
        ))}
      </ul>
      {!!items?.length && (
        <button
          onClick={() => remove()}
          className="h-11 w-full border-t border-line text-[13px] font-semibold text-ink-2"
        >
          Olvidar todo
        </button>
      )}
    </Card>
  );
}
