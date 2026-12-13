// Series del centro de progreso (fase D): agregados por día del diario y del agua de la persona (RLS por usuario).
// Solo totales: no expone ítems ni fotos. Los días sin registros no aparecen (no son 0).
import { asUser } from "./db";
import type { DayIntake, DayWater } from "@/core/progress";

export async function progressSeries(userId: string, from: string, to: string): Promise<{ intake: DayIntake[]; water: DayWater[] }> {
  return asUser(userId, async (c) => {
    const meals = await c.query<{ d: string; kcal: string; protein: string; carbs: string; fat: string; n: number }>(
      `select to_char(consumed_on, 'YYYY-MM-DD') as d, sum(kcal) as kcal, sum(protein) as protein, sum(carbs) as carbs, sum(fat) as fat, count(*)::int as n
         from app.meal_log where consumed_on between $1 and $2 group by consumed_on order by consumed_on`,
      [from, to],
    );
    const water = await c.query<{ d: string; ml: number }>(
      `select to_char(consumed_on, 'YYYY-MM-DD') as d, sum(ml)::int as ml from app.water_log where consumed_on between $1 and $2 group by consumed_on order by consumed_on`,
      [from, to],
    );
    return {
      intake: meals.rows.map((r) => ({ date: r.d, kcal: Number(r.kcal), protein: Number(r.protein), carbs: Number(r.carbs), fat: Number(r.fat), meals: r.n })),
      water: water.rows.map((r) => ({ date: r.d, ml: r.ml })),
    };
  });
}
