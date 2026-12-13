// Cliente de «Comamos juntos» (fase C4): grupo, invitaciones, privacidad, minuta compartida, compras, despensa y
// presupuesto del grupo. Nada se muestra como guardado hasta que el servidor lo confirma. Las porciones de otras
// personas solo llegan si su dueña lo autorizó (lo decide el servidor, no esta pantalla).
"use client";

import type { HouseholdView } from "@/server/households";
import type { MealView } from "@/server/household-plans";
import type { PrepPlan } from "@/core/meal-prep";
import type { PantryRow } from "@/server/kitchen-data";
import { call, newKey } from "./plan-client";

export type { HouseholdView, MealView };
export type TierView = { tier: "individual" | "duo" | "familia"; label: string; priceClpMonth: number; maxMembers: number; salesEnabled: boolean };
export type HhDay = { date: string; weekday: string; meals: MealView[]; notices: string[] };
export type HhPlan = {
  id: string;
  period: "dia" | "semana" | "quincena" | "mes";
  start: string;
  end: string;
  version: number;
  shownVersion: number;
  status: string;
  versionStatus: "vigente" | "invalidada";
  invalidReason: string | null;
  reason: string;
  days: HhDay[];
  responses: { userId: string; name: string; state: "aceptada" | "rechazada" | "pendiente" | "sin_cambios" }[];
  myState: string | null;
  needsMyResponse: boolean;
  lockedKeys: string[];
  versions: { version: number; reason: string; status: string; createdAt: string }[];
  privacy: string;
};
export type HhPlanSummary = { id: string; period: string; start: string; end: string; version: number };
export type HhShopItem = {
  id: string;
  foodId: string | null;
  name: string;
  category: string;
  needed: number | null;
  computedText: string | null;
  qtyText: string | null;
  buyText: string | null;
  priceClp: number | null;
  checked: boolean;
  manual: boolean;
  orphan: boolean;
  estimated: boolean;
  transferred: boolean;
  available: number | null;
  missing: number | null;
  availableText: string | null;
  missingText: string | null;
  version: number;
  updatedBy: string | null;
  updatedAt: string;
};
export type HhShopping = {
  plan: { id: string; start: string; end: string; version: number } | null;
  items: HhShopItem[];
  canEdit: boolean;
  cost: null | {
    knownClp: number;
    complete: boolean;
    withoutPrice: string[];
    coveragePct: number;
    budget: { period: "semanal" | "mensual"; amountClp: number; version: number; forDaysClp: number } | null;
    note: string;
  };
};
export type Preview = { changes: string[]; affectsMe: boolean; note: string };

export const HOUSEHOLD_CHANGED = "e4f-household-changed";
const changed = () => window.dispatchEvent(new Event(HOUSEHOLD_CHANGED));
const json = (method: string, body?: unknown): RequestInit => ({ method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
async function write<T>(url: string, init: RequestInit) {
  const r = await call<T>(url, init);
  if (r.ok) changed();
  return r;
}

// Grupo
export const getHousehold = () => call<{ household: HouseholdView | null; tiers: TierView[] }>("/api/household");
export const createHousehold = (b: { name: string; displayName: string; consent: boolean; tier?: "duo" | "familia" }) => write<{ household: HouseholdView }>("/api/household", json("POST", b));
export const setTier = (tier: "duo" | "familia") => write<{ household: HouseholdView }>("/api/household/tier", json("POST", { tier }));
export const deleteHousehold = (confirmName: string) => write<{ ok: true }>("/api/household", json("DELETE", { confirmName }));
export const updateMe = (b: Record<string, unknown> & { version: number }) => write<{ household: HouseholdView }>("/api/household/me", json("PATCH", b));
export const setPermissions = (userId: string, b: { canEditShopping?: boolean; canEditPantry?: boolean }) => write<{ household: HouseholdView }>(`/api/household/members/${encodeURIComponent(userId)}`, json("PATCH", b));
export const removeMember = (userId: string) => write<{ ok: true }>(`/api/household/members/${encodeURIComponent(userId)}`, json("DELETE"));
export const transferOwnership = (userId: string) => write<{ ok: true }>("/api/household/transfer", json("POST", { userId }));
export const leaveHousehold = () => write<{ ok: true; deleted?: boolean }>("/api/household/leave", json("POST"));

// Invitaciones
export type CreatedInvite = { id: string; channel: "correo" | "enlace" | "codigo"; expiresAt: string; url?: string; code?: string; sentTo?: string };
export const createInvite = (b: { channel: "correo" | "enlace" | "codigo"; email?: string }) => write<CreatedInvite>("/api/household/invites", json("POST", b));
export const revokeInvite = (id: string) => write<{ ok: true }>(`/api/household/invites/${id}`, json("DELETE"));
export type InvitePreview = { groupName: string; ownerName: string; capacity: number; members: number; expiresAt: string; state: string; byEmail: boolean; alreadyInGroup: boolean; consentVersion: string };
export const previewInvite = (secret: { token?: string; code?: string }) => call<InvitePreview>("/api/household/join", json("POST", { ...secret, preview: true }));
export const acceptInvite = (secret: { token?: string; code?: string }, displayName: string, consent: boolean) =>
  write<{ household: HouseholdView }>("/api/household/join", json("POST", { ...secret, displayName, consent }));

// Invitación pendiente: el enlace puede abrirse antes de entrar a la cuenta. Se guarda solo en este navegador, por
// 24 horas, y se borra al usarla (no es información crítica: el servidor valida todo al aceptar).
const PENDING = "e4f-invitacion-pendiente";
export function rememberInvite(token: string) {
  try {
    localStorage.setItem(PENDING, JSON.stringify({ token, at: Date.now() }));
  } catch {}
}
export function pendingInvite(): string | null {
  try {
    const raw = localStorage.getItem(PENDING);
    if (!raw) return null;
    const x = JSON.parse(raw) as { token?: string; at?: number };
    if (!x.token || !x.at || Date.now() - x.at > 86_400_000) {
      localStorage.removeItem(PENDING);
      return null;
    }
    return x.token;
  } catch {
    return null;
  }
}
export function forgetInvite() {
  try {
    localStorage.removeItem(PENDING);
  } catch {}
}
export function tokenFromHash(): string | null {
  if (typeof window === "undefined") return null;
  const m = /[#&]t=([A-Za-z0-9_-]{43})/.exec(window.location.hash);
  return m ? m[1] : null;
}

// Minuta del grupo
export const listHhPlans = () => call<{ plans: HhPlanSummary[] }>("/api/household/plans");
export type HhGenerate = {
  period: "dia" | "semana" | "quincena" | "mes";
  start: string;
  sharing: { default: Record<string, string[]>; days?: Record<string, Record<string, string[]>> };
  variety?: "poca" | "media" | "mucha";
  budget?: "bajo" | "medio" | "alto";
  usePantry?: boolean;
  share?: "almuerzo" | "parejo";
};
export const generateHhPlan = (b: HhGenerate) => write<{ plan: HhPlan; duplicate: boolean }>("/api/household/plans", json("POST", { ...b, idempotencyKey: newKey("hhp") }));
export const getHhPlan = (id: string, version?: number) => call<HhPlan>(`/api/household/plans/${id}${version ? `?version=${version}` : ""}`);
export type SharedOption = { recipeId: string; title: string; minutes: number; activeMinutes: number; fun: boolean };
export type HhOp = { op: string; baseVersion: number; key?: string; preview?: boolean } & Record<string, unknown>;
export const previewHhOp = (id: string, b: HhOp) => call<{ preview: Preview; problems: string[] }>(`/api/household/plans/${id}`, json("PATCH", { ...b, preview: true }));
export const applyHhOp = (id: string, b: HhOp) => write<{ plan: HhPlan; duplicate: boolean; problems: string[] }>(`/api/household/plans/${id}`, json("PATCH", { ...b, opKey: newKey("hop") }));
export const respondHhPlan = (id: string, version: number, decision: "aceptada" | "rechazada") =>
  write<{ plan: HhPlan; duplicate: boolean; applied: number; skipped: string[] }>(`/api/household/plans/${id}/respond`, json("POST", { version, decision, opKey: newKey("hre") }));
export const hhOptions = (id: string, key: string, o: { fun?: boolean; maxActive?: number } = {}) =>
  call<{ options: SharedOption[]; note: string }>(`/api/household/plans/${id}/options?comida=${encodeURIComponent(key)}${o.fun ? "&fun=1" : ""}${o.maxActive != null ? `&activo=${o.maxActive}` : ""}`);
export type Distribution = { date: string; label: string; title: string; servings: number; people: string[]; mine: string[] | null; others: { name: string; items: string[] }[]; hidden: number }[];
export const hhMealPrep = (id: string, b: { cookDays?: string[]; minutes?: number; maxPreps?: number; freeze?: boolean }) =>
  call<{ prep: PrepPlan; distribution: Distribution; plan: { id: string; version: number } }>(`/api/household/plans/${id}/meal-prep`, json("POST", b));

// Compras, despensa, presupuesto y precios del grupo
export const getHhShopping = (plan?: string) => call<HhShopping>(`/api/household/shopping${plan ? `?plan=${plan}` : ""}`);
export const patchHhShopping = (id: string, b: Record<string, unknown> & { version: number }) => write<{ ok: true }>(`/api/household/shopping/${id}`, json("PATCH", b));
export const addHhShopping = (plan: string, name: string, qtyText?: string) => write<{ ok: true }>("/api/household/shopping", json("POST", { plan, name, qtyText }));
export const deleteHhShopping = (id: string) => write<{ ok: true }>(`/api/household/shopping/${id}`, json("DELETE"));
export const transferHhShopping = (plan: string) => write<{ transferred: number }>("/api/household/shopping/transfer", json("POST", { plan }));
export type HhPantry = { items: PantryRow[]; movements: { itemId: string; delta: number; reason: string; at: string; by: string | null }[]; canEdit: boolean };
export const getHhPantry = () => call<HhPantry>("/api/household/pantry");
export const addHhPantry = (b: { name: string; foodId?: string; quantity?: number | null; unit?: string; expiresOn?: string | null; location?: string | null }) =>
  write<{ id: string; duplicate: boolean }>("/api/household/pantry", json("POST", { ...b, idempotencyKey: newKey("hpa") }));
export const shareHhPantry = (id: string, to: "grupo" | "personal") => write<{ id: string }>("/api/household/pantry/share", json("POST", { id, to }));
export const moveHhPantry = (id: string, b: { reason: "consumo" | "preparacion" | "ajuste" | "descarte"; amount?: number; version?: number }) =>
  write<{ duplicate: boolean; quantity: number }>(`/api/household/pantry/${id}/move`, json("POST", { ...b, idempotencyKey: newKey("hmv") }));
export const deleteHhPantry = (id: string) => write<{ ok: true }>(`/api/household/pantry/${id}`, json("DELETE"));
export const putHhBudget = (b: { period?: "semanal" | "mensual"; amountClp: number | null; version?: number }) => write<{ budget: unknown }>("/api/household/budget", json("PUT", b));
export const addHhPrice = (b: { name: string; foodId?: string; priceClp: number; grams?: number | null; store?: string | null }) => write<{ id: string }>("/api/household/prices", json("POST", b));

export const SLOT_NAMES: Record<string, string> = { desayuno: "Desayuno", colacion: "Colación", almuerzo: "Almuerzo", once: "Once", cena: "Cena" };
export const MODE_TEXT: Record<string, string> = {
  compartida: "Mismo plato",
  base_compartida: "Base común con variantes",
  separada: "Preparaciones separadas",
  afuera: "Comen afuera",
  sin_opcion: "Sin opción compatible",
};
