"use client";

import Link from "next/link";
import { useState } from "react";
import { Camera, Check, ChefHat, Refrigerator, Share2 } from "lucide-react";
import { Card, Chip, DemoBadge, PageHeader, SectionTitle, cx } from "@/components/ui";
import { PANTRY, SHOPPING } from "@/mocks/demo";

// Pantalla 7 — Lista de supermercado (derivada de la minuta, descontando la despensa)
export default function Compras() {
  const [done, setDone] = useState<Set<string>>(new Set(SHOPPING.filter((s) => s.done).map((s) => s.id)));
  const aisles = [...new Set(SHOPPING.map((s) => s.aisle))];
  const pending = SHOPPING.filter((s) => !done.has(s.id) && !s.fromPantry).length;

  const toggle = (id: string) =>
    setDone((d) => {
      const n = new Set(d);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <main>
      <PageHeader
        title="Compras"
        subtitle="Semana del 14 al 20 de diciembre"
        back="/plan"
        right={
          <button aria-label="Compartir lista" className="grid size-9 place-items-center rounded-full bg-surface-2">
            <Share2 className="size-4" />
          </button>
        }
      />
      <div className="flex items-center gap-2">
        <Chip tone="accent">{pending} por comprar</Chip>
        <Chip>Incluye meal prep</Chip>
        <DemoBadge />
      </div>

      <Card className="mt-4 flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-2xl bg-surface-2">
          <Refrigerator className="size-5" />
        </span>
        <div className="flex-1">
          <p className="text-[15px] font-semibold">Despensa</p>
          <p className="text-[12px] text-ink-3">{PANTRY.map((p) => `${p.name}: ${p.level.toLowerCase()}`).join(" · ")}</p>
        </div>
        <Link href="/registro?modo=camara&tipo=refri" className="grid size-9 place-items-center rounded-full bg-accent text-accent-ink" aria-label="Actualizar con foto">
          <Camera className="size-4" />
        </Link>
      </Card>

      {aisles.map((a) => (
        <section key={a}>
          <SectionTitle>{a}</SectionTitle>
          <Card className="divide-y divide-line p-0">
            {SHOPPING.filter((s) => s.aisle === a).map((s) => {
              const isDone = done.has(s.id) || s.fromPantry;
              return (
                <button key={s.id} onClick={() => !s.fromPantry && toggle(s.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left">
                  <span
                    className={cx(
                      "grid size-6 shrink-0 place-items-center rounded-full border-2",
                      isDone ? "border-transparent bg-accent text-accent-ink" : "border-line",
                    )}
                  >
                    {isDone && <Check className="size-3.5 stroke-[3]" />}
                  </span>
                  <span className={cx("flex-1 text-[15px]", isDone && "text-ink-3 line-through")}>{s.name}</span>
                  {s.prep && <ChefHat className="size-3.5 text-ink-3" aria-label="Para meal prep" />}
                  <span className="tabular text-[13px] text-ink-3">{s.fromPantry ? "en despensa" : s.qty}</span>
                </button>
              );
            })}
          </Card>
        </section>
      ))}
      <p className="mt-4 px-1 text-[12px] text-ink-3">Cantidades calculadas desde la minuta de la próxima semana, ya descontado lo que tienes.</p>
    </main>
  );
}
