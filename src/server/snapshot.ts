// Contexto del asistente armado SOLO en el servidor (fase B, SEG-14): perfil, objetivos históricos, entrenamientos,
// restricciones, consumo real del diario, agua, composición corporal y fecha local. El teléfono ya no manda
// números que el asistente use: no puede alterar el balance. A la IA externa va solo lo mínimo (ver tools.ts).
import { addDays, localDate } from "@/core/dates";
import type { BodyEval, Measurement } from "@/core/body";
import { DEFAULT_PROFILE, type CommunicationProfile } from "@/core/personality";
import { SLOT_LABEL } from "@/core/meal-log";
import { currentWeight } from "@/lib/body-now";
import type { DiaryDay, UserSnapshot } from "@/ai/types";
import { asUser } from "./db";
import { getConsents } from "./consent";
import { baseForDay } from "./day-target";
import { daySummaryIn, loadPlanContext, type DaySummary } from "./meals";
import { daysIn } from "./plans";

const diaryOf = (d: DaySummary): DiaryDay => ({
  consumed: {
    kcal: Math.round(d.balance.consumed.kcal),
    protein: Math.round(d.balance.consumed.protein),
    carbs: Math.round(d.balance.consumed.carbs),
    fat: Math.round(d.balance.consumed.fat),
  },
  target: d.balance.target,
  remainingKcal: d.balance.remaining?.kcal ?? null,
  meals: d.meals.map((m) => ({ slot: SLOT_LABEL[m.slot], title: m.title, kcal: Math.round(m.totals.kcal), foods: m.items.map((i) => i.name) })),
  waterMl: d.water.totalMl,
});

export async function buildSnapshot(userId: string, now = new Date()) {
  const today = localDate(now);
  const yesterday = addDays(today, -1);
  const [consents, data] = await Promise.all([
    getConsents(userId),
    asUser(userId, async (c) => {
      const ctx = await loadPlanContext(c, today);
      const base = await baseForDay(c, userId, today, today, ctx.body);
      const [d0, d1] = [await daySummaryIn(c, userId, today, today), await daySummaryIn(c, userId, yesterday, today)];
      // Minuta guardada de hoy a 13 días: solo títulos y referencias (nada de esto va a la IA externa).
      const planned = await daysIn(c, today, addDays(today, 13));
      return { ctx, base, d0, d1, planned };
    }),
  ]);
  const { ctx, base, d0, d1, planned } = data;
  const st = ctx.state;
  const bodyEvals = (Array.isArray(st.bodyEvals) ? st.bodyEvals : []) as BodyEval[];
  const measurements = (Array.isArray(st.measurements) ? st.measurements : []) as Measurement[];
  const snapshot: Omit<UserSnapshot, "memory"> = {
    today,
    trainings: ctx.trainings,
    bodyEvals,
    measurements,
    overrides: ctx.overrides,
    targets: base,
    planBlocked: !base,
    weightKg: currentWeight(ctx.body, bodyEvals, measurements),
    competition: ctx.body?.competition ?? null,
    rules: ctx.rules,
    diary: { [today]: diaryOf(d0), [yesterday]: diaryOf(d1) },
    plan: planned.length
      ? {
          id: planned[0].planId,
          start: planned[0].date,
          end: planned[planned.length - 1].date,
          days: planned.map((d) => ({
            date: d.date,
            meals: d.meals.map((m, i) => ({ ref: d.refs[i], slot: m.slot, label: m.label, title: m.title, locked: m.locked, kcal: Math.round(m.totals.kcal) })),
          })),
        }
      : null,
  };
  const profile: CommunicationProfile = {
    ...DEFAULT_PROFILE,
    name: "",
    nickname: "",
    ...(st.profile && typeof st.profile === "object" ? (st.profile as Partial<CommunicationProfile>) : {}),
  };
  if (!profile.name && !profile.nickname) profile.name = ctx.body?.name?.trim().split(/\s+/)[0] ?? "";
  return { snapshot, profile, consentExternal: consents.ia_nube.granted && consents.datos_salud.current };
}
