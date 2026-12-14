"use client";
// Selector híbrido de preferencias alimentarias (fase C1): categorías, búsqueda local (sin IA), selección múltiple,
// alérgenos y patrones, texto propio y declaraciones explícitas («No tengo alergias conocidas»).
// Controlado: recibe la lista y avisa los cambios; quien lo usa decide cuándo guardar (onboarding o Perfil).
import { useMemo, useState } from "react";
import { AlertTriangle, Check, Plus, Search, X } from "lucide-react";
import { CATALOG_INDEX } from "@/lib/catalog-index.generated";
import { searchCatalog, type Searchable } from "@/core/food-search";
import { ALLERGEN_LABEL, FOOD_INFO, PATTERNS, type Allergen, type FoodPreference, type PrefKind } from "@/core/restrictions";
import { cx } from "./ui";

export const CATEGORY_LABEL: Record<string, string> = {
  carnes: "Carnes",
  pescados_mariscos: "Pescados y mariscos",
  huevos: "Huevos",
  lacteos: "Lácteos",
  verduras: "Verduras",
  frutas: "Frutas",
  legumbres: "Legumbres",
  cereales: "Cereales",
  panes: "Panes",
  frutos_secos: "Frutos secos",
  semillas: "Semillas",
  condimentos: "Condimentos",
  bebidas: "Bebidas",
  preparaciones: "Preparaciones habituales",
  otros: "Otros",
};

const KINDS: { kind: PrefKind; label: string; hint: string }[] = [
  { kind: "alergia", label: "Alergias", hint: "Estricto: se excluye lo que lo contiene y lo que puede contenerlo." },
  { kind: "intolerancia", label: "No tolero", hint: "Se excluye lo que lo contiene." },
  { kind: "no_consumo", label: "No consumo", hint: "Por decisión propia (religión, ética, gusto firme): se excluye." },
  { kind: "no_gusta", label: "No me gusta", hint: "Se intenta no proponerlo, pero no es una restricción de seguridad." },
  { kind: "encanta", label: "Me encantan", hint: "Se proponen más seguido cuando calcen con tu plan." },
  { kind: "mantener", label: "Quiero mantener", hint: "Alimentos que quieres seguir comiendo." },
  { kind: "patron", label: "Patrones", hint: "Vegetariano, vegano, sin cerdo…" },
];

const DECLARATIONS: { kind: PrefKind; label: string }[] = [
  { kind: "patron", label: "Como de todo" },
  { kind: "alergia", label: "No tengo alergias conocidas" },
  { kind: "intolerancia", label: "No tengo intolerancias conocidas" },
  { kind: "encanta", label: "No tengo alimentos favoritos específicos" },
];

const ITEMS: Searchable[] = CATALOG_INDEX.filter((r) => !r[8]).map((r) => ({ id: r[0], name: r[1], category: r[2], subcategory: r[3], synonyms: r[7] }));
const keyOf = (p: FoodPreference) => `${p.kind}|${p.itemType}|${p.itemId}`;

export function labelOf(p: FoodPreference) {
  if (p.itemType === "alimento") return FOOD_INFO[p.itemId]?.name ?? p.label ?? p.itemId;
  if (p.itemType === "alergeno") return ALLERGEN_LABEL[p.itemId as Allergen] ?? p.itemId;
  if (p.itemType === "categoria") return `${CATEGORY_LABEL[p.itemId] ?? p.itemId} (toda la categoría)`;
  if (p.itemType === "patron") return PATTERNS[p.itemId]?.label ?? p.itemId;
  return p.label ?? p.itemId;
}

export function FoodPreferencesEditor({ value, onChange }: { value: FoodPreference[]; onChange: (v: FoodPreference[]) => void }) {
  const [kind, setKind] = useState<PrefKind>("alergia");
  const [q, setQ] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const selected = useMemo(() => new Set(value.map(keyOf)), [value]);
  const strictIds = useMemo(
    () => new Set(value.filter((p) => p.kind === "alergia" || p.kind === "intolerancia").map((p) => `${p.itemType}|${p.itemId}`)),
    [value],
  );
  const mine = value.filter((p) => p.kind === kind && p.itemType !== "ninguno");
  const declared = (k: PrefKind) => value.some((p) => p.kind === k && p.itemType === "ninguno");

  const toggle = (p: FoodPreference) => {
    setNotice(null);
    const k = keyOf(p);
    if (selected.has(k)) return onChange(value.filter((x) => keyOf(x) !== k));
    // Una alergia o intolerancia manda sobre un favorito: no se marca ambas cosas.
    if ((p.kind === "encanta" || p.kind === "mantener") && strictIds.has(`${p.itemType}|${p.itemId}`))
      return setNotice(`«${labelOf(p)}» está marcado como alergia o intolerancia: no se puede marcar como favorito.`);
    // Marcar algo concreto quita la declaración contraria («No tengo alergias conocidas»).
    let next = value.filter((x) => !(x.kind === p.kind && x.itemType === "ninguno"));
    if (p.kind === "alergia" || p.kind === "intolerancia") {
      const clash = next.filter((x) => (x.kind === "encanta" || x.kind === "mantener") && x.itemType === p.itemType && x.itemId === p.itemId);
      if (clash.length) {
        next = next.filter((x) => !clash.includes(x));
        setNotice(`Quitamos «${labelOf(p)}» de tus favoritos: la ${p.kind === "alergia" ? "alergia" : "intolerancia"} manda.`);
      }
    }
    onChange([...next, p]);
  };

  const declare = (k: PrefKind) => {
    setNotice(null);
    if (declared(k)) return onChange(value.filter((x) => !(x.kind === k && x.itemType === "ninguno")));
    const had = value.some((x) => x.kind === k && x.itemType !== "ninguno");
    if (had) setNotice("Quitamos lo que habías marcado en ese grupo para que no se contradiga.");
    onChange([...value.filter((x) => x.kind !== k), { kind: k, itemType: "ninguno", itemId: "ninguno", label: null }]);
  };

  const results = useMemo(() => {
    if (q.trim()) return searchCatalog(ITEMS, q, { limit: 12 });
    if (category) return ITEMS.filter((f) => f.category === category).slice(0, 60);
    return [];
  }, [q, category]);

  const info = KINDS.find((k) => k.kind === kind)!;
  const foodKind = kind !== "patron";
  const allergenKind = kind === "alergia" || kind === "intolerancia" || kind === "no_consumo" || kind === "no_gusta";
  const categoryKind = kind !== "encanta" && kind !== "mantener" && kind !== "patron";

  return (
    <div data-testid="selector-preferencias">
      <div className="grid gap-2">
        {DECLARATIONS.map((d) => (
          <button
            key={d.kind}
            role="checkbox"
            aria-checked={declared(d.kind)}
            onClick={() => declare(d.kind)}
            className="flex items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3 text-left text-[14px]"
          >
            <span className={cx("grid size-5 shrink-0 place-items-center rounded-md border-2", declared(d.kind) ? "border-accent-strong bg-accent" : "border-line")}>
              {declared(d.kind) && <Check className="size-3.5 text-accent-ink" />}
            </span>
            {d.label}
          </button>
        ))}
      </div>

      <div className="-mx-1 mt-5 flex gap-2 overflow-x-auto px-1 pb-1" role="tablist" aria-label="Tipo de preferencia">
        {KINDS.map((k) => {
          const n = value.filter((p) => p.kind === k.kind && p.itemType !== "ninguno").length;
          return (
            <button
              key={k.kind}
              role="tab"
              aria-selected={kind === k.kind}
              onClick={() => {
                setKind(k.kind);
                setNotice(null);
              }}
              className={cx(
                "h-10 shrink-0 rounded-full border px-3.5 text-[13px] font-semibold",
                kind === k.kind ? "border-transparent bg-ink text-bg" : "border-line bg-surface",
              )}
            >
              {k.label}
              {n > 0 && <span className="ml-1 tabular opacity-70">{n}</span>}
            </button>
          );
        })}
      </div>
      <p className="mt-2 px-1 text-[12px] leading-snug text-ink-3">{info.hint}</p>

      {mine.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2" data-testid="preferencias-elegidas">
          {mine.map((p) => (
            <button
              key={keyOf(p)}
              onClick={() => toggle(p)}
              aria-label={`Quitar ${labelOf(p)}`}
              className={cx(
                "inline-flex min-h-10 items-center gap-1 rounded-full px-3 text-[13px] font-semibold",
                p.kind === "alergia" ? "bg-danger/15 text-danger" : p.kind === "encanta" || p.kind === "mantener" ? "bg-accent text-accent-ink" : "bg-surface-2",
              )}
            >
              {labelOf(p)}
              <X className="size-3.5" />
            </button>
          ))}
        </div>
      )}

      {notice && (
        <p className="mt-3 rounded-2xl bg-amber-500/15 p-3 text-[13px] text-amber-800 dark:text-amber-200" role="status">
          {notice}
        </p>
      )}

      {kind === "patron" && (
        <div className="mt-3 flex flex-wrap gap-2">
          {Object.entries(PATTERNS).map(([id, p]) => {
            const pref: FoodPreference = { kind: "patron", itemType: "patron", itemId: id, label: p.label };
            return <Pick key={id} on={selected.has(keyOf(pref))} label={p.label[0].toUpperCase() + p.label.slice(1)} onClick={() => toggle(pref)} />;
          })}
        </div>
      )}

      {allergenKind && (
        <>
          <p className="mt-4 px-1 text-[12px] font-semibold uppercase tracking-[0.08em] text-ink-3">Grupos y alérgenos</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {(Object.keys(ALLERGEN_LABEL) as Allergen[]).map((a) => {
              const pref: FoodPreference = { kind, itemType: "alergeno", itemId: a, label: ALLERGEN_LABEL[a] };
              return <Pick key={a} on={selected.has(keyOf(pref))} label={ALLERGEN_LABEL[a][0].toUpperCase() + ALLERGEN_LABEL[a].slice(1)} onClick={() => toggle(pref)} />;
            })}
          </div>
        </>
      )}

      {foodKind && (
        <>
          <div className="mt-4 flex items-center gap-2 rounded-2xl bg-surface-2 px-3">
            <Search className="size-4 text-ink-3" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar un alimento (ej. palta, merluza)"
              aria-label="Buscar alimento para tus preferencias"
              className="h-11 min-w-0 flex-1 bg-transparent text-[14px] outline-none"
            />
            {q && (
              <button aria-label="Borrar búsqueda" onClick={() => setQ("")} className="grid size-9 place-items-center text-ink-3">
                <X className="size-4" />
              </button>
            )}
          </div>
          {!q && (
            <div className="-mx-1 mt-2 flex gap-2 overflow-x-auto px-1 pb-1">
              {Object.entries(CATEGORY_LABEL).map(([id, label]) => (
                <button
                  key={id}
                  onClick={() => setCategory(category === id ? null : id)}
                  className={cx("h-9 shrink-0 rounded-full border px-3 text-[12px] font-semibold", category === id ? "border-accent-strong bg-accent text-accent-ink" : "border-line bg-surface")}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          {!q && category && categoryKind && (
            <div className="mt-2">
              <Pick
                on={selected.has(`${kind}|categoria|${category}`)}
                label={`Toda la categoría: ${CATEGORY_LABEL[category]}`}
                onClick={() => toggle({ kind, itemType: "categoria", itemId: category, label: CATEGORY_LABEL[category] })}
              />
            </div>
          )}
          <div className="mt-2 flex flex-wrap gap-2" data-testid="resultados-preferencias">
            {results.map((f) => {
              const pref: FoodPreference = { kind, itemType: "alimento", itemId: f.id, label: f.name };
              return <Pick key={f.id} on={selected.has(keyOf(pref))} label={f.name} onClick={() => toggle(pref)} />;
            })}
          </div>
          {q.trim().length >= 2 && (
            <button
              onClick={() => {
                toggle({ kind, itemType: "texto", itemId: q.trim().toLowerCase().slice(0, 60), label: q.trim().slice(0, 60) });
                setQ("");
              }}
              className="mt-2 inline-flex min-h-10 items-center gap-1 rounded-full bg-surface-2 px-3 text-[13px] font-semibold"
            >
              <Plus className="size-3.5" /> Agregar «{q.trim().slice(0, 60)}» como texto
            </button>
          )}
          {q.trim() && results.length === 0 && <p className="mt-2 px-1 text-[12px] text-ink-3">No está en el catálogo. Puedes agregarlo como texto.</p>}
        </>
      )}

      {(kind === "alergia" || kind === "intolerancia") && (
        <p className="mt-4 flex gap-2 rounded-2xl bg-surface-2 p-3 text-[12px] leading-snug text-ink-2">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          Lo que escribas como texto y no reconozcamos no se puede asegurar en el plan. Los productos elaborados pueden cambiar de receta: revisa
          siempre la etiqueta. No garantizamos ausencia de trazas ni de contaminación cruzada.
        </p>
      )}
    </div>
  );
}

function Pick({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={on}
      className={cx(
        "inline-flex min-h-10 items-center gap-1 rounded-full border px-3 text-left text-[13px] font-medium",
        on ? "border-accent-strong bg-accent text-accent-ink" : "border-line bg-surface",
      )}
    >
      {on && <Check className="size-3.5" />}
      {label}
    </button>
  );
}

/** Resumen corto para mostrar en Perfil. */
export function prefsSummary(v: FoodPreference[]) {
  const n = (k: PrefKind) => v.filter((p) => p.kind === k && p.itemType !== "ninguno").length;
  const parts = [
    n("alergia") && `${n("alergia")} alergia${n("alergia") > 1 ? "s" : ""}`,
    n("intolerancia") && `${n("intolerancia")} intolerancia${n("intolerancia") > 1 ? "s" : ""}`,
    n("no_consumo") && `${n("no_consumo")} no consume`,
    n("no_gusta") && `${n("no_gusta")} no le gusta${n("no_gusta") > 1 ? "n" : ""}`,
    n("encanta") + n("mantener") && `${n("encanta") + n("mantener")} favorito${n("encanta") + n("mantener") > 1 ? "s" : ""}`,
    n("patron") && v.filter((p) => p.kind === "patron" && p.itemType === "patron").map((p) => labelOf(p)).join(", "),
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : v.length ? "Sin restricciones declaradas" : "Sin completar";
}
