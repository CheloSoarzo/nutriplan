"use client";

// Generador de minutas (fase C2). Todo lo calcula el servidor sin IA; aquí solo se eligen las opciones.
// Lo no elegido se completa con el estilo de vida de la persona (Ajustes → Estilo de vida), nunca se inventa.
import { Suspense, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button, Card, PageHeader, SectionTitle, cx } from "@/components/ui";
import { usePrototype } from "@/components/prototype-provider";
import { useToday } from "@/components/use-today";
import { generatePlan, newKey } from "@/components/plan-client";
import { addDays } from "@/core/dates";
import { DEFAULT_TIMES, type Moment } from "@/core/planner";
import { shortDate } from "@/lib/format";
import { TimeInput24 } from "@/components/time-input";
import { FoodSearchField } from "@/components/food-search-field";

const PERIODS = [
  ["dia", "Un día"],
  ["semana", "Semana"],
  ["quincena", "15 días"],
  ["mes", "Mes (4 semanas)"],
] as const;
const PRESETS: { id: string; label: string; slots: Moment[] }[] = [
  { id: "dac", label: "Desayuno, almuerzo y cena", slots: ["desayuno", "almuerzo", "cena"] },
  { id: "dao", label: "Desayuno, almuerzo y once", slots: ["desayuno", "almuerzo", "once"] },
  { id: "daoc", label: "Desayuno, almuerzo, once y cena", slots: ["desayuno", "almuerzo", "once", "cena"] },
  { id: "5", label: "Con colación (5 comidas)", slots: ["desayuno", "colacion", "almuerzo", "once", "cena"] },
];
const LABEL: Record<Moment, string> = { desayuno: "Desayuno", colacion: "Colación", almuerzo: "Almuerzo", once: "Once", cena: "Cena" };
const COOK = [
  [0, "No cocino"],
  [15, "Hasta 15 min"],
  [30, "Hasta 30 min"],
  [60, "Hasta 1 hora"],
  [null, "Sin límite"],
] as const;
const COOK_FROM: Record<string, number | null> = { nada: 0, "15": 15, "30": 30, "60": 60, mas: null };
const INGREDIENTS: [string, string][] = [
  ["lentejas_cocidas", "Lentejas"],
  ["porotos_cocidos", "Porotos"],
  ["garbanzos_cocidos", "Garbanzos"],
  ["pollo", "Pollo"],
  ["tilapia_cocida", "Pescado"],
  ["jurel_conserva", "Jurel"],
  ["huevo", "Huevos"],
  ["arroz", "Arroz"],
  ["papa", "Papas"],
  ["zapallo_cocido", "Zapallo"],
  ["palta", "Palta"],
  ["tofu_firme", "Tofu"],
];

const WEEKDAY = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];

function nextMonday(today: string) {
  const d = new Date(`${today}T12:00:00Z`).getUTCDay();
  return addDays(today, d === 1 ? 0 : (8 - d) % 7);
}

export default function Generar() {
  return (
    <Suspense>
      <Generador />
    </Suspense>
  );
}

/** El asistente puede abrir esta pantalla con ?periodo=semana&inicio=AAAA-MM-DD; la persona revisa y confirma. */
function Generador() {
  const TODAY = useToday();
  const router = useRouter();
  const q = useSearchParams();
  const qPeriod = PERIODS.find((p) => p[0] === q.get("periodo"))?.[0];
  const qStart = /^\d{4}-\d{2}-\d{2}$/.test(q.get("inicio") ?? "") && q.get("inicio")! >= TODAY ? q.get("inicio")! : null;
  const { lifestyle, planBlocked, targets } = usePrototype();
  const [period, setPeriod] = useState<(typeof PERIODS)[number][0]>(qPeriod ?? "semana");
  const [start, setStart] = useState(() => qStart ?? nextMonday(TODAY));
  const initialPreset = lifestyle?.meals === "3" || lifestyle?.meals === "2" ? "dac" : lifestyle?.meals === "5" || lifestyle?.meals === "6" ? "5" : "daoc";
  const [slots, setSlots] = useState<Moment[]>(PRESETS.find((p) => p.id === initialPreset)!.slots);
  const [times, setTimes] = useState<Record<Moment, string>>(() => ({ ...DEFAULT_TIMES, ...(lifestyle?.times ?? {}) }) as Record<Moment, string>);
  const [variety, setVariety] = useState<"poca" | "media" | "mucha">(lifestyle?.variety ?? "media");
  const [cook, setCook] = useState<number | null>(lifestyle?.cookTime ? COOK_FROM[lifestyle.cookTime] : null);
  const [include, setInclude] = useState<string[]>([]);
  const [extraNames, setExtraNames] = useState<Record<string, string>>({});
  const [share, setShare] = useState<"almuerzo" | "parejo">("almuerzo");
  const [reuse, setReuse] = useState(false);
  const [usePantry, setUsePantry] = useState(false);
  const [useLeftovers, setUseLeftovers] = useState(false);
  const [budget, setBudget] = useState<"" | "bajo" | "medio" | "alto">("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ text: string; problems?: string[] } | null>(null);
  const key = useMemo(() => newKey("gen"), []);
  const startOptions = [...(qStart ? [qStart] : []), TODAY, addDays(TODAY, 1), nextMonday(TODAY), addDays(nextMonday(TODAY), 7)].filter((d, i, a) => a.indexOf(d) === i);

  const toggleSlot = (m: Moment) => setSlots((s) => (s.includes(m) ? s.filter((x) => x !== m) : [...s, m].sort((a, b) => Object.keys(LABEL).indexOf(a) - Object.keys(LABEL).indexOf(b))));

  const go = async () => {
    setBusy(true);
    setError(null);
    const r = await generatePlan({ period, start, slots: slots.map((s) => ({ slot: s, time: times[s] })), variety, cookMinutes: cook, include, idempotencyKey: key, share, reuse, usePantry, useLeftovers, ...(budget ? { budget } : {}) });
    setBusy(false);
    if (!r.ok) return setError({ text: r.error, problems: r.problems });
    router.push(`/plan?dia=${r.plan.start}&nueva=1`);
  };

  if (planBlocked)
    return (
      <main>
        <PageHeader title="Generar minuta" back="/plan" />
        <Card className="text-[14px] text-ink-2">Con lo que nos contaste de tu salud no generamos minutas automáticas. Conversa tu alimentación con un profesional.</Card>
      </main>
    );

  return (
    <main>
      <PageHeader title="Generar minuta" subtitle="Sin IA: el motor elige recetas y ajusta porciones a tus objetivos" back="/plan" />
      {!targets && <Card className="mb-3 text-[14px] text-ink-2">Completa tu perfil (edad, estatura, peso y objetivo) para calcular tu minuta.</Card>}

      <SectionTitle>Período</SectionTitle>
      <Chips options={PERIODS.map(([v, l]) => [v, l])} value={period} onChange={(v) => setPeriod(v as typeof period)} />
      <SectionTitle>Empieza</SectionTitle>
      <Chips options={startOptions.map((d) => [d, d === TODAY ? "Hoy" : d === addDays(TODAY, 1) ? "Mañana" : `${WEEKDAY[new Date(`${d}T12:00:00Z`).getUTCDay()]} ${shortDate(d)}`])} value={start} onChange={setStart} />

      <SectionTitle>Comidas del día</SectionTitle>
      <div className="grid gap-2">
        {PRESETS.map((p) => (
          <button key={p.id} onClick={() => setSlots(p.slots)} className={cx("rounded-xl border px-3 py-2.5 text-left text-[14px]", p.slots.join() === slots.join() ? "border-accent bg-accent/10 font-semibold" : "border-line bg-surface")}>
            {p.label}
          </button>
        ))}
      </div>
      <Card className="mt-2 divide-y divide-line p-0">
        {(Object.keys(LABEL) as Moment[]).map((m) => (
          <div key={m} className="flex items-center justify-between gap-2 px-4 py-2">
            <label className="flex items-center gap-2 text-[14px]">
              <input type="checkbox" checked={slots.includes(m)} onChange={() => toggleSlot(m)} className="size-4 accent-[var(--color-accent)]" /> {LABEL[m]}
            </label>
            <span className={slots.includes(m) ? "" : "pointer-events-none opacity-40"} aria-disabled={!slots.includes(m)}>
              <TimeInput24 value={times[m]} onChange={(v) => setTimes({ ...times, [m]: v })} label={`Hora de ${LABEL[m].toLowerCase()}`} />
            </span>
          </div>
        ))}
      </Card>
      <p className="mt-1 px-1 text-[12px] text-ink-3">Si trabajas por turnos, pon tus horarios reales. Los días con entrenamiento suman una colación de recuperación cuando hace falta.</p>

      <SectionTitle>Tiempo para cocinar (por preparación)</SectionTitle>
      <Chips options={COOK.map(([v, l]) => [String(v), l])} value={String(cook)} onChange={(v) => setCook(v === "null" ? null : Number(v))} />
      <SectionTitle>Variedad</SectionTitle>
      <Chips options={[["poca", "Repetir está bien"], ["media", "Media"], ["mucha", "Mucha"]]} value={variety} onChange={(v) => setVariety(v as typeof variety)} />
      <SectionTitle>Quiero usar (opcional)</SectionTitle>
      <div className="flex flex-wrap gap-2">
        {INGREDIENTS.map(([id, l]) => (
          <button key={id} onClick={() => setInclude((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id].slice(0, 10)))} aria-pressed={include.includes(id)} className={cx("h-9 rounded-full border px-3 text-[13px]", include.includes(id) ? "border-accent bg-accent/10 font-semibold" : "border-line bg-surface")}>
            {l}
          </button>
        ))}
        {include.filter((id) => !INGREDIENTS.some(([x]) => x === id)).map((id) => (
          <button key={id} onClick={() => setInclude((x) => x.filter((y) => y !== id))} aria-pressed className="h-9 rounded-full border border-accent bg-accent/10 px-3 text-[13px] font-semibold">
            {extraNames[id] ?? id} ✕
          </button>
        ))}
      </div>
      <div className="mt-2">
        <FoodSearchField
          label="Otro ingrediente del catálogo"
          value={null}
          testId="generar-ingrediente"
          onPick={(f) => {
            if (!f) return;
            setExtraNames((n) => ({ ...n, [f.id]: f.name }));
            setInclude((x) => (x.includes(f.id) ? x : [...x, f.id].slice(0, 20)));
          }}
        />
      </div>

      <SectionTitle>Cómo repartir la energía</SectionTitle>
      <Chips options={[["almuerzo", "Almuerzo principal"], ["parejo", "Parejo en el día"]]} value={share} onChange={(v) => setShare(v as typeof share)} />
      <p className="mt-1 px-1 text-[12px] text-ink-3">Es una forma de organizar el día, no una regla: cada comida se ajusta dentro de rangos amplios.</p>

      <SectionTitle>Presupuesto de esta minuta</SectionTitle>
      <Chips options={[["", "Según mi perfil"], ["bajo", "Económica"], ["medio", "Media"], ["alto", "Sin límite"]]} value={budget} onChange={(v) => setBudget(v as typeof budget)} />

      <SectionTitle>Aprovechar</SectionTitle>
      <div className="space-y-1">
        <label className="flex min-h-11 items-center gap-2 text-[14px]">
          <input type="checkbox" checked={usePantry} onChange={(e) => setUsePantry(e.target.checked)} className="size-5" /> Usar lo que tengo en mi despensa
        </label>
        <label className="flex min-h-11 items-center gap-2 text-[14px]">
          <input type="checkbox" checked={reuse} onChange={(e) => setReuse(e.target.checked)} className="size-5" /> Aprovechar mejor mis compras (ingredientes compartidos, sin repetir platos)
        </label>
        <label className="flex min-h-11 items-center gap-2 text-[14px]">
          <input type="checkbox" checked={useLeftovers} onChange={(e) => setUseLeftovers(e.target.checked)} className="size-5" /> Incluir mis sobras (solo dentro del plazo de conservación)
        </label>
      </div>
      <p className="mt-3 px-1 text-[12px] text-ink-3">Usamos tus alergias, intolerancias, gustos y equipamiento de Ajustes. Las alergias son estrictas: nada con información incompleta de alérgenos entra a tu minuta.</p>

      {error && (
        <Card className="mt-3 text-[14px]" data-testid="error-generar">
          <p className="font-semibold text-danger">{error.text}</p>
          {error.problems?.map((p) => (
            <p key={p} className="mt-1 text-ink-2">
              {p}
            </p>
          ))}
        </Card>
      )}
      <Button className="mt-5 w-full" onClick={go} disabled={busy || slots.length < 2 || !targets}>
        {busy && <Loader2 className="size-4 animate-spin" />} Generar minuta
      </Button>
      {slots.length < 2 && <p className="mt-2 text-center text-[13px] text-ink-3">Elige al menos dos comidas al día.</p>}
    </main>
  );
}

function Chips({ options, value, onChange }: { options: readonly (readonly [string, string])[]; value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup">
      {options.map(([v, l]) => (
        <button key={v} role="radio" aria-checked={v === value} onClick={() => onChange(v)} className={cx("h-10 rounded-full border px-3.5 text-[14px]", v === value ? "border-accent bg-accent/10 font-semibold" : "border-line bg-surface")}>
          {l}
        </button>
      ))}
    </div>
  );
}
