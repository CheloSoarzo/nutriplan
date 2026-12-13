"use client";
// Confirmación editable del registro (fase B): manual, texto, plan, asistente y foto llegan aquí.
// Nada se guarda sin que la persona confirme, y el éxito se muestra solo cuando el servidor confirma la escritura.
// Los valores nutricionales definitivos los calcula el servidor; aquí se ve una vista previa con el mismo cálculo.
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AlertCircle, AlertTriangle, Check, Heart, Loader2, Minus, Plus, Search, Star, Trash2 } from "lucide-react";
import { useToday } from "@/components/use-today";
import { useDay, usePrototype } from "@/components/prototype-provider";
import { Button, Card, Chip, MacroInline, PageHeader, cx } from "@/components/ui";
import { localParser } from "@/adapters/ai";
import { formatNumber } from "@/core/nutrition";
import { gramsFor, itemNutrients, slotForTime, slotFromPlan, sumNutrients, SLOT_LABEL, SLOTS, type FoodData, type Slot, type Unit } from "@/core/meal-log";
import { localTime } from "@/core/dates";
import {
  addFavoriteFood,
  addFavoriteMeal,
  createFood,
  foodCards,
  getFavorite,
  getMeal,
  listFavorites,
  newKey,
  rememberSearch,
  removeFavoriteFood,
  saveMeal,
  searchFoods,
  updateMeal,
  type DaySummary,
  type FoodCardView,
  type MealView,
} from "@/components/diary-client";
import { CATEGORY_LABEL } from "@/components/food-preferences";
import { DemoResult } from "./demo-result";
import { setUnitWeight } from "@/components/plan-client";

/** pending: referencia que el servidor todavía no entrega (la ficha llega con /api/foods?refs=). */
type Row = { key: string; label: string; food: FoodData | null; quantity: number; unit: Unit; grams?: number; count?: number; pending?: string; fixedUnit?: boolean };
type Origin = "manual" | "texto" | "plan" | "asistente" | "foto";

let seq = 0;
const k = () => `r${++seq}`;

/** Una porción contable («1 unidad mediana», «1 marraqueta») se registra en unidades; una medida («1 taza») en porciones. */
const countable = (name: string | null | undefined) =>
  !!name && (name === "unidad" || !/(taza|cuchar|vaso|porci|\bg\b|\bml\b|onza|trozo|rebanada|l[aá]mina|pizca|pu[nñ]ado|cubo|lata|frasco|plato)/i.test(name));
const portionUnit = (f: FoodData): Unit => (countable(f.portionName) ? "unidad" : "porcion");

/** Fila editable a partir de un alimento y gramos (o una porción si se contó «dos huevos»). */
function rowFor(label: string, food: FoodData | null, grams?: number, count?: number): Row {
  // «dos sopaipillas» sin gramos: se usa la porción del alimento. Con gramos explícitos se respetan.
  if (food && count && food.portionGrams && (grams === undefined || grams === Math.round(food.portionGrams * count)))
    return { key: k(), label, food, quantity: count, unit: portionUnit(food) };
  return { key: k(), label, food, quantity: grams ?? food?.portionGrams ?? 100, unit: food?.basis ?? "g", grams };
}

/** Fila que espera la ficha del servidor. */
const pendingRow = (label: string, ref: string, grams?: number, count?: number): Row => ({ key: k(), label, food: null, quantity: grams ?? 1, unit: "g", grams, count, pending: ref });

/** Fila con la ficha ya resuelta. */
function resolveRow(r: Row, card: FoodData | undefined): Row {
  if (!card) return { ...r, pending: undefined, food: null };
  if (r.fixedUnit) return { ...r, pending: undefined, food: card, label: card.name };
  return { ...rowFor(card.name, card, r.grams, r.count), key: r.key };
}

function decodeProposal(b64: string) {
  try {
    const json = decodeURIComponent(escape(atob(b64.replace(/-/g, "+").replace(/_/g, "/"))));
    return JSON.parse(json) as { date?: string; slot?: string; origin?: Origin; items?: { ref?: string; label: string; grams?: number }[] };
  } catch {
    return null;
  }
}

export function Result({ demo }: { demo: boolean }) {
  const params = useSearchParams();
  const asked = params.get("origen");
  // Lectura simulada de foto o voz: solo en demostración y nunca llega al diario.
  if (demo && (asked === "foto" || asked === "voz")) return <DemoResult demo />;
  return <MealEditor />;
}

function MealEditor() {
  const params = useSearchParams();
  const today = useToday();
  const editId = params.get("editar");
  const favoriteId = params.get("favorito");
  const copyId = params.get("copiar");
  const planId = params.get("plan");
  const proposal = useMemo(() => (params.get("propuesta") ? decodeProposal(params.get("propuesta")!) : null), [params]);
  const asked = params.get("origen");
  const origin: Origin = editId || favoriteId || copyId ? "manual" : planId ? "plan" : proposal ? (proposal.origin === "foto" ? "foto" : "asistente") : asked === "texto" ? "texto" : "manual";
  const [date, setDate] = useState(params.get("fecha") ?? proposal?.date ?? today);
  const planDay = useDay(date);
  const plan = planId ? planDay.meals.find((m) => m.id === planId) : undefined;
  const initialSlot = (SLOTS as readonly string[]).includes(params.get("momento") ?? "")
    ? (params.get("momento") as Slot)
    : plan
      ? slotFromPlan(plan.slot)
      : (SLOTS as readonly string[]).includes(proposal?.slot ?? "")
        ? (proposal!.slot as Slot)
        : slotForTime(localTime());
  const [slot, setSlot] = useState<Slot>(initialSlot);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [editing, setEditing] = useState<MealView | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<MealView | null>(null);
  const [saved, setSaved] = useState<{ meal: MealView; day: DaySummary | null; duplicate: boolean } | null>(null);
  const key = useRef(newKey(planId ? `plan:${date}` : "m"));
  const loaded = useRef(false);

  // Carga inicial de las filas según el origen.
  useEffect(() => {
    if (loaded.current) return;
    if (editId) {
      loaded.current = true;
      void getMeal(editId).then((r) => {
        if (!r.ok) return setError(r.error);
        const m = r.data.meal;
        setEditing(m);
        setDate(m.date);
        setSlot(m.slot);
        setRows(
          m.items.map((i) => ({
            key: k(),
            label: i.name,
            food: { ref: i.ref, name: i.name, per100: i.per100, basis: i.unit === "ml" ? "ml" : "g", portionGrams: i.quantity ? i.grams / i.quantity : null, portionName: i.unit === "unidad" ? "unidad" : "porción", source: i.source, estimated: i.estimated },
            quantity: i.quantity ?? i.grams,
            unit: i.unit,
          })),
        );
      });
      return;
    }
    if (planId) {
      if (!plan) return; // espera a que cargue el plan
      loaded.current = true;
      setRows(plan.items.map((i) => pendingRow(i.foodId, `catalog:${i.foodId}`, i.grams)));
      return;
    }
    loaded.current = true;
    if (favoriteId) {
      // Comida habitual: se cargan sus alimentos y cantidades; la persona confirma fecha, momento y cantidades.
      void getFavorite(favoriteId).then((r) => {
        if (!r.ok || !r.data.favorite.items) return setError(r.ok ? "Ese favorito no es una comida." : r.error), setRows([]);
        const f = r.data.favorite;
        if (f.slot && !params.get("momento")) setSlot(f.slot as Slot);
        setRows(f.items!.map((i) => ({ key: k(), label: "", food: null, quantity: i.quantity, unit: i.unit, pending: i.ref, fixedUnit: true })));
      });
      return;
    }
    if (copyId) {
      // Copiar una comida anterior (por ejemplo, la de ayer): es una comida nueva, con la fecha de hoy por defecto.
      void getMeal(copyId).then((r) => {
        if (!r.ok) return setError(r.error), setRows([]);
        const m = r.data.meal;
        if (!params.get("momento")) setSlot(m.slot);
        setRows(m.items.map((i) => ({ key: k(), label: i.name, food: null, quantity: i.quantity ?? i.grams, unit: i.unit, pending: i.ref, fixedUnit: true })));
      });
      return;
    }
    if (proposal?.items) {
      setRows(
        proposal.items.map((i) =>
          i.ref?.startsWith("catalog:") || i.ref?.startsWith("custom:") ? pendingRow(i.label, i.ref, i.grams, (i as { count?: number }).count) : rowFor(i.label, null, i.grams),
        ),
      );
      return;
    }
    if (origin === "texto") {
      setRows(
        localParser
          .parse(params.get("texto") ?? "")
          // Con «dos huevos» (sin gramos) se usa la porción del alimento que entrega el servidor.
          .map((p) => (p.foodId || p.match ? pendingRow(p.label, `catalog:${p.foodId ?? p.match}`, p.count ? undefined : p.grams, p.count) : rowFor(p.label, null, p.grams, p.count))),
      );
      return;
    }
    setRows([]);
  }, [editId, planId, plan, proposal, origin, params, favoriteId, copyId]);

  // Fichas de los alimentos pendientes: las entrega el servidor (catálogo en PostgreSQL y alimentos propios).
  const waiting = (rows ?? []).filter((r) => r.pending).map((r) => r.pending!).join(",");
  useEffect(() => {
    if (!waiting) return;
    let alive = true;
    void foodCards(waiting.split(",")).then((r) => {
      if (!alive) return;
      if (!r.ok) return setError(r.error);
      const byRef = new Map(r.data.foods.filter((f) => f.usable !== false).map((f) => [f.ref, f as FoodData]));
      setRows((rs) => (rs ?? []).map((x) => (x.pending ? resolveRow(x, byRef.get(x.pending)) : x)));
    });
    return () => {
      alive = false;
    };
  }, [waiting]);

  const preview = useMemo(() => {
    const known = (rows ?? []).flatMap((r) => {
      if (!r.food) return [];
      const g = gramsFor(r.food, r.quantity, r.unit);
      return g ? [itemNutrients(r.food, g)] : [];
    });
    return sumNutrients(known);
  }, [rows]);
  const unresolved = (rows ?? []).filter((r) => !r.food && !r.pending);
  const loadingCards = (rows ?? []).some((r) => r.pending);
  const { rules } = usePrototype();
  const [favRefs, setFavRefs] = useState<Set<string>>(new Set());
  useEffect(() => {
    void listFavorites().then((r) => r.ok && setFavRefs(new Set(r.data.favorites.filter((f) => f.kind === "alimento").map((f) => f.foodRef!))));
  }, []);
  const toggleFav = async (ref: string) => {
    const on = favRefs.has(ref);
    const r = on ? await removeFavoriteFood(ref) : await addFavoriteFood(ref);
    if (r.ok || (on && r.status === 404)) setFavRefs((s) => { const n = new Set(s); if (on) n.delete(ref); else n.add(ref); return n; });
  };

  const setRow = (key: string, patch: Partial<Row>) => setRows((rs) => rs!.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const remove = (key: string) => setRows((rs) => rs!.filter((r) => r.key !== key));

  const submit = async (forceVersion?: number) => {
    if (!rows?.length || unresolved.length || loadingCards) return;
    setSaving(true);
    setError(null);
    const items = rows.map((r) => ({ ref: r.food!.ref, quantity: r.quantity, unit: r.unit }));
    if (editing) {
      const r = await updateMeal(editing.id, forceVersion ?? editing.version, { date, slot, items });
      setSaving(false);
      if (r.ok) return setSaved({ meal: r.data.meal, day: r.data.days[0] ?? null, duplicate: false });
      if (r.status === 409 && r.data?.current) setConflict(r.data.current as MealView);
      return setError(r.error);
    }
    const r = await saveMeal({
      date,
      slot,
      origin,
      plannedMealId: planId,
      title: plan?.title ?? null,
      time: date === today ? localTime() : null,
      idempotencyKey: key.current,
      items,
    });
    setSaving(false);
    if (r.ok) setSaved(r.data);
    else setError(r.error);
  };

  if (saved) {
    const d = saved.day;
    return (
      <main className="flex min-h-[70dvh] flex-col items-center justify-center text-center" data-testid="registro-confirmado">
        <span className="rise grid size-20 place-items-center rounded-full bg-accent text-accent-ink">
          <Check className="size-10 stroke-[3]" />
        </span>
        <p className="mt-6 text-[22px] font-semibold leading-tight tracking-tight">
          {saved.duplicate ? "Ya estaba guardada" : editing ? "Cambios guardados" : "Guardado en tu diario"}
        </p>
        <p className="tabular mt-2 text-[15px] text-ink-2">
          {SLOT_LABEL[saved.meal.slot]}: {formatNumber(Math.round(saved.meal.totals.kcal))} kcal
        </p>
        {d?.balance.remaining && (
          <p className="tabular mt-1 text-[14px] text-ink-3">
            {d.balance.exceeded ? `${formatNumber(-d.balance.remaining.kcal)} kcal sobre tu objetivo del día` : `Te quedan ${formatNumber(d.balance.remaining.kcal)} kcal en el día`}
          </p>
        )}
        <SaveHabitual meal={saved.meal} />
        <div className="mt-6 flex gap-2">
          <Link href={`/diario?fecha=${saved.meal.date}`} className="inline-flex h-12 items-center rounded-2xl border border-line px-5 text-[15px] font-semibold">
            Ver diario
          </Link>
          <Link href="/hoy" className="inline-flex h-12 items-center rounded-2xl bg-accent px-6 text-[15px] font-semibold text-accent-ink">
            Volver a Hoy
          </Link>
        </div>
      </main>
    );
  }

  const title = editing ? "Editar comida" : plan ? plan.title : origin === "foto" ? "Revisa lo de la foto" : origin === "asistente" ? "Revisa antes de guardar" : origin === "texto" ? "Revisa tu comida" : "Registrar comida";

  return (
    <main>
      <PageHeader title={title} subtitle={origin === "plan" ? "Del plan · ajusta si comiste distinto" : origin === "foto" ? "Porciones estimadas desde la foto" : undefined} back={editing ? `/diario?fecha=${editing.date}` : "/registro"} />

      <Card className="grid grid-cols-2 gap-2">
        <label className="text-[12px] text-ink-3">
          Fecha
          <input type="date" value={date} max={today} onChange={(e) => e.target.value && setDate(e.target.value)} className="mt-1 h-11 w-full rounded-lg bg-surface-2 px-2 text-[14px] text-ink" />
        </label>
        <label className="text-[12px] text-ink-3">
          Momento
          <select value={slot} onChange={(e) => setSlot(e.target.value as Slot)} className="mt-1 h-11 w-full rounded-lg bg-surface-2 px-2 text-[14px] text-ink">
            {SLOTS.map((s) => (
              <option key={s} value={s}>
                {SLOT_LABEL[s]}
              </option>
            ))}
          </select>
        </label>
      </Card>

      {!rows && (
        <p className="mt-4 flex items-center gap-2 text-[13px] text-ink-3" role="status">
          <Loader2 className="size-4 animate-spin" /> Cargando…
        </p>
      )}

      {rows && (
        <>
          {origin === "texto" && <p className="mt-4 px-1 text-[13px] text-ink-3">Interpretamos tu texto aquí mismo, sin IA. Revisa cantidades y completa lo que no reconocimos.</p>}
          <div className="mt-3 space-y-2">
            {rows.map((r) => (
              <RowEditor
                key={r.key}
                row={r}
                onChange={(p) => setRow(r.key, p)}
                onRemove={() => remove(r.key)}
                warning={r.food?.ref.startsWith("catalog:") ? (rules.blocked[r.food.ref.slice(8)] ?? null) : null}
                caution={r.food?.ref.startsWith("catalog:") ? (rules.warnings[r.food.ref.slice(8)] ?? null) : null}
                favorite={!!r.food && favRefs.has(r.food.ref)}
                onFavorite={r.food ? () => void toggleFav(r.food!.ref) : undefined}
              />
            ))}
          </div>
          <AddFood onAdd={(f) => setRows((rs) => [...(rs ?? []), rowFor(f.name, f)])} />

          <Card className="sticky bottom-[calc(env(safe-area-inset-bottom)+84px)] mt-4 shadow-lg shadow-black/5">
            <p className="text-[12px] text-ink-3">Total (lo confirma el servidor al guardar)</p>
            <p className="tabular text-[28px] font-semibold leading-none" data-testid="total-previo">
              {formatNumber(Math.round(preview.kcal))} <span className="text-[13px] font-normal text-ink-3">kcal</span>
            </p>
            <MacroInline m={preview} />
            {unresolved.length > 0 && (
              <p className="mt-2 flex items-start gap-1.5 text-[13px] text-amber-700 dark:text-amber-300" role="alert">
                <AlertCircle className="mt-0.5 size-4 shrink-0" /> Falta completar: {unresolved.map((r) => r.label).join(", ")}. Búscalo o créalo para poder guardar.
              </p>
            )}
            {error && (
              <p className="mt-2 text-[13px] text-danger" role="alert">
                {error}
              </p>
            )}
            {conflict && (
              <div className="mt-2 rounded-xl bg-surface-2 p-3 text-[13px]">
                <p>
                  La versión guardada tiene {formatNumber(Math.round(conflict.totals.kcal))} kcal ({conflict.items.map((i) => i.name).join(", ")}).
                </p>
                <div className="mt-2 flex gap-2">
                  <a href={`/registro/resultado?editar=${conflict.id}`} className="inline-flex h-11 items-center rounded-xl bg-surface px-3 font-semibold">
                    Ver la guardada
                  </a>
                  <button onClick={() => { const v = conflict.version; setConflict(null); setEditing({ ...editing!, version: v }); void submit(v); }} className="h-11 rounded-xl bg-accent px-3 font-semibold text-accent-ink">
                    Guardar la mía igual
                  </button>
                </div>
              </div>
            )}
            <Button className="mt-3 w-full" disabled={saving || !rows.length || unresolved.length > 0 || loadingCards} onClick={() => void submit()}>
              {saving ? <Loader2 className="size-4 animate-spin" /> : null}
              {editing ? "Guardar cambios" : "Guardar en mi diario"}
            </Button>
          </Card>
        </>
      )}
    </main>
  );
}

function RowEditor({
  row,
  onChange,
  onRemove,
  warning,
  caution,
  favorite,
  onFavorite,
}: {
  row: Row;
  onChange: (p: Partial<Row>) => void;
  onRemove: () => void;
  warning?: string | null;
  caution?: string | null;
  favorite?: boolean;
  onFavorite?: () => void;
}) {
  const f = row.food;
  if (row.pending)
    return (
      <Card className="py-3" data-testid="fila-alimento">
        <p className="flex items-center gap-2 text-[14px] text-ink-3" role="status">
          <Loader2 className="size-4 animate-spin" /> {row.label || "Cargando alimento…"}
        </p>
      </Card>
    );
  const grams = f ? gramsFor(f, row.quantity, row.unit) : null;
  const n = f && grams ? itemNutrients(f, grams) : null;
  const step = row.unit === "g" || row.unit === "ml" ? 10 : 0.5;
  return (
    <Card className={cx("py-3", !f && "border-dashed")} data-testid="fila-alimento">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[15px] font-semibold leading-snug">{f?.name ?? row.label}</p>
          {f && (
            <p className="text-[11px] text-ink-3">
              {f.source}
              {f.estimated ? " · estimado" : ""}
            </p>
          )}
        </div>
        <div className="-mr-2 flex shrink-0">
          {f && onFavorite && (
            <button aria-label={favorite ? `Quitar ${f.name} de favoritos` : `Marcar ${f.name} como favorito`} aria-pressed={favorite} onClick={onFavorite} className="grid size-11 place-items-center rounded-full text-ink-3">
              <Star className={cx("size-4", favorite && "fill-current text-accent-strong")} />
            </button>
          )}
          <button aria-label={`Quitar ${f?.name ?? row.label}`} onClick={onRemove} className="grid size-11 place-items-center rounded-full text-ink-3">
            <Trash2 className="size-4" />
          </button>
        </div>
      </div>
      {warning && (
        <p className="mt-2 flex gap-1.5 rounded-xl bg-amber-500/15 p-2 text-[12px] leading-snug text-amber-800 dark:text-amber-200" data-testid="aviso-restriccion" role="alert">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
          Ojo: {warning}. Si lo comiste, regístralo igual; el plan no te lo propondrá.
        </p>
      )}
      {!warning && caution && (
        <p className="mt-2 flex gap-1.5 text-[12px] leading-snug text-ink-3">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
          {caution}
        </p>
      )}
      {f ? (
        <>
          <div className="mt-2 flex items-center gap-2">
            <button aria-label="Menos" onClick={() => onChange({ quantity: Math.max(step, Math.round((row.quantity - step) * 10) / 10) })} className="grid size-11 shrink-0 place-items-center rounded-xl bg-surface-2">
              <Minus className="size-4" />
            </button>
            <input
              inputMode="decimal"
              value={String(row.quantity)}
              onChange={(e) => {
                const v = Number(e.target.value.replace(",", "."));
                if (Number.isFinite(v)) onChange({ quantity: v });
              }}
              aria-label={`Cantidad de ${f.name}`}
              className="tabular h-11 w-16 shrink-0 rounded-lg bg-surface-2 px-2 text-center text-[15px] font-semibold"
            />
            <select value={row.unit} onChange={(e) => onChange({ unit: e.target.value as Unit, quantity: e.target.value === "g" || e.target.value === "ml" ? Math.round(grams ?? 100) : 1 })} aria-label="Unidad" className="h-11 min-w-0 flex-1 truncate rounded-lg bg-surface-2 px-2 text-[14px]">
              <option value={f.basis}>{f.basis}</option>
              {f.portionGrams && (
                <option value={portionUnit(f)}>
                  {f.portionName === "unidad" ? "unidades" : `${(f.portionName ?? "porción").replace(/^1 /, "")} (${formatNumber(f.portionGrams)} ${f.basis})`}
                </option>
              )}
            </select>
            <button aria-label="Más" onClick={() => onChange({ quantity: Math.round((row.quantity + step) * 10) / 10 })} className="grid size-11 shrink-0 place-items-center rounded-xl bg-surface-2">
              <Plus className="size-4" />
            </button>
          </div>
          {f.portionGrams && row.unit === portionUnit(f) && f.ref?.startsWith("catalog:") && (
            <UnitWeight food={f} onSaved={(g) => onChange({ food: { ...f, portionGrams: g } })} />
          )}
          <div className="mt-1 flex items-center justify-between">
            {n ? <MacroInline m={n} /> : <span className="text-[12px] text-danger">Revisa la cantidad</span>}
            <span className="tabular text-[13px] text-ink-2">{n ? `${formatNumber(Math.round(n.kcal))} kcal` : ""}</span>
          </div>
        </>
      ) : (
        <ResolveFood row={row} onResolve={(food) => onChange({ food, label: food.name, unit: food.basis, quantity: row.grams ?? food.portionGrams ?? 100 })} />
      )}
    </Card>
  );
}

/** Peso real de la unidad habitual de la persona (su pan, su fruta). Se guarda en su cuenta y se usa desde entonces;
 *  el aviso de guardado aparece solo cuando el servidor lo confirma. */
function UnitWeight({ food, onSaved }: { food: FoodData; onSaved: (grams: number) => void }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(String(food.portionGrams ?? ""));
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  if (!open)
    return (
      <button className="mt-1 text-[12px] font-semibold text-accent-strong underline-offset-2 hover:underline" onClick={() => setOpen(true)} data-testid="peso-unidad">
        ¿Tu {(food.portionName ?? "unidad").replace(/^1 /, "")} pesa distinto? Ajustar peso
      </button>
    );
  const save = async () => {
    const g = Number(value.replace(",", "."));
    if (!Number.isFinite(g) || g < 1 || g > 2000) return setMsg({ ok: false, text: "Ingresa un peso entre 1 y 2000 g." });
    setBusy(true);
    const r = await setUnitWeight(food.ref!.slice(8), (food.portionName ?? "unidad").replace(/^1 /, ""), Math.round(g));
    setBusy(false);
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    onSaved(r.unit.grams);
    setMsg({ ok: true, text: `Guardado: tu ${r.unit.name} pesa ${formatNumber(r.unit.grams)} ${food.basis}.` });
  };
  return (
    <div className="mt-2 rounded-xl bg-surface-2 p-2 text-[12px]">
      <label className="flex items-center gap-2">
        Peso de 1 {(food.portionName ?? "unidad").replace(/^1 /, "")}:
        <input inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} aria-label="Peso de la unidad en gramos" className="tabular h-9 w-16 rounded-lg bg-surface px-2 text-center text-[14px]" />
        {food.basis}
        <button onClick={save} disabled={busy} className="ml-auto h-9 rounded-lg bg-accent px-3 font-semibold text-accent-ink">
          {busy ? "Guardando…" : "Guardar"}
        </button>
      </label>
      <p className="mt-1 text-ink-3">Pésalo sin envase ni cáscara. Solo cambia el peso para ti; los nutrientes por 100 g no cambian.</p>
      {msg && (
        <p className={cx("mt-1", msg.ok ? "text-accent-strong" : "text-danger")} role="status" data-testid={msg.ok ? "peso-unidad-ok" : undefined}>
          {msg.text}
        </p>
      )}
    </div>
  );
}

/** Alimento sin datos: buscarlo o crearlo con valores de la etiqueta o propios. Nunca se asume cero. */
function ResolveFood({ row, onResolve }: { row: Row; onResolve: (f: FoodData) => void }) {
  const [creating, setCreating] = useState(false);
  return (
    <div className="mt-2">
      <p className="flex items-center gap-1.5 text-[13px] text-ink-3">
        <AlertCircle className="size-4" /> Sin datos: no suma hasta que elijas qué es o ingreses sus valores.
      </p>
      {creating ? <CreateFood name={row.label} onCreated={onResolve} onCancel={() => setCreating(false)} /> : <FoodSearch initial={row.label} onPick={onResolve} onCreate={() => setCreating(true)} categories={false} />}
    </div>
  );
}

function FoodSearch({ initial = "", onPick, onCreate, categories = true }: { initial?: string; onPick: (f: FoodData) => void; onCreate: () => void; categories?: boolean }) {
  const [q, setQ] = useState(initial);
  const [category, setCategory] = useState<string | null>(null);
  const [data, setData] = useState<{ foods: FoodCardView[]; favorites: FoodCardView[]; frequent: FoodCardView[]; recent: string[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const t = setTimeout(async () => {
      const r = await searchFoods(q, category);
      if (r.ok) {
        setData(r.data);
        setError(null);
      } else setError(r.error);
    }, 200);
    return () => clearTimeout(t);
  }, [q, category]);
  const pick = (f: FoodCardView) => {
    if (q.trim()) void rememberSearch(q.trim(), f.ref);
    onPick(f);
  };
  const results = (data?.foods ?? []).filter((f) => f.usable !== false).slice(0, q.trim() ? 12 : 60);
  const empty = !q.trim() && !category;
  const list = (title: string, items: FoodCardView[]) =>
    items.length > 0 && (
      <div className="mt-2">
        <p className="px-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-3">{title}</p>
        <div className="mt-1 flex flex-wrap gap-2">
          {items.slice(0, 8).map((f) => (
            <FoodButton key={f.ref} f={f} onClick={() => pick(f)} />
          ))}
        </div>
      </div>
    );
  return (
    <div className="mt-2" data-testid="buscador-alimentos">
      <div className="flex items-center gap-2 rounded-xl bg-surface-2 px-3">
        <Search className="size-4 text-ink-3" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar alimento" aria-label="Buscar alimento" className="h-11 min-w-0 flex-1 bg-transparent text-[14px] outline-none" />
      </div>
      {categories && (
      <div className="-mx-1 mt-2 flex gap-1.5 overflow-x-auto px-1 pb-1">
        {[["propios", "Mis alimentos"] as const, ...Object.entries(CATEGORY_LABEL)].map(([id, label]) => (
          <button key={id} onClick={() => setCategory(category === id ? null : id)} className={cx("h-9 shrink-0 rounded-full border px-3 text-[12px] font-semibold", category === id ? "border-accent-strong bg-accent text-accent-ink" : "border-line bg-surface")}>
            {label}
          </button>
        ))}
      </div>
      )}
      {error && <p className="mt-1 text-[12px] text-danger">{error}</p>}
      {empty && data && (
        <>
          {list("Favoritos", data.favorites)}
          {list("Los que más usas", data.frequent)}
          {data.recent.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {data.recent.map((r) => (
                <button key={r} onClick={() => setQ(r)} className="h-9 rounded-full bg-surface-2 px-3 text-[12px] text-ink-2">
                  {r}
                </button>
              ))}
            </div>
          )}
        </>
      )}
      {!empty && (
        <div className="mt-2 flex flex-wrap gap-2">
          {results.map((f) => (
            <FoodButton key={f.ref} f={f} onClick={() => pick(f)} />
          ))}
          {data && results.length === 0 && <span className="text-[13px] text-ink-3">No está en el catálogo.</span>}
        </div>
      )}
      <button onClick={onCreate} className="mt-2 min-h-11 rounded-xl bg-surface-2 px-3 text-[13px] font-semibold">
        <Plus className="mr-1 inline size-3.5" />
        Crear alimento con sus valores
      </button>
    </div>
  );
}

function FoodButton({ f, onClick }: { f: FoodCardView; onClick: () => void }) {
  const kcal = f.per100.kcal ?? null;
  return (
    <button onClick={onClick} className="min-h-11 rounded-xl border border-line px-3 py-1.5 text-left text-[13px] font-medium">
      {f.name}
      {kcal !== null && <span className="tabular ml-1 text-[11px] font-normal text-ink-3">{Math.round(kcal)} kcal/100 {f.basis}</span>}
    </button>
  );
}

function CreateFood({ name, onCreated, onCancel }: { name: string; onCreated: (f: FoodData) => void; onCancel: () => void }) {
  const [v, setV] = useState({ name, per: "100", basis: "g", protein: "", carbs: "", fat: "", fiber: "", labelKcal: "", unitName: "", unitGrams: "", source: "etiqueta" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const num = (s: string) => (s.trim() === "" ? null : Number(s.replace(",", ".")));
  const field = (key: keyof typeof v, label: string, hint?: string) => (
    <label className="text-[12px] text-ink-3">
      {label}
      <input inputMode="decimal" value={v[key]} onChange={(e) => setV({ ...v, [key]: e.target.value })} placeholder={hint} className="mt-1 h-11 w-full rounded-lg bg-surface px-2 text-[14px] text-ink" />
    </label>
  );
  const submit = async () => {
    setBusy(true);
    const r = await createFood({
      name: v.name,
      per: num(v.per),
      basis: v.basis,
      protein: num(v.protein),
      carbs: num(v.carbs),
      fat: num(v.fat),
      fiber: num(v.fiber),
      labelKcal: num(v.labelKcal),
      unitName: v.unitName || null,
      unitGrams: num(v.unitGrams),
      source: v.source,
    });
    setBusy(false);
    if (r.ok) onCreated(r.data.food);
    else setError(r.error);
  };
  return (
    <div className="mt-2 rounded-2xl bg-surface-2 p-3" data-testid="crear-alimento">
      <label className="text-[12px] text-ink-3">
        Nombre
        <input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} className="mt-1 h-11 w-full rounded-lg bg-surface px-2 text-[14px] text-ink" />
      </label>
      <div className="mt-2 grid grid-cols-2 gap-2">
        {field("per", "Valores por (cantidad)", "100")}
        <label className="text-[12px] text-ink-3">
          Unidad
          <select value={v.basis} onChange={(e) => setV({ ...v, basis: e.target.value })} className="mt-1 h-11 w-full rounded-lg bg-surface px-2 text-[14px] text-ink">
            <option value="g">gramos</option>
            <option value="ml">ml</option>
          </select>
        </label>
        {field("protein", "Proteínas (g)")}
        {field("carbs", "Carbohidratos (g)")}
        {field("fat", "Grasas (g)")}
        {field("fiber", "Fibra (g, opcional)")}
        {field("labelKcal", "Calorías (opcional)")}
        <label className="text-[12px] text-ink-3">
          ¿De dónde salen?
          <select value={v.source} onChange={(e) => setV({ ...v, source: e.target.value })} className="mt-1 h-11 w-full rounded-lg bg-surface px-2 text-[14px] text-ink">
            <option value="etiqueta">Etiqueta</option>
            <option value="persona">Mis valores</option>
            <option value="estimado">Estimación</option>
          </select>
        </label>
        <label className="text-[12px] text-ink-3">
          Porción (opcional)
          <input value={v.unitName} onChange={(e) => setV({ ...v, unitName: e.target.value })} placeholder="taza" className="mt-1 h-11 w-full rounded-lg bg-surface px-2 text-[14px] text-ink" />
        </label>
        {field("unitGrams", "Gramos de la porción")}
      </div>
      <p className="mt-2 text-[11px] text-ink-3">Si no sabes un valor, no lo inventamos: cópialo de la etiqueta o marca «Estimación».</p>
      {error && <p className="mt-2 text-[12px] text-danger" role="alert">{error}</p>}
      <div className="mt-2 flex gap-2">
        <button onClick={submit} disabled={busy} className="h-11 rounded-xl bg-accent px-4 text-[13px] font-semibold text-accent-ink disabled:opacity-40">
          Crear y usar
        </button>
        <button onClick={onCancel} className="h-11 rounded-xl px-3 text-[13px] font-semibold text-ink-3">
          Cancelar
        </button>
      </div>
    </div>
  );
}

function AddFood({ onAdd }: { onAdd: (f: FoodData) => void }) {
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  if (!open)
    return (
      <button onClick={() => setOpen(true)} className="mt-2 flex h-11 w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-line text-[13px] font-semibold text-ink-2">
        <Plus className="size-4" /> Agregar alimento
      </button>
    );
  return (
    <Card className="mt-2">
      <div className="flex items-center justify-between">
        <Chip>Agregar alimento</Chip>
        <button onClick={() => setOpen(false)} className="h-11 px-2 text-[13px] text-ink-3">
          Cerrar
        </button>
      </div>
      {creating ? (
        <CreateFood name="" onCreated={(f) => { onAdd(f); setOpen(false); setCreating(false); }} onCancel={() => setCreating(false)} />
      ) : (
        <FoodSearch onPick={(f) => { onAdd(f); setOpen(false); }} onCreate={() => setCreating(true)} />
      )}
    </Card>
  );
}

/** Después de guardar: ofrecer guardar la comida como habitual para repetirla con pocos toques. */
function SaveHabitual({ meal }: { meal: MealView }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(meal.title ?? `${SLOT_LABEL[meal.slot]} habitual`);
  const [state, setState] = useState<"idle" | "saving" | "done">("idle");
  const [error, setError] = useState<string | null>(null);
  if (state === "done")
    return (
      <p className="mt-5 flex items-center gap-1.5 text-[14px] text-ink-2" role="status" data-testid="habitual-guardada">
        <Heart className="size-4 fill-current text-accent-strong" /> Guardada como comida habitual
      </p>
    );
  if (!open)
    return (
      <button onClick={() => setOpen(true)} className="mt-5 inline-flex h-11 items-center gap-1.5 rounded-2xl px-3 text-[14px] font-semibold text-accent-strong">
        <Heart className="size-4" /> Guardar como comida habitual
      </button>
    );
  const save = async () => {
    setState("saving");
    setError(null);
    const r = await addFavoriteMeal(name.trim(), meal.slot, meal.items.map((i) => ({ ref: i.ref, quantity: i.quantity ?? i.grams, unit: i.unit })));
    if (r.ok) return setState("done");
    setState("idle");
    setError(r.error);
  };
  return (
    <div className="mt-5 w-full max-w-xs text-left">
      <label className="text-[12px] text-ink-3">
        Nombre de la comida habitual
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className="mt-1 h-11 w-full rounded-lg bg-surface-2 px-2 text-[14px] text-ink" />
      </label>
      {error && <p className="mt-1 text-[12px] text-danger" role="alert">{error}</p>}
      <Button className="mt-2 w-full" disabled={!name.trim() || state === "saving"} onClick={() => void save()}>
        {state === "saving" && <Loader2 className="size-4 animate-spin" />}
        Guardar comida habitual
      </Button>
    </div>
  );
}
