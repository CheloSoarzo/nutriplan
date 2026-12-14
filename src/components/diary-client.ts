"use client";
// Cliente del diario (fase B). El servidor es la fuente de verdad: después de cada escritura confirmada se avisa a
// todas las pantallas abiertas (Hoy, Diario, asistente) para que muestren el balance recalculado. También se vuelve
// a pedir al volver a la app o recuperar la conexión (cambios hechos en otro dispositivo).
import { useCallback, useEffect, useRef, useState } from "react";
import type { DaySummary, MealView } from "@/server/meals";
import type { FoodData } from "@/core/meal-log";
import type { WaterEntry } from "@/server/water";

export type { DaySummary, MealView, WaterEntry };

const EVENT = "e4f:diary";

/** Avisa que cambió el diario (opcionalmente con los días ya recalculados por el servidor). */
export function diaryChanged(days: (DaySummary | null | undefined)[] = []) {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: days.filter(Boolean) }));
}

export type ApiResult<T> = { ok: true; data: T } | { ok: false; status: number; error: string; data?: Record<string, unknown> };

async function call<T>(url: string, init?: RequestInit): Promise<ApiResult<T>> {
  try {
    const r = await fetch(url, {
      cache: "no-store",
      ...init,
      headers: init?.body ? { "Content-Type": "application/json" } : undefined,
    });
    const j = (await r.json().catch(() => null)) as Record<string, unknown> | null;
    if (!r.ok) return { ok: false, status: r.status, error: (j?.error as string) ?? "No pudimos completar la acción.", data: j ?? undefined };
    return { ok: true, data: j as T };
  } catch {
    return { ok: false, status: 0, error: "Sin conexión. Revisa tu internet e inténtalo de nuevo." };
  }
}

/** Clave única por intento de guardado: un doble toque o un reintento no duplica la comida. */
export const newKey = (prefix = "m") =>
  `${prefix}:${typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`}`;

export type MealItemDraft = { ref: string; quantity: number; unit: "g" | "ml" | "unidad" | "porcion" };
export type MealDraft = {
  date: string;
  time?: string | null;
  slot: string;
  origin: "manual" | "texto" | "plan" | "asistente" | "foto";
  plannedMealId?: string | null;
  title?: string | null;
  idempotencyKey: string;
  items?: MealItemDraft[];
};

/** Guarda con reintentos cortos si se cae la conexión (la misma clave evita duplicados). */
export async function saveMeal(draft: MealDraft) {
  let last: ApiResult<{ meal: MealView; duplicate: boolean; day: DaySummary }> | null = null;
  for (const wait of [0, 1000, 3000]) {
    if (wait) await new Promise((r) => setTimeout(r, wait));
    last = await call("/api/meals", { method: "POST", body: JSON.stringify(draft) });
    if (last.ok || last.status !== 0) break;
  }
  if (last?.ok) diaryChanged([last.data.day]);
  return last!;
}

export async function updateMeal(id: string, version: number, patch: Partial<MealDraft>) {
  const r = await call<{ meal: MealView; days: DaySummary[] }>(`/api/meals/${id}`, { method: "PATCH", body: JSON.stringify({ ...patch, version }) });
  if (r.ok) diaryChanged(r.data.days);
  return r;
}

export async function deleteMeal(id: string, version?: number) {
  const r = await call<{ ok: true; day: DaySummary | null }>(`/api/meals/${id}${version ? `?version=${version}` : ""}`, { method: "DELETE" });
  if (r.ok) diaryChanged([r.data.day]);
  return r;
}

export const getMeal = (id: string) => call<{ meal: MealView }>(`/api/meals/${id}`);

/** Ficha de un alimento como la entrega el servidor (catálogo o propio). */
export type FoodCardView = FoodData & {
  id: string;
  category: string;
  subcategory?: string;
  portions?: { name: string; g: number }[];
  allergens?: { contains: string[]; mayContain: string[]; info: "completa" | "incompleta" };
  verification?: string;
  usable?: boolean;
  custom?: boolean;
};
export type FoodSearchView = { foods: FoodCardView[]; favorites: FoodCardView[]; frequent: FoodCardView[]; recent: string[] };

export const searchFoods = (q: string, category?: string | null) =>
  call<FoodSearchView>(`/api/foods?q=${encodeURIComponent(q)}${category ? `&categoria=${encodeURIComponent(category)}` : ""}`);

/** Fichas por referencia (catalog:… / custom:…) para mostrar y calcular la vista previa. */
export const foodCards = (refs: string[]) => call<{ foods: FoodCardView[] }>(`/api/foods?refs=${encodeURIComponent(refs.join(","))}`);

/** Guarda la búsqueda en el historial de la persona (no bloquea nada si falla). */
export const rememberSearch = (busqueda: string, ref: string | null) =>
  call<{ ok: true }>("/api/foods", { method: "POST", body: JSON.stringify({ busqueda, ref }) });
export const clearSearchHistory = () => call<{ ok: true }>("/api/foods?historial=1", { method: "DELETE" });

export type FavoriteView = {
  id: string;
  kind: "alimento" | "comida";
  name: string;
  foodRef: string | null;
  slot: string | null;
  items: MealItemDraft[] | null;
  version: number;
  updatedAt: string;
};
export const listFavorites = () => call<{ favorites: FavoriteView[] }>("/api/favorites");
export const getFavorite = (id: string) => call<{ favorite: FavoriteView }>(`/api/favorites/${id}`);
export const addFavoriteFood = (ref: string) => call<{ favorite: FavoriteView; duplicate: boolean }>("/api/favorites", { method: "POST", body: JSON.stringify({ kind: "alimento", ref }) });
export const removeFavoriteFood = (ref: string) => call<{ ok: true }>(`/api/favorites?ref=${encodeURIComponent(ref)}`, { method: "DELETE" });
export const addFavoriteMeal = (name: string, slot: string | null, items: MealItemDraft[]) =>
  call<{ favorite: FavoriteView; duplicate: boolean }>("/api/favorites", { method: "POST", body: JSON.stringify({ kind: "comida", name, slot, items }) });
export const updateFavoriteMeal = (id: string, version: number, patch: { name?: string; slot?: string | null; items?: MealItemDraft[] }) =>
  call<{ favorite: FavoriteView }>(`/api/favorites/${id}`, { method: "PATCH", body: JSON.stringify({ ...patch, version }) });
export const removeFavorite = (id: string) => call<{ ok: true }>(`/api/favorites/${id}`, { method: "DELETE" });

export const createFood = (input: Record<string, unknown>) => call<{ food: FoodData }>("/api/foods", { method: "POST", body: JSON.stringify(input) });

export async function addWater(date: string, ml: number, label: string | null) {
  const r = await call<{ entry: WaterEntry }>("/api/water", { method: "POST", body: JSON.stringify({ date, ml, label, idempotencyKey: newKey("w") }) });
  if (r.ok) diaryChanged();
  return r;
}

export async function updateWater(id: string, version: number, ml: number) {
  const r = await call<{ entry: WaterEntry }>(`/api/water/${id}`, { method: "PATCH", body: JSON.stringify({ version, ml }) });
  if (r.ok) diaryChanged();
  return r;
}

export async function deleteWater(id: string) {
  const r = await call<{ ok: true }>(`/api/water/${id}`, { method: "DELETE" });
  if (r.ok) diaryChanged();
  return r;
}

/** Resumen del día desde el servidor, siempre al día después de cada cambio. */
export function useDaySummary(date: string) {
  const [day, setDay] = useState<DaySummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  // Un pedido que falla una vez (red móvil, navegación que lo aborta) no puede dejar la pantalla sin datos para
  // siempre: con el resumen en null, «Me la comí tal cual» quedaba deshabilitado (hallazgo de WebKit en CI, 13/12).
  // Se reintenta 3 veces con espera creciente; un éxito o un cambio de fecha corta los reintentos.
  const retry = useRef<{ n: number; t?: ReturnType<typeof setTimeout> }>({ n: 0 });
  const load = useCallback(async () => {
    clearTimeout(retry.current.t);
    const r = await call<{ day: DaySummary }>(`/api/day?date=${date}`);
    if (r.ok) {
      retry.current.n = 0;
      setDay(r.data.day);
      setError(null);
    } else {
      setError(r.error);
      if (retry.current.n < 3) {
        retry.current.n += 1;
        retry.current.t = setTimeout(() => void load(), 1000 * retry.current.n);
      }
    }
    setLoading(false);
  }, [date]);
  useEffect(() => {
    setLoading(true);
    setDay((d) => (d?.date === date ? d : null));
    retry.current.n = 0;
    void load();
    const onChange = (e: Event) => {
      const fresh = ((e as CustomEvent).detail as DaySummary[] | undefined)?.find((d) => d.date === date);
      if (fresh) setDay(fresh);
      else void load();
    };
    const vis = () => document.visibilityState === "visible" && void load();
    window.addEventListener(EVENT, onChange);
    window.addEventListener("online", load);
    document.addEventListener("visibilitychange", vis);
    const r = retry.current;
    return () => {
      clearTimeout(r.t);
      r.n = 99;
      window.removeEventListener(EVENT, onChange);
      window.removeEventListener("online", load);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [date, load]);
  return { day, error, loading, reload: load };
}
