"use client";

// «Voy a comer afuera» (C3): lugar, menú opcional, comida de la minuta y opciones ESTIMADAS con platos tipo del
// catálogo (nunca datos del local). Sin garantías de alérgenos, sin compensar saltándose comidas. Luego se registra
// lo que realmente se comió.
import { useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { Card, PageHeader, SectionTitle } from "@/components/ui";
import { ChangeSheet, Choice, ErrorNote, MealPicker, Saved, usePlanWeek, type MealPick } from "@/components/real-life";
import { eatOut, type EatOutOption } from "@/components/real-life-client";
import { formatNumber } from "@/core/nutrition";

const PLACES = [
  ["restaurante", "Restaurante"],
  ["comida_rapida", "Comida rápida"],
  ["asado", "Asado"],
  ["familiar", "Comida familiar"],
  ["celebracion", "Celebración"],
  ["delivery", "Delivery"],
  ["casino", "Casino de empresa"],
  ["otro", "Otro"],
] as const;

type Result = Awaited<ReturnType<typeof eatOut>> & { ok: true };

export default function Afuera() {
  const { days, error: weekError } = usePlanWeek(7);
  const [place, setPlace] = useState<string | null>(null);
  const [menu, setMenu] = useState("");
  const [meal, setMeal] = useState<MealPick | null>(null);
  const [res, setRes] = useState<Result | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pick, setPick] = useState<EatOutOption | "sin" | null>(null);
  const [done, setDone] = useState(false);

  const search = async () => {
    if (!place) return;
    setLoading(true);
    setError(null);
    const r = await eatOut({ place, menu: menu.trim() || undefined, ref: meal?.ref });
    setLoading(false);
    if (r.ok) setRes(r);
    else setError(r.error);
  };

  return (
    <main>
      <PageHeader title="Voy a comer afuera" back="/vida-real" />
      <SectionTitle>¿Dónde?</SectionTitle>
      <div className="grid grid-cols-2 gap-2">
        {PLACES.map(([id, label]) => (
          <Choice key={id} on={place === id} onClick={() => { setPlace(id); setRes(null); }} testId={`lugar-${id}`}>
            {label}
          </Choice>
        ))}
      </div>

      <SectionTitle>¿Qué comida de tu minuta reemplaza?</SectionTitle>
      {weekError && <ErrorNote>{weekError}</ErrorNote>}
      <MealPicker days={days} selected={meal ? [meal.ref] : []} onToggle={(p) => setMeal(meal?.ref === p.ref ? null : p)} />

      <SectionTitle>Menú (opcional)</SectionTitle>
      <label className="block">
        <span className="sr-only">Menú del lugar</span>
        <textarea
          value={menu}
          onChange={(e) => setMenu(e.target.value)}
          maxLength={600}
          rows={3}
          placeholder="Ej.: pollo asado, salmón con puré, lasaña"
          className="w-full rounded-2xl border border-line bg-surface p-3 text-[15px]"
        />
      </label>
      <button onClick={search} disabled={!place || loading} className="mt-3 flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-accent text-[15px] font-semibold text-accent-ink disabled:opacity-40">
        {loading && <Loader2 className="size-4 animate-spin" />} Ver opciones
      </button>
      {error && <ErrorNote>{error}</ErrorNote>}

      {res && (
        <>
          <p className="mt-4 rounded-2xl bg-surface-2 p-3 text-[13px] text-ink-2">{res.tip}</p>
          {res.unmatched.length > 0 && <p className="mt-2 px-1 text-[12px] text-ink-3">Sin referencia en el catálogo (no lo estimamos): {res.unmatched.join(", ")}.</p>}
          <SectionTitle>Opciones estimadas{res.target ? ` · tu comida: ${formatNumber(res.target.kcal)} kcal` : ""}</SectionTitle>
          <div className="space-y-2">
            {res.options.map((o) => (
              <Card key={o.title} className="py-3" data-testid="opcion-afuera">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[15px] font-semibold">{o.title}</p>
                    <p className="text-[13px] text-ink-3">
                      ≈ {formatNumber(o.totals.kcal)} kcal · P {formatNumber(o.totals.protein)} g · estimado
                      {o.fit === "cercana" ? " · parecida a tu comida" : o.fit === "mas" ? " · más energía que tu comida" : o.fit === "menos" ? " · menos energía que tu comida" : ""}
                    </p>
                    {o.warnings.map((w) => (
                      <p key={w} className="mt-1 text-[12px] text-danger">{w}</p>
                    ))}
                  </div>
                  {meal && !o.blocked && (
                    <button onClick={() => setPick(o)} className="h-11 shrink-0 rounded-xl bg-surface-2 px-3 text-[13px] font-semibold">
                      Elegir
                    </button>
                  )}
                </div>
              </Card>
            ))}
          </div>
          {meal && (
            <button onClick={() => setPick("sin")} className="mt-2 h-11 w-full rounded-xl border border-line text-[14px] font-semibold">
              Marcar como comida afuera sin estimar
            </button>
          )}
          <ul className="mt-3 space-y-1 px-1 text-[12px] text-ink-3">
            {res.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </>
      )}
      {done && (
        <Saved>
          Guardado en tu minuta. Cuando comas, <Link href="/registro?modo=texto" className="font-semibold underline">registra lo que realmente comiste</Link>.
        </Saved>
      )}
      {pick && meal && place && (
        <ChangeSheet
          planId={meal.planId}
          version={meal.version}
          label="Comida afuera"
          body={{
            op: "eat_out",
            date: meal.date,
            idx: meal.idx,
            place,
            title: pick === "sin" ? PLACES.find((p) => p[0] === place)![1] : pick.title,
            items: pick === "sin" ? [] : pick.items.map((i) => ({ foodId: i.foodId, grams: i.grams })),
          }}
          onClose={() => setPick(null)}
          onDone={() => {
            setPick(null);
            setMeal(null);
            setDone(true);
          }}
        >
          <p className="mt-1 text-[13px] text-ink-3">Los valores son una estimación con platos tipo, no del local. El resto del día no se recorta para compensar.</p>
        </ChangeSheet>
      )}
    </main>
  );
}
