"use client";

import Link from "next/link";
import { Check } from "lucide-react";
import { cx } from "./ui";
import { formatNumber } from "@/core/nutrition";
import { mealMacros } from "@/lib/meals";
import type { PlannedMeal } from "@/mocks/plan";

/**
 * Fila compacta de comida para Hoy: hora (o check si ya está registrada), nombre y kcal. Tocarla abre la
 * preparación, donde están los ingredientes y los macros; así el resumen del día no se recarga.
 */
export function MealRow({ meal, ate, onAte, busy }: { meal: PlannedMeal; ate?: { title: string; kcal: number }[]; onAte?: () => void; busy?: boolean }) {
  const mm = mealMacros(meal);
  // Lo que la persona registró en el diario para ese momento (si no fue la comida del plan): manda lo comido.
  const eaten = ate?.length ? ate : null;
  const done = meal.status === "registrada" || !!eaten;
  const kcalShown = eaten ? eaten.reduce((a, x) => a + x.kcal, 0) : mm.kcal;
  return (
    <div className="flex items-center">
      <Link href={eaten ? "/diario" : `/comida/${meal.id}`} className="flex min-h-14 min-w-0 flex-1 items-center gap-3 py-2.5 pl-3.5 pr-2" data-testid={eaten ? "comida-comida" : undefined}>
        <span className="tabular w-11 shrink-0 text-[12px] font-semibold text-ink-3">{meal.time}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-[12px] text-ink-3">
            {meal.slot}
            {!eaten && meal.status === "pendiente" && <span className="font-semibold text-accent-strong"> · ahora</span>}
            {!eaten && meal.free && " · comida libre"}
            {eaten && " · comiste"}
          </span>
          <span className={cx("line-clamp-2 block text-[15px] font-semibold leading-snug", done && !eaten && "text-ink-2")}>
            {eaten ? eaten.map((x) => x.title).join(" + ") : meal.title}
            <span className="sr-only">{eaten ? ". Ver diario" : ". Ver preparación"}</span>
          </span>
          {eaten && <span className="block truncate text-[12px] text-ink-3">En tu minuta: <span className="line-through">{meal.title}</span></span>}
        </span>
        {(!meal.free || eaten) && (
          <span className="tabular shrink-0 text-[13px] text-ink-2">
            {formatNumber(kcalShown)} <span className="text-[11px] text-ink-3">kcal</span>
          </span>
        )}
      </Link>
      {/* Un toque para registrar la comida del plan tal cual (el servidor arma los ingredientes desde el plan). */}
      {done ? (
        <span className="mr-3 grid size-9 shrink-0 place-items-center rounded-full bg-accent text-accent-ink">
          <Check className="size-4" aria-hidden />
          <span className="sr-only">Registrada</span>
        </span>
      ) : onAte ? (
        <button
          onClick={onAte}
          disabled={busy}
          aria-label={`Me comí ${meal.slot.toLowerCase()}: ${meal.title}`}
          className="mr-2 grid size-11 shrink-0 place-items-center rounded-full disabled:opacity-40"
        >
          <span className="grid size-9 place-items-center rounded-full border-2 border-line text-ink-3">
            <Check className="size-4" />
          </span>
        </button>
      ) : null}
    </div>
  );
}
