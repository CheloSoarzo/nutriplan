"use client";

// Minutas del grupo: lista y generación. Se elige qué comidas se comparten y quiénes participan (por defecto y por
// día). Cada persona recibe su porción calculada con su propio perfil; nada llega a su minuta personal sin aceptar.
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Card, PageHeader, SectionTitle } from "@/components/ui";
import { Choice, ErrorNote } from "@/components/real-life";
import { useToday } from "@/components/use-today";
import { addDays } from "@/core/dates";
import { generateHhPlan, getHousehold, listHhPlans, SLOT_NAMES, type HhPlanSummary, type HouseholdView } from "@/components/household-client";

const SLOTS = ["desayuno", "almuerzo", "once", "cena"] as const;
const PERIODS = [
  ["dia", "Un día", 1],
  ["semana", "Semana", 7],
  ["quincena", "15 días", 15],
  ["mes", "Mes", 30],
] as const;
const PERIOD_TEXT: Record<string, string> = { dia: "Día", semana: "Semana", quincena: "15 días", mes: "Mes" };

export default function MinutasGrupo() {
  const router = useRouter();
  const today = useToday();
  const [hh, setHh] = useState<HouseholdView | null | undefined>(undefined);
  const [plans, setPlans] = useState<HhPlanSummary[]>([]);
  const [period, setPeriod] = useState<(typeof PERIODS)[number][0]>("semana");
  const [start, setStart] = useState(today);
  const [shared, setShared] = useState<Record<string, string[]>>({});
  const [byDay, setByDay] = useState<Record<string, string[]>>({});
  const [perDay, setPerDay] = useState(false);
  const [budget, setBudget] = useState<"bajo" | "medio" | "alto" | null>(null);
  const [usePantry, setUsePantry] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void (async () => {
      const [h, p] = await Promise.all([getHousehold(), listHhPlans()]);
      if (h.ok) {
        setHh(h.household);
        if (h.household) {
          const ids = h.household.members.filter((m) => m.consented).map((m) => m.userId);
          setShared({ almuerzo: ids, cena: ids });
        }
      } else {
        setHh(null);
        setError(h.error);
      }
      if (p.ok) setPlans(p.plans);
    })();
  }, []);
  useEffect(() => setStart(today), [today]);

  const days = PERIODS.find((p) => p[0] === period)![2];
  const dates = useMemo(() => Array.from({ length: days }, (_, i) => addDays(start, i)), [start, days]);
  const consenting = (hh?.members ?? []).filter((m) => m.consented);
  const toggle = (slot: string, id: string) =>
    setShared((s) => {
      const cur = s[slot] ?? [];
      return { ...s, [slot]: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id] };
    });
  const dayHas = (date: string, slot: string) => (byDay[date] ?? Object.keys(shared).filter((k) => (shared[k] ?? []).length)).includes(slot);
  const toggleDay = (date: string, slot: string) =>
    setByDay((b) => {
      const cur = b[date] ?? Object.keys(shared).filter((k) => (shared[k] ?? []).length);
      return { ...b, [date]: cur.includes(slot) ? cur.filter((x) => x !== slot) : [...cur, slot] };
    });

  const generate = async () => {
    setBusy(true);
    setError(null);
    setProblems([]);
    const def = Object.fromEntries(Object.entries(shared).filter(([, l]) => l.length));
    const daysConf = perDay ? Object.fromEntries(dates.filter((d) => byDay[d]).map((d) => [d, Object.fromEntries(byDay[d].filter((s) => def[s]).map((s) => [s, def[s]]))])) : undefined;
    const r = await generateHhPlan({ period, start, sharing: { default: def, ...(daysConf ? { days: daysConf } : {}) }, ...(budget ? { budget } : {}), usePantry });
    setBusy(false);
    if (!r.ok) {
      setError(r.error);
      setProblems(r.problems ?? []);
      return;
    }
    router.push(`/juntos/minuta/${r.plan.id}`);
  };

  if (hh === null)
    return (
      <main>
        <PageHeader title="Minuta del grupo" back="/juntos" />
        <p className="rounded-2xl bg-surface-2 p-3 text-[14px]">
          Primero crea un grupo o únete a uno en <Link href="/juntos" className="font-semibold text-accent-strong">Comamos juntos</Link>.
        </p>
      </main>
    );

  return (
    <main>
      <PageHeader title="Minuta del grupo" subtitle={hh?.name} back="/juntos" />
      {plans.length > 0 && (
        <>
          <SectionTitle>Minutas</SectionTitle>
          <div className="space-y-1.5">
            {plans.map((p) => (
              <Link key={p.id} href={`/juntos/minuta/${p.id}`} data-testid="minuta-grupo" className="flex items-center justify-between rounded-2xl border border-line bg-surface px-4 py-3 text-[14px]">
                <span className="font-semibold">
                  {PERIOD_TEXT[p.period] ?? p.period}: {p.start} → {p.end}
                </span>
                <span className="text-ink-3">v{p.version}</span>
              </Link>
            ))}
          </div>
        </>
      )}

      <SectionTitle>Nueva minuta compartida</SectionTitle>
      <Card className="space-y-3 py-3">
        <div className="grid grid-cols-4 gap-1">
          {PERIODS.map(([id, l]) => (
            <Choice key={id} on={period === id} onClick={() => setPeriod(id)} testId={`grupo-periodo-${id}`}>
              {l}
            </Choice>
          ))}
        </div>
        <label className="block text-[13px] text-ink-3">
          Desde
          <input type="date" value={start} min={today} max={addDays(today, 30)} onChange={(e) => setStart(e.target.value)} className="mt-1 h-11 w-full rounded-xl border border-line bg-surface px-3 text-[15px] text-ink" />
        </label>
        <div>
          <p className="mb-1 text-[13px] font-semibold text-ink-3">¿Qué comidas comparten y quiénes?</p>
          {consenting.length < 2 && <p className="mb-2 rounded-xl bg-surface-2 p-2 text-[12px] text-ink-2">Para porciones automáticas, cada persona debe autorizar el uso de su perfil en «Mi privacidad». Quien no lo autoriza sigue con su comida individual.</p>}
          <div className="space-y-2">
            {SLOTS.map((s) => (
              <div key={s} className="rounded-xl border border-line p-2" data-testid={`compartir-${s}`}>
                <p className="mb-1 text-[14px] font-semibold">{SLOT_NAMES[s]}</p>
                <div className="flex flex-wrap gap-1">
                  {consenting.map((m) => (
                    <Choice key={m.userId} on={(shared[s] ?? []).includes(m.userId)} onClick={() => toggle(s, m.userId)}>
                      {m.displayName}
                    </Choice>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
        {days > 1 && (
          <div>
            <Choice on={perDay} onClick={() => setPerDay(!perDay)} testId="config-por-dia">
              Configurar por día (ej.: el sábado almuerzan juntos)
            </Choice>
            {perDay && (
              <div className="mt-2 max-h-80 space-y-1 overflow-y-auto">
                {dates.map((d) => (
                  <div key={d} className="flex flex-wrap items-center gap-1 rounded-xl bg-surface-2 p-2 text-[13px]">
                    <span className="w-24 font-semibold">{d.slice(5)}</span>
                    {SLOTS.filter((s) => (shared[s] ?? []).length).map((s) => (
                      <Choice key={s} on={dayHas(d, s)} onClick={() => toggleDay(d, s)}>
                        {SLOT_NAMES[s]}
                      </Choice>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        <div>
          <p className="mb-1 text-[13px] font-semibold text-ink-3">Presupuesto (opcional)</p>
          <div className="grid grid-cols-3 gap-1">
            {(["bajo", "medio", "alto"] as const).map((b) => (
              <Choice key={b} on={budget === b} onClick={() => setBudget(budget === b ? null : b)}>
                {b === "bajo" ? "Económico" : b === "medio" ? "Medio" : "Sin apuro"}
              </Choice>
            ))}
          </div>
        </div>
        <Choice on={usePantry} onClick={() => setUsePantry(!usePantry)}>
          Aprovechar lo que hay en la despensa del grupo
        </Choice>
        <button data-testid="grupo-generar" disabled={busy || !Object.values(shared).some((l) => l.length)} onClick={generate} className="h-12 w-full rounded-xl bg-accent text-[15px] font-semibold text-accent-ink disabled:opacity-40">
          {busy ? "Armando…" : "Armar minuta del grupo"}
        </button>
        <p className="text-[12px] text-ink-3">Se calcula en el servidor, sin inteligencia artificial. Las alergias de cada persona nunca se pasan por alto.</p>
      </Card>
      {error && <ErrorNote>{error}</ErrorNote>}
      {problems.length > 0 && (
        <ul className="mt-2 list-disc space-y-1 pl-5 text-[13px] text-ink-2">
          {problems.slice(0, 6).map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
    </main>
  );
}
