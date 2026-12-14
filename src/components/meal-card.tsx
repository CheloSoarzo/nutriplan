"use client";

import Link from "next/link";
import { useState } from "react";
import { Camera, Check, ChefHat, ChevronDown, Lock, Mic, PartyPopper, RefreshCw, ScanBarcode, Sparkles, Type } from "lucide-react";
import { Card, Chip, cx } from "./ui";
import { formatNumber, roundMacros } from "@/core/nutrition";
import { itemMacros, mealMacros } from "@/lib/meals";
import { foodName, unitOf } from "@/lib/format";
import type { PlannedMeal } from "@/mocks/plan";

const SOURCE_ICON = { foto: Camera, voz: Mic, texto: Type, "código": ScanBarcode } as const;

/**
 * Tarjeta de comida compartida por Hoy y Plan: tocarla abre la preparación completa;
 * el botón de ingredientes los muestra u oculta sin salir de la pantalla.
 */
export function MealCard({ meal, showStatus, showSwap }: { meal: PlannedMeal; showStatus?: boolean; showSwap?: boolean }) {
  const [open, setOpen] = useState(false);
  const mm = mealMacros(meal);
  const SourceIcon = meal.source ? SOURCE_ICON[meal.source] : null;
  const listId = `ing-${meal.id}`;

  return (
    <Card className={cx("p-0", showStatus && meal.status === "pendiente" && "ring-2 ring-accent", meal.free && "border-dashed")}>
      <Link href={`/comida/${meal.id}`} className="flex items-center gap-3 rounded-3xl px-4 pb-2 pt-3">
        {showStatus && (
          <div
            className={cx(
              "grid size-11 shrink-0 place-items-center rounded-2xl text-[12px] font-semibold",
              meal.status === "registrada" ? "bg-accent text-accent-ink" : "bg-surface-2 text-ink-2",
            )}
          >
            {meal.status === "registrada" ? <Check className="size-5" /> : meal.time}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <p className="text-[12px] text-ink-3">
            {meal.slot}
            {!showStatus && ` · ${meal.time}`} {showStatus && meal.status === "pendiente" && <span className="font-semibold text-accent-strong">· ahora</span>}
          </p>
          <p className="text-[15px] font-semibold leading-snug">
            {meal.title}
            <span className="sr-only">. Ver preparación</span>
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="tabular text-[15px] font-semibold">{formatNumber(mm.kcal)}</p>
          {SourceIcon ? <SourceIcon className="ml-auto mt-1 size-3.5 text-ink-3" aria-label={`Registrada por ${meal.source}`} /> : <p className="text-[11px] text-ink-3">kcal</p>}
        </div>
      </Link>

      {meal.note && <p className="mx-4 mb-2 rounded-xl bg-surface-2 p-2 text-[12px] text-ink-2">{meal.note}</p>}

      <div className="flex flex-wrap items-center gap-x-1 px-2 pb-1.5">
        {meal.free ? (
          <Chip tone="accent" className="mx-2 my-2">
            <PartyPopper className="size-3.5" /> Comida libre: disfrútala, sin contar
          </Chip>
        ) : (
          <button
            onClick={() => setOpen(!open)}
            aria-expanded={open}
            aria-controls={listId}
            className="inline-flex h-11 items-center gap-1 rounded-xl px-2 text-[13px] font-semibold text-ink-2"
          >
            <ChevronDown className={cx("size-4 transition", open && "rotate-180")} />
            {open ? "Ocultar ingredientes" : `Ingredientes (${meal.items.length})`}
          </button>
        )}
        {meal.swapped && (
          <Chip tone="accent">
            <Sparkles className="size-3.5" /> Cambiada
          </Chip>
        )}
        {meal.prep && (
          <Chip>
            <ChefHat className="size-3.5" /> Meal prep
          </Chip>
        )}
        {meal.persisted?.locked && (
          <Chip>
            <Lock className="size-3.5" /> Bloqueada
          </Chip>
        )}
        {showSwap && meal.persisted && (
          <Link href={`/comida/${meal.id}`} className="ml-auto inline-flex h-11 items-center gap-1 rounded-xl px-2 text-[13px] font-semibold text-accent-strong">
            <RefreshCw className="size-3.5" /> Cambiar
          </Link>
        )}
        {showSwap && !meal.persisted && (
          <Link
            href={`/asistente?q=${encodeURIComponent(`Cámbiame ${meal.slot.toLowerCase()}: ${meal.title}`)}`}
            className="ml-auto inline-flex h-11 items-center gap-1 rounded-xl px-2 text-[13px] font-semibold text-accent-strong"
          >
            <RefreshCw className="size-3.5" /> Cambiar
          </Link>
        )}
      </div>

      {open && (
        <ul id={listId} className="mx-4 mb-3 divide-y divide-line border-t border-line text-[13px]">
          {meal.items.map((it, k) => {
            const im = roundMacros(itemMacros(it));
            return (
              <li key={`${it.foodId}-${k}`} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0 text-ink-2">
                  {foodName(it.foodId)}
                  {it.measure && <span className="text-ink-3"> · ≈ {it.measure}</span>}
                </span>
                <span className="tabular shrink-0 whitespace-nowrap text-ink-3">
                  {it.grams} {unitOf(it.foodId)} · {formatNumber(im.kcal)} kcal
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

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
