"use client";

// Buscador del catálogo completo (C3): se usa en despensa, precios y Momento FUN. Búsqueda local en el servidor.
import { useEffect, useState } from "react";
import { searchFoods, type FoodCardView } from "./diary-client";
import { cx } from "./ui";

export function FoodSearchField({ label, value, onPick, placeholder = "Buscar alimento…", testId }: { label: string; value: FoodCardView | null; onPick: (f: FoodCardView | null) => void; placeholder?: string; testId?: string }) {
  const [q, setQ] = useState("");
  const [found, setFound] = useState<FoodCardView[]>([]);
  useEffect(() => {
    if (q.trim().length < 2) return setFound([]);
    const t = setTimeout(() => void searchFoods(q.trim()).then((r) => r.ok && setFound(r.data.foods.slice(0, 6))), 250);
    return () => clearTimeout(t);
  }, [q]);
  if (value)
    return (
      <div className="flex min-h-11 items-center justify-between gap-2 rounded-xl border border-accent bg-accent/10 px-3 text-[15px]">
        <span className="truncate">{value.name}</span>
        <button type="button" onClick={() => onPick(null)} className="h-11 shrink-0 px-1 text-[13px] font-semibold text-accent-strong">
          Cambiar
        </button>
      </div>
    );
  return (
    <div>
      <label className="block text-[13px] text-ink-3">
        {label}
        <input data-testid={testId} value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} className="mt-1 h-11 w-full rounded-xl border border-line bg-surface px-3 text-[15px] text-ink" />
      </label>
      {found.length > 0 && (
        <div className="mt-1 grid gap-1" role="listbox" aria-label="Resultados">
          {found.map((f) => (
            <button
              key={f.id}
              type="button"
              role="option"
              aria-selected={false}
              onClick={() => {
                onPick(f);
                setQ("");
              }}
              className={cx("min-h-11 rounded-xl border border-line bg-surface px-3 py-2 text-left text-[14px]")}
            >
              {f.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
