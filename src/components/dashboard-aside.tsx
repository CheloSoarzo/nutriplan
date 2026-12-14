"use client";

// Columna derecha del panel de escritorio (fase D): próximos días de la minuta, peso reciente y accesos rápidos.
// Solo datos reales de la cuenta: sin minuta o sin mediciones se muestra cómo empezar, nunca ejemplos.
import Link from "next/link";
import { CalendarRange, ChefHat, FileText, Scale, ShoppingBasket, Users } from "lucide-react";
import { usePrototype } from "./prototype-provider";
import { Card, EmptyState } from "./ui";
import { addDays } from "@/core/dates";
import { shortDate, weekdayDate } from "@/lib/format";
import { currentWeight } from "@/lib/body-now";

export function DesktopAside({ today }: { today: string }) {
  const { planDays, plansReady, body, bodyEvals, measurements } = usePrototype();
  const next = [1, 2, 3].map((i) => addDays(today, i)).map((d) => ({ date: d, day: planDays[d] }));
  const hasPlan = next.some((x) => x.day);
  const kg = currentWeight(body, bodyEvals, measurements);
  const lastDate = [...bodyEvals.map((e) => e.date), ...measurements.filter((m) => m.weightKg).map((m) => m.date)].sort().at(-1);
  return (
    <div className="hidden space-y-3 lg:mt-3 lg:block">
      <Card>
        <div className="flex items-center justify-between">
          <p className="text-[14px] font-semibold">Próximos días</p>
          <Link href="/plan/semana" className="text-caption font-semibold text-accent-strong">
            Ver semana
          </Link>
        </div>
        {!plansReady ? (
          <p className="mt-2 text-caption text-ink-3">Cargando tu minuta…</p>
        ) : hasPlan ? (
          <ul className="mt-2 space-y-2">
            {next.map(({ date, day }) => (
              <li key={date} className="text-[13px]">
                <p className="font-semibold">{weekdayDate(date)}</p>
                {day ? (
                  <p className="text-ink-2">{day.meals.filter((m) => ["almuerzo", "cena"].includes(m.slot)).map((m) => m.title).join(" · ") || "Sin almuerzo ni cena planificados"}</p>
                ) : (
                  <p className="text-ink-3">Sin minuta para este día.</p>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <div className="mt-2">
            <EmptyState icon={CalendarRange} title="Sin minuta para los próximos días" action={<Link href="/plan/generar" className="text-[13px] font-semibold text-accent-strong">Generar minuta</Link>} />
          </div>
        )}
      </Card>
      <Card>
        <p className="flex items-center gap-1.5 text-[14px] font-semibold">
          <Scale className="size-4" aria-hidden /> Peso
        </p>
        {kg && lastDate ? (
          <p className="mt-1 text-[14px]">
            <span className="tabular text-[22px] font-semibold">{kg.toLocaleString("es-CL")}</span> kg <span className="text-caption text-ink-3">· {shortDate(lastDate)}</span>
          </p>
        ) : (
          <p className="mt-1 text-caption text-ink-3">Sin mediciones registradas.</p>
        )}
        <Link href="/progreso" className="mt-2 inline-block text-caption font-semibold text-accent-strong">
          Ver progreso
        </Link>
      </Card>
      <Card className="p-2">
        <p className="px-2 pb-1 pt-1 text-micro font-semibold uppercase tracking-[0.08em] text-ink-3">Accesos rápidos</p>
        {[
          { href: "/compras", label: "Lista de compras", icon: ShoppingBasket },
          { href: "/meal-prep", label: "Meal prep", icon: ChefHat },
          { href: "/documentos", label: "Documentos y PDF", icon: FileText },
          { href: "/juntos", label: "Comamos juntos", icon: Users },
        ].map((l) => (
          <Link key={l.href} href={l.href} className="flex h-11 items-center gap-3 rounded-control px-2 text-[14px] font-medium hover:bg-surface-2">
            <l.icon className="size-4 text-ink-2" aria-hidden /> {l.label}
          </Link>
        ))}
      </Card>
    </div>
  );
}
