"use client";

// Minuta del grupo (fase C4). Cada comida muestra quiénes participan, cómo se resuelve (mismo plato, base común
// con variantes o preparaciones separadas), TU porción, las porciones que otras personas autorizaron mostrar y el
// total para cocinar. Todo cambio se revisa antes de guardar y queda como propuesta: tu minuta personal cambia
// solo cuando aceptas.
import { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ChefHat, Download, Lock, ShoppingCart, Unlock, Users } from "lucide-react";
import { Card, Chip, PageHeader, SectionTitle, cx } from "@/components/ui";
import { Choice, ErrorNote, Saved } from "@/components/real-life";
import {
  applyHhOp,
  getHhPlan,
  getHousehold,
  HOUSEHOLD_CHANGED,
  hhMealPrep,
  hhOptions,
  MODE_TEXT,
  previewHhOp,
  respondHhPlan,
  type Distribution,
  type HhOp,
  type HhPlan,
  type HouseholdView,
  type MealView,
  type Preview,
  type SharedOption,
} from "@/components/household-client";
import type { PrepPlan } from "@/core/meal-prep";

type Sheet =
  | { kind: "cambiar" | "fun" | "rapido"; meal: MealView; options: SharedOption[] | null; max?: number }
  | { kind: "afuera" | "porcion" | "quienes"; meal: MealView }
  | null;

const RESP: Record<string, string> = { aceptada: "Aceptó", rechazada: "Rechazó", pendiente: "Pendiente", sin_cambios: "Sin cambios para su minuta" };

export default function MinutaGrupo({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [plan, setPlan] = useState<HhPlan | null>(null);
  const [hh, setHh] = useState<HouseholdView | null>(null);
  const [day, setDay] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [pending, setPending] = useState<{ body: HhOp; preview: Preview; problems: string[]; label: string } | null>(null);
  const [prep, setPrep] = useState<{ prep: PrepPlan; distribution: Distribution } | null>(null);
  const [place, setPlace] = useState("");
  const [factor, setFactor] = useState(1);
  const [who, setWho] = useState<string[]>([]);

  const load = useCallback(async () => {
    const [p, h] = await Promise.all([getHhPlan(id), getHousehold()]);
    if (p.ok) setPlan(p);
    else setError(p.error);
    if (h.ok) setHh(h.household);
  }, [id]);
  useEffect(() => {
    void load();
    window.addEventListener(HOUSEHOLD_CHANGED, load);
    return () => window.removeEventListener(HOUSEHOLD_CHANGED, load);
  }, [load]);

  if (!plan)
    return (
      <main>
        <PageHeader title="Minuta del grupo" back="/juntos/minuta" />
        {error ? <ErrorNote>{error}</ErrorNote> : <p className="text-[14px] text-ink-3">Cargando…</p>}
      </main>
    );

  const d = plan.days[Math.min(day, plan.days.length - 1)];
  const current = plan.shownVersion === plan.version;

  // Revisar antes de guardar: el servidor calcula el efecto sin escribir nada.
  const propose = async (body: Omit<HhOp, "baseVersion">, label: string) => {
    setBusy(true);
    setError(null);
    setMsg(null);
    const full = { ...body, baseVersion: plan.version } as HhOp;
    const r = await previewHhOp(id, full);
    setBusy(false);
    setSheet(null);
    if (!r.ok) {
      if (r.status === 409) void load();
      return setError(r.error);
    }
    setPending({ body: full, preview: r.preview, problems: r.problems, label });
  };
  const confirm = async () => {
    if (!pending) return;
    setBusy(true);
    const r = await applyHhOp(id, pending.body);
    setBusy(false);
    setPending(null);
    if (!r.ok) {
      if (r.status === 409) void load();
      return setError(r.error);
    }
    setPlan(r.plan);
    setMsg("Propuesta guardada. Cada persona afectada decide si la lleva a su minuta personal.");
  };
  const respond = async (decision: "aceptada" | "rechazada") => {
    setBusy(true);
    setError(null);
    const r = await respondHhPlan(id, plan.version, decision);
    setBusy(false);
    if (!r.ok) {
      if (r.status === 409) void load();
      return setError(r.error);
    }
    setPlan(r.plan);
    setMsg(
      decision === "aceptada"
        ? `Listo: ${r.applied} ${r.applied === 1 ? "comida quedó" : "comidas quedaron"} en tu minuta personal.${r.skipped.length ? ` ${r.skipped.length} no se cambiaron porque ya las registraste.` : ""}`
        : "Rechazaste la propuesta: tu minuta personal no cambia y quedas fuera de esas comidas compartidas.",
    );
  };
  const openOptions = async (kind: "cambiar" | "fun" | "rapido", meal: MealView, max?: number) => {
    setSheet({ kind, meal, options: null, max });
    const r = await hhOptions(id, meal.key, { fun: kind === "fun", ...(kind === "rapido" ? { maxActive: max ?? 15 } : {}) });
    if (!r.ok) {
      setSheet(null);
      return setError(r.error);
    }
    setSheet({ kind, meal, options: r.options, max });
  };

  const members = hh?.members.filter((m) => m.consented) ?? [];
  const pdf = (f: string, extra = "") => `/api/household/plans/${id}/pdf?formato=${f}${extra}`;

  return (
    <main>
      <PageHeader title="Minuta del grupo" subtitle={`${plan.start} → ${plan.end} · versión ${plan.shownVersion}`} back="/juntos/minuta" />
      {plan.versionStatus === "invalidada" && (
        <Card className="space-y-2 border-amber-500/40 py-3" data-testid="minuta-invalidada">
          <p className="text-[14px] font-semibold">Esta propuesta quedó sin efecto</p>
          <p className="text-[13px] text-ink-2">{plan.invalidReason ?? "Cambió una persona del grupo."} Recalculen las porciones con los perfiles actuales.</p>
          <button disabled={busy} onClick={() => void propose({ op: "refresh" }, "Recalcular porciones")} className="h-11 w-full rounded-xl bg-accent text-[14px] font-semibold text-accent-ink" data-testid="recalcular">
            Recalcular
          </button>
        </Card>
      )}
      {plan.needsMyResponse && (
        <Card className="space-y-2 border-accent py-3" data-testid="responder-propuesta">
          <p className="text-[15px] font-semibold">¿Llevas esta minuta a tu plan personal?</p>
          <p className="text-[13px] text-ink-2">{plan.reason}. Al aceptar, las comidas compartidas reemplazan esos momentos en tu minuta personal con TU porción. Lo que ya registraste en tu diario no cambia.</p>
          <div className="grid grid-cols-2 gap-2">
            <button data-testid="aceptar-propuesta" disabled={busy} onClick={() => void respond("aceptada")} className="h-11 rounded-xl bg-accent text-[14px] font-semibold text-accent-ink">
              Aceptar
            </button>
            <button data-testid="rechazar-propuesta" disabled={busy} onClick={() => void respond("rechazada")} className="h-11 rounded-xl border border-line text-[14px] font-semibold">
              Rechazar
            </button>
          </div>
        </Card>
      )}
      {error && <ErrorNote>{error}</ErrorNote>}
      {msg && <Saved>{msg}</Saved>}

      <div className="mt-2 flex flex-wrap gap-1" data-testid="respuestas">
        {plan.responses.map((r) => (
          <Chip key={r.userId} tone={r.state === "pendiente" ? "warn" : undefined}>
            {r.name}: {RESP[r.state]}
          </Chip>
        ))}
      </div>

      <div className="-mx-5 mt-3 flex gap-1 overflow-x-auto px-5 pb-1" role="tablist">
        {plan.days.map((x, i) => (
          <button key={x.date} role="tab" aria-selected={i === day} onClick={() => setDay(i)} className={cx("min-h-11 shrink-0 rounded-xl px-3 text-[13px] font-semibold", i === day ? "bg-ink text-bg" : "bg-surface-2 text-ink-2")}>
            {x.weekday.slice(0, 3)} {x.date.slice(8)}
          </button>
        ))}
      </div>

      {d.notices.map((n) => (
        <p key={n} className="mt-2 rounded-xl bg-surface-2 p-2 text-[12px] text-ink-2">
          {n}
        </p>
      ))}
      {d.meals.length === 0 && <p className="mt-3 rounded-2xl bg-surface-2 p-3 text-[14px]">Este día no tiene comidas compartidas: cada persona sigue su minuta personal.</p>}
      <div className="mt-2 space-y-3">
        {d.meals.map((m) => (
          <MealBlock
            key={m.key}
            m={m}
            locked={plan.lockedKeys.includes(m.key)}
            editable={current && plan.versionStatus === "vigente"}
            onSwap={() => void openOptions("cambiar", m)}
            onFun={() => void openOptions("fun", m)}
            onQuick={() => void openOptions("rapido", m, 15)}
            onOut={() => {
              setPlace("");
              setSheet({ kind: "afuera", meal: m });
            }}
            onPortion={() => {
              setFactor(1);
              setSheet({ kind: "porcion", meal: m });
            }}
            onWho={() => {
              setWho([...m.participants]);
              setSheet({ kind: "quienes", meal: m });
            }}
            onLock={(on) => void propose({ op: "lock", key: m.key, locked: on }, on ? "Bloquear comida" : "Desbloquear comida")}
          />
        ))}
      </div>
      {current && plan.versionStatus === "vigente" && d.meals.length > 0 && (
        <button disabled={busy} onClick={() => void propose({ op: "regenerate_day", date: d.date }, "Regenerar el día")} className="mt-3 h-11 w-full rounded-xl border border-line text-[14px] font-semibold" data-testid="regenerar-dia">
          Regenerar este día (respeta lo bloqueado)
        </button>
      )}

      <SectionTitle>Descargar</SectionTitle>
      <div className="grid grid-cols-2 gap-2 text-[13px] font-semibold">
        {[
          ["a", "Minuta detallada", ""],
          ["b", "Para el refrigerador", ""],
          ["c", "Lista de compras", ""],
          ["e", "Meal prep", ""],
          ["a", "Detallada en B/N", "&bn=1"],
          ["d", "Compacta", ""],
        ].map(([f, l, x]) => (
          <a key={l} href={pdf(f, x)} target="_blank" rel="noopener" data-testid={`pdf-grupo-${f}${x ? "-bn" : ""}`} className="flex min-h-11 items-center gap-2 rounded-xl border border-line bg-surface px-3">
            <Download className="size-4 shrink-0" /> {l}
          </a>
        ))}
      </div>
      <p className="mt-1 px-1 text-[12px] text-ink-3">Los PDF no incluyen peso, objetivos ni información clínica. Las porciones de otras personas aparecen solo si lo autorizaron.</p>

      <div className="mt-3 grid grid-cols-2 gap-2">
        <Link href={`/juntos/compras?plan=${id}`} className="flex items-center gap-2 rounded-2xl border border-line bg-surface px-3 py-3 text-[14px] font-semibold">
          <ShoppingCart className="size-4" /> Compras del grupo
        </Link>
        <button
          data-testid="meal-prep-grupo"
          onClick={async () => {
            const r = await hhMealPrep(id, {});
            if (r.ok) setPrep(r);
            else setError(r.error);
          }}
          className="flex items-center gap-2 rounded-2xl border border-line bg-surface px-3 py-3 text-[14px] font-semibold"
        >
          <ChefHat className="size-4" /> Meal prep
        </button>
      </div>
      {prep && <PrepView prep={prep.prep} distribution={prep.distribution} />}

      <SectionTitle>Versiones</SectionTitle>
      <Card className="divide-y divide-line p-0">
        {plan.versions.slice(0, 8).map((v) => (
          <div key={v.version} className="flex items-center gap-2 px-4 py-2 text-[13px]">
            <span className="min-w-0 flex-1">
              <span className="font-semibold">v{v.version}</span> {v.reason}
              {v.status === "invalidada" && <span className="text-ink-3"> (sin efecto)</span>}
            </span>
            {v.version !== plan.version && (
              <button disabled={busy} onClick={() => void propose({ op: "restore", version: v.version }, `Restaurar versión ${v.version}`)} className="h-11 px-2 font-semibold text-accent-strong">
                Restaurar
              </button>
            )}
          </div>
        ))}
      </Card>
      <p className="mt-3 px-1 text-[12px] text-ink-3">{plan.privacy}</p>

      {sheet && (
        <BottomSheet title={sheetTitle(sheet)} onClose={() => setSheet(null)}>
          {(sheet.kind === "cambiar" || sheet.kind === "fun" || sheet.kind === "rapido") && (
            <>
              {sheet.kind === "rapido" && (
                <div className="mb-2 grid grid-cols-3 gap-1">
                  {[
                    [0, "No cocinamos"],
                    [10, "10 min"],
                    [15, "15 min"],
                  ].map(([n, l]) => (
                    <Choice key={l} on={sheet.max === n} onClick={() => void openOptions("rapido", sheet.meal, n as number)}>
                      {l}
                    </Choice>
                  ))}
                </div>
              )}
              {sheet.kind === "fun" && <p className="mb-2 text-[13px] text-ink-2">Un gusto para disfrutar juntos, con porción individual y sin compensar después. Nadie está obligado a participar.</p>}
              {!sheet.options && <p className="text-[14px] text-ink-3">Buscando opciones compatibles con todas las personas…</p>}
              {sheet.options?.length === 0 && <p className="text-[14px]">No hay opciones compatibles con todas las personas de esta comida. Prueben excluir a alguien o preparaciones separadas.</p>}
              <div className="space-y-1.5">
                {sheet.options?.map((o) => (
                  <button
                    key={o.recipeId}
                    data-testid="opcion-grupo"
                    onClick={() =>
                      void propose(
                        sheet.kind === "rapido"
                          ? { op: "quick", key: sheet.meal.key, recipeId: o.recipeId, maxActive: sheet.max ?? 15 }
                          : { op: sheet.kind === "fun" ? "fun" : "swap_meal", key: sheet.meal.key, recipeId: o.recipeId },
                        o.title,
                      )
                    }
                    className="flex min-h-11 w-full items-center justify-between rounded-xl border border-line bg-surface px-3 py-2 text-left text-[14px]"
                  >
                    <span className="min-w-0 font-semibold">{o.title}</span>
                    <span className="shrink-0 text-[12px] text-ink-3">{o.activeMinutes} min activos</span>
                  </button>
                ))}
              </div>
            </>
          )}
          {sheet.kind === "afuera" && (
            <>
              <input data-testid="afuera-lugar" value={place} onChange={(e) => setPlace(e.target.value)} maxLength={40} placeholder="Ej.: sushi, completos, casa de la abuela" className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-[15px]" />
              <p className="mt-2 text-[12px] text-ink-3">No se compra nada para esa comida. Cada persona registra lo que comió en su diario.</p>
              <button disabled={!place.trim()} onClick={() => void propose({ op: "eat_out", key: sheet.meal.key, place }, `Comer afuera: ${place}`)} className="mt-2 h-11 w-full rounded-xl bg-accent text-[14px] font-semibold text-accent-ink disabled:opacity-40" data-testid="afuera-revisar">
                Revisar cambio
              </button>
            </>
          )}
          {sheet.kind === "porcion" && (
            <>
              <p className="text-[13px] text-ink-2">Ajusta solo TU porción. La de las demás personas no cambia.</p>
              <input type="range" min={50} max={150} step={5} value={Math.round(factor * 100)} onChange={(e) => setFactor(Number(e.target.value) / 100)} className="mt-3 w-full" aria-label="Porción" />
              <p className="text-center text-[22px] font-semibold">{Math.round(factor * 100)} %</p>
              <button onClick={() => void propose({ op: "portion", key: sheet.meal.key, factor }, "Ajustar mi porción")} className="mt-2 h-11 w-full rounded-xl bg-accent text-[14px] font-semibold text-accent-ink">
                Revisar cambio
              </button>
            </>
          )}
          {sheet.kind === "quienes" && (
            <>
              <div className="flex flex-wrap gap-1">
                {members.map((m) => (
                  <Choice key={m.userId} on={who.includes(m.userId)} onClick={() => setWho(who.includes(m.userId) ? who.filter((x) => x !== m.userId) : [...who, m.userId])}>
                    {m.displayName}
                  </Choice>
                ))}
              </div>
              <button disabled={!who.length} onClick={() => void propose({ op: "participants", key: sheet.meal.key, participants: who }, "Cambiar quiénes comen")} className="mt-3 h-11 w-full rounded-xl bg-accent text-[14px] font-semibold text-accent-ink disabled:opacity-40">
                Revisar cambio
              </button>
            </>
          )}
        </BottomSheet>
      )}

      {pending && (
        <BottomSheet title="Revisa el cambio" onClose={() => setPending(null)}>
          <p className="text-[14px] font-semibold">{pending.label}</p>
          {pending.preview.changes.length === 0 ? (
            <p className="mt-1 text-[13px] text-ink-2">No cambia ninguna comida.</p>
          ) : (
            <ul className="mt-1 list-disc space-y-1 pl-5 text-[13px] text-ink-2" data-testid="efecto-grupo">
              {pending.preview.changes.slice(0, 12).map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          )}
          {pending.problems.slice(0, 3).map((p) => (
            <p key={p} className="mt-1 text-[12px] text-ink-3">
              {p}
            </p>
          ))}
          <p className="mt-2 text-[12px] text-ink-3">{pending.preview.note}</p>
          <button data-testid="confirmar-cambio-grupo" disabled={busy} onClick={() => void confirm()} className="mt-3 h-11 w-full rounded-xl bg-accent text-[14px] font-semibold text-accent-ink">
            Guardar propuesta
          </button>
        </BottomSheet>
      )}
    </main>
  );
}

function sheetTitle(s: NonNullable<Sheet>) {
  return { cambiar: "Cambiar el plato", fun: "Momento FUN juntos", rapido: "No tenemos tiempo", afuera: "Comemos afuera", porcion: "Mi porción", quienes: "¿Quiénes comen?" }[s.kind];
}

function MealBlock({
  m,
  locked,
  editable,
  onSwap,
  onFun,
  onQuick,
  onOut,
  onPortion,
  onWho,
  onLock,
}: {
  m: MealView;
  locked: boolean;
  editable: boolean;
  onSwap: () => void;
  onFun: () => void;
  onQuick: () => void;
  onOut: () => void;
  onPortion: () => void;
  onWho: () => void;
  onLock: (on: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Card className="py-3" data-testid="comida-grupo">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-[12px] font-semibold uppercase tracking-wide text-ink-3">
            {m.label} · {m.time}
          </p>
          <p className="text-[16px] font-semibold leading-snug">{m.title}</p>
        </div>
        {locked && (
          <Chip>
            <Lock className="size-3" /> Bloqueada
          </Chip>
        )}
      </div>
      <div className="mt-1 flex flex-wrap gap-1">
        <Chip tone={m.mode === "sin_opcion" ? "warn" : undefined}>{MODE_TEXT[m.mode]}</Chip>
        {m.fun && <Chip tone="accent">Momento FUN</Chip>}
        <Chip>
          <Users className="size-3" /> {m.participantNames.join(", ")}
        </Chip>
      </div>
      {m.excludedNames.length > 0 && <p className="mt-1 text-[12px] text-ink-3">{m.excludedNames.join(", ")}: comida individual en este momento.</p>}
      {m.notice && <p className="mt-1 text-[12px] text-ink-2">{m.notice}</p>}
      {m.variantsView.length > 0 && (
        <ul className="mt-1 text-[13px] text-ink-2">
          {m.variantsView.map((v) => (
            <li key={v.name + v.text}>
              {v.name}: {v.text}
            </li>
          ))}
        </ul>
      )}
      {m.separate.length > 0 && <p className="mt-1 text-[13px] text-ink-2">Preparaciones separadas: {[...new Set(m.separate.map((s) => s.title))].join(" · ")}</p>}

      {m.mine && (
        <div className="mt-2 rounded-xl bg-accent/10 p-2" data-testid="mi-porcion">
          <p className="text-[12px] font-semibold">Tu porción · {Math.round(m.mine.totals.kcal)} kcal</p>
          <ul className="text-[13px]">
            {m.mine.items.map((i) => (
              <li key={i.foodId}>
                {i.name}: {i.measure ? `${i.measure} (${i.grams} ${i.basis === "ml" ? "ml" : "g"})` : `${i.grams} ${i.basis === "ml" ? "ml" : "g"}`}
              </li>
            ))}
          </ul>
        </div>
      )}
      {m.others.map((o) => (
        <div key={o.name} className="mt-1 rounded-xl bg-surface-2 p-2 text-[13px]" data-testid="porcion-otra">
          <p className="text-[12px] font-semibold">
            {o.name} · {o.kcal} kcal
          </p>
          {o.items.map((i) => `${i.name} ${i.grams} g`).join(", ")}
        </div>
      ))}
      {m.hiddenPortions > 0 && <p className="mt-1 text-[12px] text-ink-3">{m.hiddenPortions === 1 ? "1 porción es privada" : `${m.hiddenPortions} porciones son privadas`}.</p>}

      {m.totals.length > 0 && (
        <button onClick={() => setOpen(!open)} className="mt-2 min-h-11 text-[13px] font-semibold text-accent-strong" aria-expanded={open}>
          {open ? "Ocultar" : "Ver"} total para cocinar ({m.servings} {m.servings === 1 ? "porción" : "porciones"})
        </button>
      )}
      {open && (
        <div className="text-[13px] text-ink-2">
          <ul>
            {m.totals.map((t) => (
              <li key={t.foodId}>
                {t.name}: {t.grams} {t.basis === "ml" ? "ml" : "g"} (peso comestible{t.state ? `, ${t.state}` : ""})
              </li>
            ))}
          </ul>
          {m.instructions.length > 0 && (
            <ol className="mt-1 list-decimal pl-5">
              {m.instructions.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
          )}
          {m.safety.map((s) => (
            <p key={s} className="mt-1 text-[12px] text-ink-3">
              {s}
            </p>
          ))}
          <p className="mt-1 text-[12px] text-ink-3">Cocinar en la misma cocina no elimina el riesgo de contaminación cruzada: si alguien tiene alergia, separen utensilios y superficies.</p>
        </div>
      )}

      {editable && m.mode !== "sin_opcion" && (
        <div className="mt-2 grid grid-cols-3 gap-1 text-[12px] font-semibold">
          {!locked && (
            <>
              <button onClick={onSwap} data-testid="grupo-cambiar" className="min-h-11 rounded-xl bg-surface-2 px-2">
                Cambiar
              </button>
              <button onClick={onFun} className="min-h-11 rounded-xl bg-surface-2 px-2">
                FUN
              </button>
              <button onClick={onQuick} className="min-h-11 rounded-xl bg-surface-2 px-2">
                Sin tiempo
              </button>
              <button onClick={onOut} data-testid="grupo-afuera" className="min-h-11 rounded-xl bg-surface-2 px-2">
                Afuera
              </button>
              <button onClick={onWho} className="min-h-11 rounded-xl bg-surface-2 px-2">
                Quiénes
              </button>
            </>
          )}
          {m.mine && (
            <button onClick={onPortion} data-testid="grupo-porcion" className="min-h-11 rounded-xl bg-surface-2 px-2">
              Mi porción
            </button>
          )}
          <button onClick={() => onLock(!locked)} className="min-h-11 rounded-xl bg-surface-2 px-2">
            {locked ? (
              <>
                <Unlock className="mr-1 inline size-3" />
                Desbloquear
              </>
            ) : (
              <>
                <Lock className="mr-1 inline size-3" />
                Bloquear
              </>
            )}
          </button>
        </div>
      )}
    </Card>
  );
}

function PrepView({ prep, distribution }: { prep: PrepPlan; distribution: Distribution }) {
  return (
    <Card className="mt-3 space-y-2 py-3" data-testid="meal-prep-resultado">
      <p className="text-[15px] font-semibold">Meal prep del grupo</p>
      {prep.sessions.map((s) => (
        <div key={s.date} className="text-[13px]">
          <p className="font-semibold">
            {s.date} · {s.minutes} min · {s.preparations.length} {s.preparations.length === 1 ? "preparación" : "preparaciones"}
          </p>
          <ul className="list-disc pl-5 text-ink-2">
            {s.preparations.map((p) => (
              <li key={p.recipeId + p.title}>
                {p.title} ({p.portions} porciones)
              </li>
            ))}
          </ul>
        </div>
      ))}
      <p className="text-[13px] font-semibold">Reparto</p>
      <ul className="text-[12px] text-ink-2">
        {distribution.slice(0, 20).map((x) => (
          <li key={x.date + x.label}>
            {x.date} {x.label}: {x.title} → {x.people.join(", ")}
            {x.hidden ? ` (${x.hidden} porción privada)` : ""}
          </li>
        ))}
      </ul>
      <p className="text-[12px] text-ink-3">Los tiempos de conservación siguen las mismas referencias de seguridad de tu meal prep individual; cocinar para más personas no los alarga.</p>
    </Card>
  );
}

function BottomSheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[85dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-bg px-5 pb-[calc(env(safe-area-inset-bottom)+20px)] pt-4"
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-[18px] font-semibold">{title}</h2>
          <button onClick={onClose} className="h-11 px-2 text-[14px] font-semibold text-ink-2">
            Cerrar
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
