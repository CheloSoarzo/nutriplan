// Meal prep inteligente (fase C3). Código puro y determinista, sin IA: agrupa las preparaciones de la minuta por
// sesión de cocina, consolida tareas (lavar y cortar, legumbres, arroz y granos, proteínas, porciones, frío) y
// respeta la referencia de conservación: refrigerado hasta 3 días después de cocinar; más allá, congelar (si la
// persona lo acepta y tiene congelador) o cocinar ese mismo día.
import { addDays } from "./dates";
import { FRIDGE_DAYS, STORAGE_TEXT } from "./food-safety";
import type { Catalog, PlanDayOut, RecipeBook } from "./planner";
import { cookingAmount } from "./plan-shopping";

export type PrepOptions = {
  /** Días en que la persona puede cocinar (fechas). */
  cookDays: string[];
  /** Minutos disponibles por sesión. */
  minutes: number;
  /** Máximo de preparaciones distintas por sesión. */
  maxPreps: number;
  /** Acepta congelar porciones. */
  freeze: boolean;
  /** Prefiere cocinar a diario lo rápido y adelantar solo lo lento. */
  daily: boolean;
  /** Equipamiento (para saber si hay congelador). Vacío = no respondió (no se supone que falte). */
  equipment?: string[];
};

export type PrepTaskKind = "verduras" | "legumbres" | "granos" | "proteinas" | "porciones" | "frio";
export const TASK_LABEL: Record<PrepTaskKind, string> = {
  verduras: "Lavar y cortar verduras",
  legumbres: "Cocinar legumbres",
  granos: "Preparar arroz, fideos y granos",
  proteinas: "Cocinar proteínas",
  porciones: "Dividir en porciones",
  frio: "Refrigerar o congelar",
};

/** `grams` es el peso cocido de la minuta; `raw` (fase E1) es el peso crudo estimado para cocinarlo, si cambia. */
export type PrepItem = { foodId: string; name: string; grams: number; raw?: { name: string; grams: number } | null };
export type PrepTask = { kind: PrepTaskKind; label: string; items: PrepItem[]; minutes: number; note: string };
/** «Lentejas cocidas 540 g (≈ 220 g de lentejas secas)»: misma regla en la app y en el PDF. */
const nf = (n: number) => n.toLocaleString("es-CL");
export const prepItemText = (i: PrepItem) => `${i.name} ${nf(i.grams)} g${i.raw ? ` (≈ ${nf(i.raw.grams)} g de ${i.raw.name.charAt(0).toLowerCase()}${i.raw.name.slice(1)})` : ""}`;
/** Un uso de la preparación: una comida de la minuta. `servings` = porciones de esa comida (en grupo, una por persona). */
export type PrepUse = { date: string; label: string; storage: "refrigerador" | "congelador"; thawOn?: string; servings: number };
export type Preparation = { recipeId: string; title: string; portions: number; uses: PrepUse[]; activeMinutes: number; storage: string[] };
export type PrepSession = { date: string; minutes: number; tasks: PrepTask[]; preparations: Preparation[] };
export type PrepPlan = {
  sessions: PrepSession[];
  /** Comidas que se cocinan el mismo día (no caben, no conviene adelantarlas o quedarían fuera de la referencia). */
  sameDay: { date: string; label: string; title: string; reason: string }[];
  storage: string[];
};

const LEGUME = /^(lentejas|porotos|garbanzos|arvejas_partidas|habas_secas|soya_cocida)/;
const GRAIN = /^(arroz|fideos|quinoa|cuscus|bulgur|cebada|mijo|mote)/;
const PROTEIN_CATS = new Set(["carnes", "pescados_mariscos"]);
const VEG_CATS = new Set(["verduras", "frutas"]);

function taskKind(foodId: string, category: string, state: string): PrepTaskKind | null {
  if (LEGUME.test(foodId) && state !== "procesado") return "legumbres";
  if (GRAIN.test(foodId) && state === "cocido") return "granos";
  if (PROTEIN_CATS.has(category) && state === "cocido") return "proteinas";
  if (VEG_CATS.has(category) && (state === "crudo" || state === "cocido") && !/^(platano|manzana|pera|naranja|mandarina|kiwi|uva|frutilla|arandano|palta)$/.test(foodId)) return "verduras";
  return null;
}

/** Minutos activos estimados por tarea consolidada (la cocción larga corre sola: no se cuenta entera). */
const TASK_MINUTES: Record<PrepTaskKind, (grams: number) => number> = {
  verduras: (g) => Math.min(30, Math.round(5 + g / 150)),
  legumbres: () => 15,
  granos: () => 10,
  proteinas: (g) => Math.min(35, Math.round(10 + g / 120)),
  porciones: (n) => Math.min(20, Math.round(3 + n * 1.5)),
  frio: () => 5,
};

export function planMealPrep(days: PlanDayOut[], book: RecipeBook, foods: Catalog, o: PrepOptions): PrepPlan {
  const hasFreezer = !o.equipment?.length || o.equipment.includes("congelador");
  const freeze = o.freeze && hasFreezer;
  const cookDays = [...new Set(o.cookDays)].sort();
  const byRecipe = new Map<string, { title: string; uses: { date: string; label: string; servings: number; items: PlanDayOut["meals"][number]["items"] }[]; active: number; lotes: boolean }>();
  const sameDay: PrepPlan["sameDay"] = [];
  for (const d of days)
    for (const m of d.meals) {
      const r = m.recipeId ? book.recetas.find((x) => x.id === m.recipeId) : null;
      if (!r || m.slot === "durante") continue;
      // A diario: lo rápido (≤ 15 min activos) se cocina el mismo día; se adelanta lo que es por lotes.
      if (!r.lotes || (o.daily && r.activo <= 15)) {
        if (r.activo > 5) sameDay.push({ date: d.date, label: m.label, title: m.title, reason: r.lotes ? "Rápida: conviene cocinarla el mismo día." : "No conviene prepararla con anticipación." });
        continue;
      }
      const e = byRecipe.get(r.id) ?? { title: r.nombre, uses: [], active: r.activo, lotes: r.lotes };
      e.uses.push({ date: d.date, label: m.label, servings: Math.max(1, Math.round(m.servings ?? 1)), items: m.items });
      byRecipe.set(r.id, e);
    }
  const sessions = new Map<string, { preps: Preparation[]; minutes: number; items: Map<string, { kind: PrepTaskKind; foodId: string; name: string; grams: number }> }>();
  // Las preparaciones con más porciones primero: son las que más tiempo ahorran.
  const ordered = [...byRecipe.entries()].sort((a, b) => b[1].uses.length - a[1].uses.length || a[0].localeCompare(b[0]));
  for (const [id, e] of ordered) {
    const groups = new Map<string, PrepUse[]>();
    for (const u of e.uses) {
      const session = [...cookDays].reverse().find((c) => c <= u.date);
      if (!session) {
        sameDay.push({ date: u.date, label: u.label, title: e.title, reason: "No hay una sesión de cocina antes de este día." });
        continue;
      }
      const gap = Math.round((Date.parse(`${u.date}T12:00:00Z`) - Date.parse(`${session}T12:00:00Z`)) / 86_400_000);
      if (gap <= FRIDGE_DAYS.min) groups.set(session, [...(groups.get(session) ?? []), { date: u.date, label: u.label, storage: "refrigerador", servings: u.servings }]);
      else if (freeze) groups.set(session, [...(groups.get(session) ?? []), { date: u.date, label: u.label, storage: "congelador", thawOn: addDays(u.date, -1), servings: u.servings }]);
      else sameDay.push({ date: u.date, label: u.label, title: e.title, reason: `Quedaría ${gap} días refrigerada (la referencia es 3 a 4): cocínala ese día o acepta congelar.` });
    }
    for (const [session, uses] of groups) {
      const s = sessions.get(session) ?? { preps: [] as Preparation[], minutes: 0, items: new Map<string, { kind: PrepTaskKind; foodId: string; name: string; grams: number }>() };
      const servings = uses.reduce((a, u) => a + u.servings, 0);
      const extra = e.active + servings * 1.5;
      if (s.preps.length >= o.maxPreps || s.minutes + extra > o.minutes) {
        for (const u of uses) sameDay.push({ date: u.date, label: u.label, title: e.title, reason: "No cabe en el tiempo o en la cantidad de preparaciones de esa sesión." });
        continue;
      }
      s.minutes += extra;
      const storage = [STORAGE_TEXT.refrigerar, uses.some((u) => u.storage === "congelador") ? `${STORAGE_TEXT.congelar} ${STORAGE_TEXT.descongelar}` : STORAGE_TEXT.consumir, STORAGE_TEXT.recalentar];
      // Porciones = suma de las porciones de cada comida (en grupo, una por persona), no la cantidad de comidas.
      s.preps.push({ recipeId: id, title: e.title, portions: servings, uses, activeMinutes: e.active, storage });
      for (const u of e.uses.filter((x) => uses.some((y) => y.date === x.date && y.label === x.label)))
        for (const it of u.items) {
          const f = foods.get(it.foodId);
          const kind = f ? taskKind(f.id, f.category, f.state) : null;
          if (!kind) continue;
          const key = `${kind}|${it.foodId}`;
          const prev = s.items.get(key);
          s.items.set(key, { kind, foodId: it.foodId, name: f!.name, grams: (prev?.grams ?? 0) + it.grams });
        }
      sessions.set(session, s);
    }
  }
  const out: PrepSession[] = [...sessions.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, s]) => {
      const tasks: PrepTask[] = [];
      for (const kind of ["verduras", "legumbres", "granos", "proteinas"] as PrepTaskKind[]) {
        const items = [...s.items.values()]
          .filter((i) => i.kind === kind)
          .map(({ foodId, name, grams }) => {
            const r = cookingAmount(foodId, grams, book, foods);
            return { foodId, name, grams: Math.round(grams), raw: r ? { name: r.raw.name, grams: r.grams } : null };
          });
        if (!items.length) continue;
        const grams = items.reduce((a, i) => a + i.grams, 0);
        tasks.push({ kind, label: TASK_LABEL[kind], items, minutes: TASK_MINUTES[kind](grams), note: NOTE[kind] });
      }
      const portions = s.preps.reduce((a, p) => a + p.portions, 0);
      tasks.push({ kind: "porciones", label: TASK_LABEL.porciones, items: [], minutes: TASK_MINUTES.porciones(portions), note: `${portions} porciones en envases rotulados con nombre y fecha.` });
      tasks.push({ kind: "frio", label: TASK_LABEL.frio, items: [], minutes: TASK_MINUTES.frio(0), note: `${STORAGE_TEXT.refrigerar}${s.preps.some((p) => p.uses.some((u) => u.storage === "congelador")) ? " Lo que se come en más de 3 días va al congelador." : ""}` });
      return { date, minutes: Math.round(tasks.reduce((a, t) => a + t.minutes, 0)), tasks, preparations: s.preps };
    });
  return { sessions: out, sameDay: sameDay.sort((a, b) => a.date.localeCompare(b.date)), storage: Object.values(STORAGE_TEXT) };
}

const NOTE: Record<PrepTaskKind, string> = {
  verduras: "Lava bajo el chorro de agua; seca y guarda en envases tapados. La lechuga y el tomate se cortan mejor el mismo día.",
  legumbres: "Si son secas: remojo la noche anterior, bota el agua y hierve a fuego vivo 10 minutos antes de seguir a fuego bajo.",
  granos: "Enfría rápido (extiéndelo en una fuente baja) y refrigera dentro de 2 horas.",
  proteinas: "Aves hasta 74 °C, carne molida hasta 71 °C, cortes enteros y pescado hasta 63 °C en el centro. Usa termómetro: el color no basta.",
  porciones: "",
  frio: "",
};
