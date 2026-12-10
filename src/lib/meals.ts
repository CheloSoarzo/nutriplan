import { macrosFor, roundMacros, sumMacros, type Macros } from "@/core/nutrition";
import { food } from "@/mocks/catalog";
import type { MealItem, PlanDay, PlannedMeal } from "@/mocks/plan";

export function itemMacros(item: MealItem): Macros {
  return macrosFor(food(item.foodId), item.grams);
}

/** Comida = suma exacta de ingredientes, redondeada. El día suma las comidas ya redondeadas: tarjetas y total cuadran en pantalla. */
export function mealMacros(meal: PlannedMeal): Macros {
  return roundMacros(sumMacros(meal.items.map(itemMacros)));
}

export function dayPlanned(day: PlanDay): Macros {
  return sumMacros(day.meals.map(mealMacros));
}

export function dayConsumed(day: PlanDay): Macros {
  return sumMacros(day.meals.filter((m) => m.status === "registrada").map(mealMacros));
}
