"use client";
// Perfil de estilo de vida (fase C1): opcional y progresivo. Cada respuesta se guarda al tocarla; lo que no se
// responde queda sin respuesta (no se supone nada).
import { useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import { usePrototype } from "@/components/prototype-provider";
import { Card, PageHeader, cx } from "@/components/ui";
import { EQUIPMENT, LIFESTYLE_LABEL, LIFESTYLE_OPTIONS, SLOT_PREFS, lifestyleProgress, sanitizeLifestyle, type Lifestyle } from "@/core/lifestyle";
import { SLOT_LABEL } from "@/core/meal-log";
import { CATALOG_INDEX } from "@/lib/catalog-index.generated";
import { searchCatalog } from "@/core/food-search";

const QUESTIONS: { key: keyof typeof LIFESTYLE_OPTIONS; title: string; labels?: Record<string, string> }[] = [
  { key: "meals", title: "¿Cuántas comidas haces al día?", labels: { "2": "2", "3": "3", "4": "4", "5": "5", "6": "6 o más" } },
  { key: "cookTime", title: "¿Cuánto tiempo tienes para cocinar en un día normal?" },
  { key: "cookSkill", title: "¿Cómo es tu experiencia en la cocina?" },
  { key: "cookMode", title: "¿Cocinas cada día o por lotes?", labels: { diario: "Cada día", lotes: "Por lotes", mixto: "Un poco de ambos" } },
  { key: "work", title: "¿Cómo es tu trabajo?" },
  { key: "shifts", title: "¿Trabajas por turnos?" },
  { key: "eatOut", title: "¿Cuántas veces comes fuera de casa?" },
  { key: "budget", title: "Presupuesto semanal para comida" },
  { key: "variety", title: "¿Cuánta variedad te gusta?" },
];

const PANTRY = CATALOG_INDEX.filter((r) => !r[8]).map((r) => ({ id: r[0], name: r[1], category: r[2], synonyms: r[7] }));
const NAME = new Map(PANTRY.map((p) => [p.id, p.name]));

export default function EstiloDeVida() {
  const { lifestyle, setLifestyle, saveState } = usePrototype();
  const l: Lifestyle = lifestyle ?? {};
  const [q, setQ] = useState("");
  const set = (patch: Partial<Lifestyle>) => void setLifestyle(sanitizeLifestyle({ ...l, ...patch }));
  const prog = lifestyleProgress(lifestyle);
  const results = useMemo(() => (q.trim() ? searchCatalog(PANTRY, q, { limit: 8 }) : []), [q]);

  return (
    <main>
      <PageHeader title="Tu rutina" subtitle="Opcional: responde lo que quieras, cuando quieras" back="/ajustes" />
      <p className="px-1 text-[13px] text-ink-3" data-testid="rutina-avance">
        {prog.done} de {prog.total} respondidas · {saveState === "saving" ? "Guardando…" : saveState === "error" ? "No se pudo guardar, reintentando" : "Se guarda en tu cuenta al tocar"}
      </p>

      {QUESTIONS.map((qq) => (
        <Card key={qq.key} className="mt-3">
          <p className="text-[15px] font-semibold">{qq.title}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {LIFESTYLE_OPTIONS[qq.key].map((o) => (
              <Opt key={o} on={l[qq.key] === o} label={qq.labels?.[o] ?? LIFESTYLE_LABEL[o] ?? o} onClick={() => set({ [qq.key]: l[qq.key] === o ? undefined : o })} />
            ))}
          </div>
        </Card>
      ))}

      <Card className="mt-3">
        <p className="text-[15px] font-semibold">Horario habitual de tus comidas</p>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {SLOT_PREFS.map((s) => (
            <label key={s} className="text-[12px] text-ink-3">
              {SLOT_LABEL[s]}
              <input
                type="time"
                value={l.times?.[s] ?? ""}
                onChange={(e) => set({ times: { ...l.times, [s]: e.target.value || undefined } })}
                className="mt-1 h-11 w-full rounded-lg bg-surface-2 px-2 text-[14px] text-ink"
              />
            </label>
          ))}
        </div>
        <p className="mt-3 text-[13px] text-ink-2">¿Alguna que sueles saltarte?</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {SLOT_PREFS.map((s) => (
            <Opt key={s} on={!!l.skips?.includes(s)} label={SLOT_LABEL[s]} onClick={() => set({ skips: l.skips?.includes(s) ? l.skips.filter((x) => x !== s) : [...(l.skips ?? []), s] })} />
          ))}
        </div>
      </Card>

      <Card className="mt-3">
        <p className="text-[15px] font-semibold">¿Con qué cuentas para cocinar?</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {EQUIPMENT.map((e) => (
            <Opt key={e} on={!!l.equipment?.includes(e)} label={LIFESTYLE_LABEL[e]} onClick={() => set({ equipment: l.equipment?.includes(e) ? l.equipment.filter((x) => x !== e) : [...(l.equipment ?? []), e] })} />
          ))}
        </div>
        <p className="mt-3 text-[13px] text-ink-2">En tu trabajo hay…</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <Opt on={l.workFridge === true} label="Refrigerador" onClick={() => set({ workFridge: l.workFridge === true ? undefined : true })} />
          <Opt on={l.workMicrowave === true} label="Microondas" onClick={() => set({ workMicrowave: l.workMicrowave === true ? undefined : true })} />
          <Opt on={l.workFridge === false && l.workMicrowave === false} label="Ninguno" onClick={() => set({ workFridge: false, workMicrowave: false })} />
        </div>
      </Card>

      <Card className="mt-3">
        <p className="text-[15px] font-semibold">¿Para cuántas personas cocinas (contándote)?</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <Opt key={n} on={l.people === n} label={n === 6 ? "6 o más" : String(n)} onClick={() => set({ people: l.people === n ? undefined : n })} />
          ))}
        </div>
      </Card>

      <Card className="mt-3">
        <p className="text-[15px] font-semibold">Alimentos que sueles tener en casa</p>
        {!!l.pantry?.length && (
          <div className="mt-2 flex flex-wrap gap-2">
            {l.pantry.map((id) => (
              <button key={id} onClick={() => set({ pantry: l.pantry!.filter((x) => x !== id) })} className="inline-flex min-h-10 items-center gap-1 rounded-full bg-surface-2 px-3 text-[13px] font-semibold" aria-label={`Quitar ${NAME.get(id) ?? id}`}>
                {NAME.get(id) ?? id} <X className="size-3.5" />
              </button>
            ))}
          </div>
        )}
        <div className="mt-2 flex items-center gap-2 rounded-xl bg-surface-2 px-3">
          <Search className="size-4 text-ink-3" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar (ej. arroz, huevos)" aria-label="Buscar alimento de tu despensa" className="h-11 min-w-0 flex-1 bg-transparent text-[14px] outline-none" />
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          {results.map((f) => (
            <Opt key={f.id} on={!!l.pantry?.includes(f.id)} label={f.name} onClick={() => { set({ pantry: l.pantry?.includes(f.id) ? l.pantry.filter((x) => x !== f.id) : [...(l.pantry ?? []), f.id] }); setQ(""); }} />
          ))}
        </div>
      </Card>
      <p className="mt-4 px-1 text-[12px] leading-snug text-ink-3">
        Estas respuestas se usarán para ajustar el plan a tu rutina (tiempo de cocina, comidas fuera, presupuesto). No son datos clínicos y puedes
        borrarlas cuando quieras.
      </p>
      {lifestyle && Object.keys(lifestyle).length > 0 && (
        <button onClick={() => void setLifestyle({})} className="mt-2 h-11 px-1 text-[13px] font-semibold text-danger">
          Borrar mis respuestas
        </button>
      )}
    </main>
  );
}

function Opt({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} aria-pressed={on} className={cx("min-h-10 rounded-full border px-3 text-[13px] font-medium", on ? "border-accent-strong bg-accent text-accent-ink" : "border-line bg-surface")}>
      {label}
    </button>
  );
}
