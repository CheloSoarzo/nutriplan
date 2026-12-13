// Cliente de minutas (fase C2): llamadas a /api/plans y /api/shopping, y conversión de un día guardado al formato
// de las pantallas. Nada se da por guardado hasta que el servidor lo confirma.
"use client";

import type { PlanDayOut, PlanMeal, MealOption, FoodOption } from "@/core/planner";
import type { PlanSummary, PlanView, ShoppingItem } from "@/server/plans";
import type { BudgetCheck, CostEstimate } from "@/core/budget";
import type { PlanDay, PlannedMeal } from "@/mocks/plan";
import { registerSnapshotFoods } from "@/mocks/catalog";

export type { PlanSummary, PlanView, ShoppingItem, MealOption, FoodOption, PlanDayOut, PlanMeal };
export type PersistedDay = PlanDayOut & { planId: string; version: number; refs: string[] };

export const PLANS_CHANGED = "e4f-plans-changed";
export const plansChanged = () => window.dispatchEvent(new Event(PLANS_CHANGED));

const SLOT: Record<string, PlannedMeal["slot"]> = {
  desayuno: "Desayuno",
  colacion: "Colación",
  almuerzo: "Almuerzo",
  once: "Once",
  cena: "Cena",
  post: "Colación",
  durante: "Durante",
};

/** Registra los valores de la foto guardada para que las pantallas sumen igual que el servidor. */
export function registerDays(days: PlanDayOut[]) {
  const foods = new Map<string, { id: string; name: string; per100: { kcal: number; protein: number; carbs: number; fat: number }; usualPortion: number; unit?: "ml" }>();
  for (const d of days)
    for (const m of d.meals)
      for (const it of m.items)
        if (it.grams > 0 && !foods.has(it.foodId)) {
          const k = 100 / it.grams;
          foods.set(it.foodId, {
            id: it.foodId,
            name: it.name,
            per100: { kcal: it.kcal * k, protein: it.protein * k, carbs: it.carbs * k, fat: it.fat * k },
            usualPortion: it.grams,
            ...(it.basis === "ml" ? { unit: "ml" as const } : {}),
          });
        }
  registerSnapshotFoods([...foods.values()]);
}

/** Día guardado → formato de las pantallas (Hoy, Plan, Diario, Comida). */
export function toPlanDay(d: PersistedDay): PlanDay {
  return {
    date: d.date,
    weekday: d.weekday,
    short: d.weekday.slice(0, 3),
    type: d.type,
    target: d.target,
    trainings: d.trainings.map((t, i) => ({ id: `pl-${i}`, date: d.date, sport: t.sport, time: t.time, durationMin: t.durationMin, done: false })),
    meals: d.meals.map((m, i) => ({
      id: d.refs[i],
      slot: SLOT[m.slot] ?? "Colación",
      time: m.time,
      title: m.slot === "post" ? `Recuperación: ${m.title.charAt(0).toLowerCase()}${m.title.slice(1)}` : m.title,
      items: m.items.map((it) => ({ foodId: it.foodId, grams: it.grams, measure: it.measure, state: it.state })),
      note: m.note,
      persisted: {
        planId: d.planId,
        version: d.version,
        idx: m.idx,
        label: m.label,
        locked: m.locked,
        recipeId: m.recipeId,
        instructions: m.instructions,
        minutes: m.minutes,
        activeMinutes: m.activeMinutes,
        difficulty: m.difficulty,
        portable: m.portable,
      },
    })),
    notices: d.notices.length ? d.notices : undefined,
    persisted: { planId: d.planId, version: d.version, status: d.status },
  };
}

type Ok<T> = { ok: true } & T;
type Fail = { ok: false; error: string; status: number; problems?: string[]; currentVersion?: number };

export async function call<T>(url: string, init?: RequestInit): Promise<Ok<T> | Fail> {
  try {
    const r = await fetch(url, { cache: "no-store", ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
    const j = await r.json().catch(() => null);
    if (!r.ok) return { ok: false, error: j?.error ?? "No pudimos completar la acción. Inténtalo de nuevo.", status: r.status, problems: j?.problems, currentVersion: j?.currentVersion };
    return { ok: true, ...(j as T) };
  } catch {
    return { ok: false, error: "Sin conexión. Revisa tu internet e inténtalo de nuevo.", status: 0 };
  }
}

export const newKey = (p: string) => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export async function fetchPlanDays(from: string, to: string) {
  return call<{ days: PersistedDay[] }>(`/api/plans?desde=${from}&hasta=${to}`);
}
export async function listPlans() {
  return call<{ plans: PlanSummary[] }>("/api/plans");
}
export async function getPlan(id: string, version?: number) {
  return call<{ plan: PlanView }>(`/api/plans/${id}${version ? `?version=${version}` : ""}`);
}
export type GenerateBody = {
  period: "dia" | "semana" | "quincena" | "mes";
  start: string;
  slots: { slot: string; time: string }[];
  variety: "poca" | "media" | "mucha";
  cookMinutes: number | null;
  include: string[];
  idempotencyKey: string;
  share?: "almuerzo" | "parejo";
  reuse?: boolean;
  usePantry?: boolean;
  useLeftovers?: boolean;
  budget?: "bajo" | "medio" | "alto";
};
export async function generatePlan(body: GenerateBody) {
  const r = await call<{ plan: PlanView; duplicate: boolean; ms: number }>("/api/plans", { method: "POST", body: JSON.stringify(body) });
  if (r.ok) plansChanged();
  return r;
}
export type OpBody = Record<string, unknown> & { op: string; baseVersion: number };
export async function previewOp(planId: string, body: OpBody) {
  return call<{ plan: PlanView; preview: { before: PlanDayOut[]; after: PlanDayOut[]; changes: string[] } }>(`/api/plans/${planId}`, { method: "PATCH", body: JSON.stringify({ ...body, preview: true }) });
}
export async function applyOp(planId: string, body: OpBody) {
  const r = await call<{ plan: PlanView; duplicate: boolean }>(`/api/plans/${planId}`, { method: "PATCH", body: JSON.stringify({ ...body, opKey: body.opKey ?? newKey("op") }) });
  if (r.ok) plansChanged();
  return r;
}
export async function archivePlan(planId: string) {
  const r = await call<{ ok: true }>(`/api/plans/${planId}`, { method: "DELETE" });
  if (r.ok) plansChanged();
  return r;
}
export async function mealOptions(ref: string, quick = false, extra: { maxActive?: number | null; portable?: boolean } = {}) {
  return call<{ meal: PlanMeal; date: string; planId: string; version: number; currentVersion: number; meals: MealOption[]; foods: { item: number; foodId: string; options: FoodOption[] }[] }>(
    `/api/plans/meal?ref=${encodeURIComponent(ref)}${quick ? "&rapida=1" : ""}${extra.maxActive != null ? `&activo=${extra.maxActive}` : ""}${extra.portable ? "&llevar=1" : ""}`,
  );
}
export async function getShopping(planId?: string) {
  return call<{ plan: PlanSummary | null; items: ShoppingItem[]; cost?: CostEstimate & { check: BudgetCheck } }>(`/api/shopping${planId ? `?plan=${planId}` : ""}`);
}
export async function addShopping(planId: string, name: string, qtyText: string) {
  return call<{ item: ShoppingItem }>("/api/shopping", { method: "POST", body: JSON.stringify({ plan: planId, name, qtyText }) });
}
export async function patchShopping(id: string, body: { version: number; checked?: boolean; atHome?: boolean; qtyText?: string | null; buyText?: string | null; priceClp?: number | null }) {
  return call<{ item: ShoppingItem }>(`/api/shopping/${id}`, { method: "PATCH", body: JSON.stringify(body) });
}
export async function deleteShopping(id: string) {
  return call<{ ok: true }>(`/api/shopping/${id}`, { method: "DELETE" });
}
export async function setUnitWeight(foodId: string, name: string, grams: number) {
  return call<{ unit: { foodId: string; name: string; grams: number } }>("/api/foods/units", { method: "PUT", body: JSON.stringify({ foodId, name, grams }) });
}

/** «+12 kcal · −3 g proteína»: diferencia de un cambio, en palabras cortas. */
export function deltaText(d: { kcal: number; protein: number; carbs: number; fat: number }, opts: { kcal?: boolean } = {}) {
  const s = (n: number, u: string, label: string) => (Math.abs(n) < (u === "kcal" ? 5 : 1) ? null : `${n > 0 ? "+" : "−"}${Math.abs(Math.round(n))} ${u}${label}`);
  return [opts.kcal === false ? null : s(d.kcal, "kcal", ""), s(d.protein, "g", " proteína"), s(d.carbs, "g", " carbos"), s(d.fat, "g", " grasas")].filter(Boolean).join(" · ") || "Prácticamente igual";
}
