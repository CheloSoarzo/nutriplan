// Cliente del Modo vida real (fase C3): despensa, sobras, precios, presupuesto, cocina con lo que tienes, comer
// afuera y meal prep. Nada se muestra como guardado hasta que el servidor lo confirma.
"use client";

import type { KitchenOption } from "@/core/kitchen";
import type { EatOutOption } from "@/core/eat-out";
import type { PrepOptions, PrepPlan } from "@/core/meal-prep";
import type { LeftoverWindow, PantryState } from "@/core/food-safety";
import type { PantryRow, LeftoverRow } from "@/server/kitchen-data";
import { call, newKey } from "./plan-client";

export type { KitchenOption, EatOutOption, PrepPlan, PrepOptions };
export type PantryView = PantryRow & { state: PantryState | null; stateText: string | null };
export type LeftoverView = LeftoverRow & { window: LeftoverWindow | null };
export type PriceView = { id: string; foodId: string | null; name: string; priceClp: number; unitLabel: string | null; grams: number | null; observedOn: string; store: string | null; region: string | null; source: string };
export type BudgetView = { period: "diario" | "semanal" | "mensual"; amountClp: number; version: number } | null;

export const PANTRY_CHANGED = "e4f-pantry-changed";
const changed = () => window.dispatchEvent(new Event(PANTRY_CHANGED));

export const getPantry = () => call<{ items: PantryView[]; leftovers: LeftoverView[]; storage: Record<string, string>; sources: { title: string; url: string }[] }>("/api/pantry");
export async function addPantry(body: { foodId?: string; name?: string; quantity?: number | null; unit?: "g" | "ml" | "unidad"; expiresOn?: string | null; location?: string | null; source?: string }) {
  const r = await call<{ item: PantryView; duplicate: boolean }>("/api/pantry", { method: "POST", body: JSON.stringify({ ...body, idempotencyKey: newKey("pan") }) });
  if (r.ok) changed();
  return r;
}
export async function patchPantry(id: string, body: Record<string, unknown> & { version: number }) {
  const r = await call<{ item: PantryView }>(`/api/pantry/${id}`, { method: "PATCH", body: JSON.stringify(body) });
  if (r.ok) changed();
  return r;
}
export async function deletePantry(id: string) {
  const r = await call<{ ok: true }>(`/api/pantry/${id}`, { method: "DELETE" });
  if (r.ok) changed();
  return r;
}
export async function addLeftover(body: { name?: string; recipeId?: string | null; portions?: number | null; grams?: number | null; preparedOn: string | null; storage: string; excludeFromPlan?: boolean }) {
  const r = await call<{ leftover: LeftoverView; duplicate: boolean }>("/api/leftovers", { method: "POST", body: JSON.stringify({ ...body, idempotencyKey: newKey("sob") }) });
  if (r.ok) changed();
  return r;
}
export async function patchLeftover(id: string, body: Record<string, unknown> & { version: number }) {
  const r = await call<{ leftover: LeftoverView }>(`/api/leftovers/${id}`, { method: "PATCH", body: JSON.stringify(body) });
  if (r.ok) changed();
  return r;
}
export async function deleteLeftover(id: string) {
  const r = await call<{ ok: true }>(`/api/leftovers/${id}`, { method: "DELETE" });
  if (r.ok) changed();
  return r;
}
export const getPrices = () => call<{ prices: PriceView[]; budget: BudgetView }>("/api/prices");
export const addPrice = (body: { foodId?: string; name?: string; priceClp: number; unitLabel?: string | null; grams?: number | null; store?: string | null; observedOn?: string }) =>
  call<{ price: PriceView }>("/api/prices", { method: "POST", body: JSON.stringify(body) });
export const deletePrice = (id: string) => call<{ ok: true }>(`/api/prices/${id}`, { method: "DELETE" });
export const putBudget = (body: { period?: string; amountClp: number | null; version?: number }) => call<{ budget: BudgetView }>("/api/budget", { method: "PUT", body: JSON.stringify(body) });

export type MealTarget = { ref: string; date: string; title: string; kcal: number } | null;
export const kitchen = (body: { moment?: string; maxActive?: number | null; ref?: string; grupo?: boolean }) =>
  call<{ pantryCount: number; expired: string[]; target: MealTarget; options: KitchenOption[]; note: string }>("/api/kitchen", { method: "POST", body: JSON.stringify(body) });
export const eatOut = (body: { place: string; menu?: string; ref?: string }) =>
  call<{ place: string; label: string; tip: string; target: MealTarget; options: EatOutOption[]; unmatched: string[]; matched: { text: string; food: string }[]; notes: string[] }>("/api/eat-out", {
    method: "POST",
    body: JSON.stringify(body),
  });
export type PrepResult = { id: string | null; planId: string; version: number; start: string; end: string; inputs: PrepOptions; result: PrepPlan; duplicate: boolean };
export const mealPrep = (body: Record<string, unknown>, save = false) =>
  call<PrepResult>("/api/meal-prep", { method: "POST", body: JSON.stringify({ ...body, save, ...(save ? { idempotencyKey: newKey("prep") } : {}) }) });
export const transferPurchases = (plan: string, ids?: string[]) => call<{ moved: string[] }>("/api/shopping/transfer", { method: "POST", body: JSON.stringify({ plan, ids }) });

export const clp = (n: number) => `$${Math.round(n).toLocaleString("es-CL")}`;
