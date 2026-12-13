"use client";

import { useToday } from "@/components/use-today";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AlertCircle, Check, Minus, Plus, Scale, Trash2 } from "lucide-react";
import { usePrototype, useDay } from "@/components/prototype-provider";
import { PlateArt } from "@/components/plate-art";
import { Button, Card, Chip, DemoBadge, MacroInline, PageHeader, cx } from "@/components/ui";
import { localParser, mockVision, type VisionCandidate } from "@/adapters/ai";
import { formatNumber, macrosFor, roundMacros, sumMacros } from "@/core/nutrition";
import { render } from "@/core/personality";
import { food } from "@/mocks/catalog";

import { mealMacros } from "@/lib/meals";
import { getPhoto, setPhoto } from "@/lib/photo-store";

type Row = VisionCandidate & { key: string };

/** Solo demostración (E4F_DEMO_FEATURES): lectura SIMULADA de foto o voz. Nunca se guarda en el diario. */
export function DemoResult({ demo }: { demo: boolean }) {
  const TODAY = useToday();
  const params = useSearchParams();
  const { profile } = usePrototype();
  const asked = params.get("origen") ?? "foto";
  // Fuera de la demostración no hay lectura simulada de fotos ni voz: solo el texto, calculado con el catálogo.
  const origin = demo || asked === "texto" ? asked : "no-disponible";
  const [rows, setRows] = useState<Row[] | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [photo] = useState<string | null>(() => (typeof window === "undefined" ? null : getPhoto()));

  useEffect(() => {
    let alive = true;
    if (origin === "no-disponible") setRows([]);
    else if (origin === "foto") {
      mockVision.analyzeMeal({ imageRef: "local", plateSize: (params.get("plato") as "normal") ?? "normal" }).then((c) => {
        if (alive) setRows(c.map((x, i) => ({ ...x, key: String(i) })));
      });
    } else {
      const parsed = localParser.parse(params.get("texto") ?? "");
      setRows(parsed.map((p, i) => ({ label: p.label, foodId: p.foodId, grams: p.grams ?? 0, range: [Math.round((p.grams ?? 0) * 0.5), Math.round((p.grams ?? 0) * 1.5)], confidence: 1, key: String(i) })));
    }
    return () => {
      alive = false;
    };
  }, [origin, params]);

  const total = useMemo(
    () => roundMacros(sumMacros((rows ?? []).filter((r) => r.foodId).map((r) => macrosFor(food(r.foodId!), r.grams)))),
    [rows],
  );
  const today = useDay(TODAY);
  const planned = today.meals.find((m) => m.slot === "Almuerzo");
  const plannedM = planned ? mealMacros(planned) : null;
  const diff = plannedM ? total.kcal - plannedM.kcal : 0;

  const setGrams = (key: string, g: number) => setRows((r) => r!.map((x) => (x.key === key ? { ...x, grams: Math.max(0, g) } : x)));
  const remove = (key: string) => setRows((r) => r!.filter((x) => x.key !== key));

  if (origin === "no-disponible") {
    return (
      <main>
        <PageHeader title="Registrar comida" back="/registro" />
        <Card className="text-[15px] leading-snug text-ink-2">
          Esta forma de registro todavía no está disponible. Escribe lo que comiste en «Texto» o envía la foto al asistente.
        </Card>
      </main>
    );
  }

  if (confirmed) {
    return (
      <main className="flex min-h-[70dvh] flex-col items-center justify-center text-center">
        <span className="rise grid size-20 place-items-center rounded-full bg-accent text-accent-ink">
          <Check className="size-10 stroke-[3]" />
        </span>
        <p className="mt-6 text-[22px] font-semibold leading-tight tracking-tight">{render("foto_confirmada", profile, { kcal: formatNumber(total.kcal) })}</p>
        <p className="mt-2 text-[14px] text-ink-3">{origin === "foto" ? "La foto se eliminó al confirmar." : "Guardado como almuerzo."}</p>
        <Link href="/hoy" className="mt-8 inline-flex h-12 items-center rounded-2xl bg-accent px-8 text-[15px] font-semibold text-accent-ink">
          Volver a Hoy
        </Link>
      </main>
    );
  }

  return (
    <main>
      <PageHeader title="Revisa tu almuerzo" subtitle={origin === "foto" ? "Desde la foto" : origin === "voz" ? "Desde tu voz" : "Desde tu texto"} back="/registro" right={demo ? <DemoBadge label="IA simulada" /> : undefined} />

      {origin === "foto" && (
        <div className="relative h-40 overflow-hidden rounded-3xl">
          {photo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photo} alt="Tu foto" className="size-full object-cover" />
          ) : (
            <PlateArt className="size-full object-cover" />
          )}
        </div>
      )}

      {!rows && (
        <div className="mt-4 space-y-2">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-20 animate-pulse rounded-3xl bg-surface-2" />
          ))}
          <p className="text-center text-[13px] text-ink-3">Reconociendo alimentos…</p>
        </div>
      )}

      {rows && (
        <>
          <p className="mt-4 px-1 text-[13px] text-ink-3">
            {origin === "texto"
              ? "Interpretamos tu texto aquí mismo, sin IA. Las calorías salen del catálogo (valores aproximados). Ajusta lo que no calce."
              : "La IA solo reconoce qué hay. Las calorías salen del catálogo. Ajusta lo que no calce."}
          </p>
          <div className="mt-2 space-y-2">
            {rows.map((r) => {
              const m = r.foodId ? roundMacros(macrosFor(food(r.foodId), r.grams)) : null;
              const low = r.confidence < 0.7;
              return (
                <Card key={r.key} className={cx("py-3", !r.foodId && "border-dashed")}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[15px] font-semibold leading-snug">{r.label}</p>
                      <div className="mt-0.5 flex items-center gap-1.5">
                        {origin === "foto" && (
                          <Chip tone={low ? "warn" : undefined} className="px-2 py-0.5 text-[11px]">
                            {low ? "Revisa esto" : `Confianza ${Math.round(r.confidence * 100)} %`}
                          </Chip>
                        )}
                        {origin === "foto" && r.foodId && <span className="tabular text-[11px] text-ink-3">rango {r.range[0]}–{r.range[1]} g</span>}
                      </div>
                    </div>
                    <button aria-label={`Quitar ${r.label}`} onClick={() => remove(r.key)} className="grid size-8 shrink-0 place-items-center rounded-full text-ink-3">
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                  {r.foodId ? (
                    <>
                      <div className="mt-2 flex items-center gap-2">
                        <button aria-label="Menos" onClick={() => setGrams(r.key, r.grams - 10)} className="grid size-9 place-items-center rounded-xl bg-surface-2">
                          <Minus className="size-4" />
                        </button>
                        <input
                          type="range"
                          min={0}
                          max={Math.max(r.range[1] * 1.6, 50)}
                          step={5}
                          value={r.grams}
                          onChange={(e) => setGrams(r.key, Number(e.target.value))}
                          className="flex-1 accent-[var(--accent)]"
                          aria-label={`Porción de ${r.label}`}
                        />
                        <button aria-label="Más" onClick={() => setGrams(r.key, r.grams + 10)} className="grid size-9 place-items-center rounded-xl bg-surface-2">
                          <Plus className="size-4" />
                        </button>
                        <span className="tabular w-14 text-right text-[15px] font-semibold">{r.grams} g</span>
                      </div>
                      <div className="mt-1 flex items-center justify-between">
                        <MacroInline m={m!} />
                        <span className="tabular text-[13px] text-ink-2">{formatNumber(m!.kcal)} kcal</span>
                      </div>
                    </>
                  ) : (
                    <p className="mt-2 flex items-center gap-1.5 text-[13px] text-ink-3">
                      <AlertCircle className="size-4" /> Sin datos en el catálogo: no suma hasta que elijas qué es.
                    </p>
                  )}
                </Card>
              );
            })}
          </div>

          <Card className="sticky bottom-[calc(env(safe-area-inset-bottom)+84px)] mt-4 shadow-lg shadow-black/5">
            <div className="flex items-end justify-between">
              <div>
                <p className="text-[12px] text-ink-3">Total calculado</p>
                <p className="tabular text-[28px] font-semibold leading-none">
                  {formatNumber(total.kcal)} <span className="text-[13px] font-normal text-ink-3">kcal</span>
                </p>
                <MacroInline m={total} />
              </div>
              {plannedM && (
              <div className="text-right text-[12px] text-ink-3">
                Planificado: {formatNumber(plannedM.kcal)} kcal
                <p className={cx("tabular text-[13px] font-semibold", Math.abs(diff) < 80 ? "text-ok" : "text-ink-2")}>
                  {diff > 0 ? "+" : ""}
                  {formatNumber(diff)} kcal
                </p>
              </div>
              )}
            </div>
            {demo ? (
              <Button
                className="mt-3 w-full"
                onClick={() => {
                  setPhoto(null);
                  setConfirmed(true);
                }}
              >
                Confirmar (demostración, no se guarda)
              </Button>
            ) : (
              // Fase A: aún no existe el diario de comidas en el servidor. No se muestra un éxito que no ocurrió.
              <>
                <Button className="mt-3 w-full" disabled>
                  Guardar en mi diario · próximamente
                </Button>
                <p className="mt-2 text-center text-[12px] text-ink-3">Por ahora este cálculo es solo informativo: todavía no se guarda ni se descuenta de tu día.</p>
              </>
            )}
          </Card>
        </>
      )}
    </main>
  );
}
