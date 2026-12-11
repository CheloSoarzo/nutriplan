// Lista de compras derivada de la minuta: suma lo planificado y lo pasa a cantidades de compra (crudo/unidades).
import type { PlanDay } from "@/mocks/plan";

type Buy = { name: string; aisle: string; factor?: number; unitG?: number; unitLabel?: string; ml?: boolean };

// factor: gramos crudos por gramo cocido/servido. unitG: gramos por unidad (para contar unidades).
const BUY: Record<string, Buy> = {
  avena: { name: "Avena", aisle: "Despensa" },
  leche: { name: "Leche descremada", aisle: "Lácteos y huevos", ml: true },
  platano: { name: "Plátanos", aisle: "Frutas y verduras", unitG: 120, unitLabel: "unidades" },
  nueces: { name: "Nueces", aisle: "Despensa" },
  pollo: { name: "Pechuga de pollo", aisle: "Carnes y pescados", factor: 1.33 },
  arroz: { name: "Arroz", aisle: "Despensa", factor: 0.4 },
  ensalada: { name: "Tomates y cebolla", aisle: "Frutas y verduras" },
  palta: { name: "Paltas", aisle: "Frutas y verduras", unitG: 140, unitLabel: "unidades" },
  aceite: { name: "Aceite de oliva", aisle: "Despensa", ml: true },
  marraqueta: { name: "Marraquetas", aisle: "Panadería", unitG: 100, unitLabel: "unidades" },
  huevo: { name: "Huevos", aisle: "Lácteos y huevos", unitG: 55, unitLabel: "unidades" },
  yogur: { name: "Yogur griego natural", aisle: "Lácteos y huevos", unitG: 170, unitLabel: "potes de 170 g" },
  salmon: { name: "Salmón", aisle: "Carnes y pescados", factor: 1.25 },
  quinoa: { name: "Quinoa", aisle: "Despensa", factor: 0.35 },
  papa: { name: "Papas", aisle: "Frutas y verduras", factor: 1.1 },
  brocoli: { name: "Brócoli", aisle: "Frutas y verduras", factor: 1.1 },
  porotos: { name: "Porotos (secos)", aisle: "Despensa", factor: 0.3 },
  lentejas: { name: "Lentejas", aisle: "Despensa", factor: 0.33 },
  carne: { name: "Posta negra", aisle: "Carnes y pescados", factor: 1.3 },
  pan_integral: { name: "Pan integral", aisle: "Panadería" },
  pavo: { name: "Jamón de pavo", aisle: "Carnes y pescados" },
  queso: { name: "Quesillo", aisle: "Lácteos y huevos" },
  manzana: { name: "Manzanas", aisle: "Frutas y verduras", unitG: 150, unitLabel: "unidades" },
  fideos: { name: "Fideos", aisle: "Despensa", factor: 0.43 },
  salsa_tomate: { name: "Tomates para salsa", aisle: "Frutas y verduras", factor: 1.3 },
  bebida_isotonica: { name: "Bebida isotónica", aisle: "Deporte", ml: true },
  gel: { name: "Geles de carbohidratos", aisle: "Deporte", unitG: 40, unitLabel: "unidades" },
};

export type ShoppingLine = { id: string; name: string; aisle: string; qty: string };

const fmt = (n: number) => n.toLocaleString("es-CL", { maximumFractionDigits: 1 });

function qty(b: Buy, grams: number): string {
  if (b.unitG) return `${Math.max(1, Math.ceil(grams / b.unitG))} ${b.unitLabel}`;
  const g = grams * (b.factor ?? 1);
  const unit = b.ml ? ["ml", "L"] : ["g", "kg"];
  if (g >= 1000) return `${fmt(Math.ceil(g / 100) / 10)} ${unit[1]}`;
  return `${Math.max(50, Math.ceil(g / 50) * 50)} ${unit[0]}`;
}

export function shoppingList(days: PlanDay[]): ShoppingLine[] {
  const total = new Map<string, number>();
  for (const d of days) for (const m of d.meals) for (const it of m.items) total.set(it.foodId, (total.get(it.foodId) ?? 0) + it.grams);
  return [...total.entries()]
    .filter(([id]) => BUY[id])
    .map(([id, g]) => ({ id, name: BUY[id].name, aisle: BUY[id].aisle, qty: qty(BUY[id], g) }))
    .sort((a, b) => a.aisle.localeCompare(b.aisle) || a.name.localeCompare(b.name));
}
