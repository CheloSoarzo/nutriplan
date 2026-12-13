"use client";

// Despensa y sobras (C3). Persistente en el servidor. Disponible ≠ comprado ≠ consumido: nada se descuenta solo,
// la persona marca «usado» o «descartado». Las sobras se proponen solo dentro de la referencia de conservación, sin
// inventar fechas ni garantizar inocuidad.
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Snowflake, Trash2 } from "lucide-react";
import { Card, Chip, PageHeader, SectionTitle } from "@/components/ui";
import { Choice, ErrorNote, Saved, usePlanWeek } from "@/components/real-life";
import { FoodSearchField } from "@/components/food-search-field";
import type { FoodCardView } from "@/components/diary-client";
import {
  addLeftover,
  addPantry,
  deleteLeftover,
  deletePantry,
  getPantry,
  PANTRY_CHANGED,
  patchLeftover,
  patchPantry,
  type LeftoverView,
  type PantryView,
} from "@/components/real-life-client";

const LOCATIONS = [
  ["refrigerador", "Refrigerador"],
  ["congelador", "Congelador"],
  ["despensa", "Despensa"],
] as const;
const UNITS = [
  ["g", "g"],
  ["ml", "ml"],
  ["unidad", "unid."],
] as const;
const STORAGE = [
  ["refrigerador", "Refrigerador"],
  ["congelador", "Congelador"],
  ["ambiente", "Fuera del frío"],
] as const;

export default function Despensa() {
  const { today, days } = usePlanWeek(7);
  const [items, setItems] = useState<PantryView[] | null>(null);
  const [leftovers, setLeftovers] = useState<LeftoverView[]>([]);
  const [sources, setSources] = useState<{ title: string; url: string }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [tab, setTab] = useState<"despensa" | "sobras">("despensa");
  // Formulario de alta
  const [food, setFood] = useState<FoodCardView | null>(null);
  const [manual, setManual] = useState("");
  const [qty, setQty] = useState("");
  const [unit, setUnit] = useState<"g" | "ml" | "unidad">("g");
  const [expires, setExpires] = useState("");
  const [loc, setLoc] = useState<string | null>("refrigerador");
  // Sobras
  const [lName, setLName] = useState("");
  const [lRecipe, setLRecipe] = useState<string | null>(null);
  const [lPortions, setLPortions] = useState("2");
  const [lDate, setLDate] = useState(today);
  const [lStorage, setLStorage] = useState<"refrigerador" | "congelador" | "ambiente">("refrigerador");

  const load = useCallback(async () => {
    const r = await getPantry();
    if (r.ok) {
      setItems(r.items);
      setLeftovers(r.leftovers);
      setSources(r.sources);
    } else setError(r.error);
  }, []);
  useEffect(() => {
    void load();
    window.addEventListener(PANTRY_CHANGED, load);
    return () => window.removeEventListener(PANTRY_CHANGED, load);
  }, [load]);
  useEffect(() => setLDate(today), [today]);

  const add = async () => {
    setError(null);
    const r = await addPantry({
      ...(food ? { foodId: food.id } : { name: manual.trim() }),
      quantity: qty ? Number(qty.replace(",", ".")) : null,
      unit,
      expiresOn: expires || null,
      location: loc,
    });
    if (!r.ok) return setError(r.error);
    setFood(null);
    setManual("");
    setQty("");
    setExpires("");
    setMsg(`${r.item.name} quedó en tu despensa.`);
  };
  const addSobra = async () => {
    setError(null);
    const r = await addLeftover({ name: lName.trim() || undefined, recipeId: lRecipe, portions: lPortions ? Number(lPortions) : null, preparedOn: lDate || null, storage: lStorage });
    if (!r.ok) return setError(r.error);
    setLName("");
    setLRecipe(null);
    setMsg("Sobra guardada.");
  };
  const patch = async (p: PantryView, body: Record<string, unknown>) => {
    const r = await patchPantry(p.id, { ...body, version: p.version });
    if (!r.ok) setError(r.status === 409 ? "Este alimento cambió en otro dispositivo. Actualizamos la lista." : r.error);
    void load();
  };
  const patchL = async (l: LeftoverView, body: Record<string, unknown>) => {
    const r = await patchLeftover(l.id, { ...body, version: l.version });
    if (!r.ok) setError(r.status === 409 ? "Esta sobra cambió en otro dispositivo. Actualizamos la lista." : r.error);
    void load();
  };

  const available = (items ?? []).filter((i) => i.status === "disponible");
  const history = (items ?? []).filter((i) => i.status !== "disponible").slice(0, 10);
  const recipes = [...new Map((days ?? []).flatMap((d) => d.meals.filter((m) => m.recipeId).map((m) => [m.recipeId!, m.title] as const))).entries()];

  return (
    <div>
      <PageHeader title="Despensa" back="/vida-real" right={<Link href="/vida-real/en-casa" className="rounded-xl bg-surface-2 px-3 py-2 text-[13px] font-semibold">¿Qué cocino?</Link>} />
      <div className="grid grid-cols-2 gap-2" role="group" aria-label="Vista de la despensa">
        <Choice on={tab === "despensa"} onClick={() => setTab("despensa")} testId="tab-despensa">
          Lo que tengo ({available.length})
        </Choice>
        <Choice on={tab === "sobras"} onClick={() => setTab("sobras")} testId="tab-sobras">
          Sobras ({leftovers.filter((l) => l.status === "disponible").length})
        </Choice>
      </div>
      {error && <ErrorNote>{error}</ErrorNote>}
      {msg && <Saved>{msg}</Saved>}

      {tab === "despensa" && (
        <>
          <SectionTitle>Agregar</SectionTitle>
          <Card className="space-y-2 py-3">
            <FoodSearchField label="Buscar en el catálogo" value={food} onPick={setFood} testId="despensa-buscar" />
            {!food && (
              <label className="block text-[13px] text-ink-3">
                …o escribe el nombre
                <input data-testid="despensa-nombre" value={manual} onChange={(e) => setManual(e.target.value)} maxLength={80} className="mt-1 h-11 w-full rounded-xl border border-line bg-surface px-3 text-[15px] text-ink" />
              </label>
            )}
            <div className="flex items-end gap-2">
              <label className="flex-1 text-[13px] text-ink-3">
                Cantidad
                <input data-testid="despensa-cantidad" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} className="mt-1 h-11 w-full rounded-xl border border-line bg-surface px-3 text-[15px] text-ink" />
              </label>
              <div className="flex gap-1">
                {UNITS.map(([id, l]) => (
                  <Choice key={id} on={unit === id} onClick={() => setUnit(id)}>
                    {l}
                  </Choice>
                ))}
              </div>
            </div>
            <label className="block text-[13px] text-ink-3">
              Vence (opcional)
              <input type="date" value={expires} onChange={(e) => setExpires(e.target.value)} className="mt-1 h-11 w-full rounded-xl border border-line bg-surface px-3 text-[15px] text-ink" />
            </label>
            <div className="grid grid-cols-3 gap-1">
              {LOCATIONS.map(([id, l]) => (
                <Choice key={id} on={loc === id} onClick={() => setLoc(loc === id ? null : id)}>
                  {l}
                </Choice>
              ))}
            </div>
            <button data-testid="despensa-agregar" disabled={!food && !manual.trim()} onClick={add} className="h-11 w-full rounded-xl bg-accent text-[14px] font-semibold text-accent-ink disabled:opacity-40">
              Agregar a mi despensa
            </button>
            <p className="text-[12px] text-ink-3">
              También puedes pasar tus compras marcadas desde la <Link href="/compras" className="font-semibold text-accent-strong">lista de compras</Link>.
            </p>
          </Card>

          <SectionTitle>Lo que tengo</SectionTitle>
          {items && available.length === 0 && <p className="rounded-2xl bg-surface-2 p-3 text-[14px] text-ink-2">Tu despensa está vacía.</p>}
          {([...LOCATIONS, ["", "Sin ubicación"]] as [string, string][]).map(([id, l]) => {
              const list = available.filter((i) => (i.location ?? "") === id);
              if (!list.length) return null;
              return (
                <div key={l} className="mb-3">
                  <p className="mb-1 px-1 text-[13px] font-semibold text-ink-3">{l}</p>
                  <div className="space-y-1.5">
                    {list.map((p) => (
                      <Card key={p.id} className="px-3 py-2" data-testid="item-despensa">
                        <div className="flex items-center gap-2">
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[15px] font-semibold">{p.name}</p>
                            <p className="text-[12px] text-ink-3">
                              {p.quantity != null ? `${p.quantity} ${p.unit === "unidad" ? "unid." : p.unit}` : "Cantidad sin indicar"}
                              {p.expiresOn ? ` · vence ${p.expiresOn}` : ""}
                            </p>
                          </div>
                          {p.state === "vencido" && <Chip tone="warn">Vencido</Chip>}
                          {p.state === "por_vencer" && <Chip tone="warn">Vence pronto</Chip>}
                        </div>
                        {p.stateText && p.state !== "ok" && <p className="mt-1 text-[12px] text-ink-3">{p.stateText}</p>}
                        <div className="mt-1 flex gap-1">
                          <button onClick={() => void patch(p, { status: "usado" })} className="h-11 flex-1 rounded-xl bg-surface-2 text-[13px] font-semibold">
                            Lo usé
                          </button>
                          <button onClick={() => void patch(p, { status: "descartado" })} className="h-11 flex-1 rounded-xl bg-surface-2 text-[13px] font-semibold">
                            Lo boté
                          </button>
                          <button aria-label={`Quitar ${p.name}`} onClick={() => void deletePantry(p.id)} className="grid size-11 place-items-center rounded-xl text-ink-3">
                            <Trash2 className="size-4" />
                          </button>
                        </div>
                      </Card>
                    ))}
                  </div>
                </div>
              );
            })}
          {history.length > 0 && (
            <details className="mt-2 text-[13px] text-ink-3">
              <summary className="min-h-11 cursor-pointer leading-[44px]">Usados o descartados recientes</summary>
              <ul className="space-y-1">
                {history.map((h) => (
                  <li key={h.id} className="flex items-center justify-between">
                    <span>
                      {h.name} · {h.status}
                    </span>
                    <button onClick={() => void patch(h, { status: "disponible" })} className="h-11 px-2 font-semibold text-accent-strong">
                      Deshacer
                    </button>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}

      {tab === "sobras" && (
        <>
          <SectionTitle>Registrar una sobra</SectionTitle>
          <Card className="space-y-2 py-3">
            {recipes.length > 0 && (
              <label className="block text-[13px] text-ink-3">
                ¿Es de una receta de tu minuta?
                <select value={lRecipe ?? ""} onChange={(e) => setLRecipe(e.target.value || null)} className="mt-1 h-11 w-full rounded-xl border border-line bg-surface px-2 text-[15px] text-ink">
                  <option value="">No / otra preparación</option>
                  {recipes.map(([id, t]) => (
                    <option key={id} value={id}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {!lRecipe && (
              <label className="block text-[13px] text-ink-3">
                ¿Qué te sobró?
                <input data-testid="sobra-nombre" value={lName} onChange={(e) => setLName(e.target.value)} maxLength={80} placeholder="Ej.: arroz graneado" className="mt-1 h-11 w-full rounded-xl border border-line bg-surface px-3 text-[15px] text-ink" />
              </label>
            )}
            <div className="flex gap-2">
              <label className="flex-1 text-[13px] text-ink-3">
                Se preparó el
                <input data-testid="sobra-fecha" type="date" max={today} value={lDate} onChange={(e) => setLDate(e.target.value)} className="mt-1 h-11 w-full rounded-xl border border-line bg-surface px-3 text-[15px] text-ink" />
              </label>
              <label className="w-24 text-[13px] text-ink-3">
                Porciones
                <input inputMode="decimal" value={lPortions} onChange={(e) => setLPortions(e.target.value)} className="mt-1 h-11 w-full rounded-xl border border-line bg-surface px-3 text-[15px] text-ink" />
              </label>
            </div>
            <div className="grid grid-cols-3 gap-1">
              {STORAGE.map(([id, l]) => (
                <Choice key={id} on={lStorage === id} onClick={() => setLStorage(id)}>
                  {l}
                </Choice>
              ))}
            </div>
            <button data-testid="sobra-guardar" disabled={!lRecipe && !lName.trim()} onClick={addSobra} className="h-11 w-full rounded-xl bg-accent text-[14px] font-semibold text-accent-ink disabled:opacity-40">
              Guardar sobra
            </button>
            <p className="text-[12px] text-ink-3">Refrigera lo cocinado antes de 2 horas (1 hora si hace más de 32 °C). Referencia general: 3 a 4 días refrigerado. No garantizamos que un alimento esté libre de microorganismos: si dudas, bótalo.</p>
          </Card>

          <SectionTitle>Tus sobras</SectionTitle>
          <div className="space-y-1.5">
            {leftovers
              .filter((l) => l.status === "disponible")
              .map((l) => (
                <Card key={l.id} className="px-3 py-2" data-testid="item-sobra">
                  <p className="text-[15px] font-semibold">
                    {l.name}
                    {l.portions ? ` · ${l.portions} porc.` : ""}
                  </p>
                  <p className="text-[12px] text-ink-3">
                    {l.window?.usable ? l.window.text : l.window?.reason}
                  </p>
                  <label className="mt-1 flex min-h-11 items-center gap-2 text-[13px]">
                    <input type="checkbox" checked={l.excludeFromPlan} onChange={(e) => void patchL(l, { excludeFromPlan: e.target.checked })} className="size-5" />
                    No usarla en mis minutas
                  </label>
                  <div className="flex gap-1">
                    {l.storage === "congelador" && !l.thawedOn && (
                      <button onClick={() => void patchL(l, { thawedOn: today })} className="flex h-11 flex-1 items-center justify-center gap-1 rounded-xl bg-surface-2 text-[13px] font-semibold">
                        <Snowflake className="size-4" /> La descongelé hoy
                      </button>
                    )}
                    <button onClick={() => void patchL(l, { status: "usada" })} className="h-11 flex-1 rounded-xl bg-surface-2 text-[13px] font-semibold">
                      La comí
                    </button>
                    <button onClick={() => void patchL(l, { status: "descartada" })} className="h-11 flex-1 rounded-xl bg-surface-2 text-[13px] font-semibold">
                      La boté
                    </button>
                    <button aria-label={`Quitar ${l.name}`} onClick={() => void deleteLeftover(l.id)} className="grid size-11 place-items-center text-ink-3">
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                </Card>
              ))}
          </div>
          {sources.length > 0 && (
            <p className="mt-3 px-1 text-[12px] text-ink-3">
              Referencias:{" "}
              {sources.map((s, i) => (
                <span key={s.url}>
                  {i ? " · " : ""}
                  <a href={s.url} target="_blank" rel="noreferrer" className="underline">
                    {s.title}
                  </a>
                </span>
              ))}
            </p>
          )}
        </>
      )}
    </div>
  );
}
