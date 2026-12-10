import type { Food } from "@/core/nutrition";

// DATOS DE DEMOSTRACIÓN. Valores aproximados por 100 g (u 100 ml) para que el prototipo se vea realista.
// No son información verificada: el catálogo real (Fase 4) se carga desde fuentes con licencia y revisión.
export const CATALOG: Record<string, Food> = {
  avena: { id: "avena", name: "Avena", per100: { kcal: 389, protein: 16.9, carbs: 66.3, fat: 6.9 }, usualPortion: 60 },
  leche: { id: "leche", name: "Leche descremada", per100: { kcal: 35, protein: 3.4, carbs: 5, fat: 0.1 }, usualPortion: 250, unit: "ml" },
  platano: { id: "platano", name: "Plátano", per100: { kcal: 89, protein: 1.1, carbs: 22.8, fat: 0.3 }, usualPortion: 120 },
  nueces: { id: "nueces", name: "Nueces", per100: { kcal: 654, protein: 15.2, carbs: 13.7, fat: 65.2 }, usualPortion: 15 },
  pollo: { id: "pollo", name: "Pechuga de pollo a la plancha", per100: { kcal: 165, protein: 31, carbs: 0, fat: 3.6 }, usualPortion: 150 },
  arroz: { id: "arroz", name: "Arroz blanco cocido", per100: { kcal: 130, protein: 2.7, carbs: 28.2, fat: 0.3 }, usualPortion: 150 },
  ensalada: { id: "ensalada", name: "Ensalada chilena (tomate y cebolla)", per100: { kcal: 22, protein: 0.9, carbs: 4.6, fat: 0.2 }, usualPortion: 150 },
  palta: { id: "palta", name: "Palta", per100: { kcal: 160, protein: 2, carbs: 8.5, fat: 14.7 }, usualPortion: 50 },
  aceite: { id: "aceite", name: "Aceite de oliva", per100: { kcal: 884, protein: 0, carbs: 0, fat: 100 }, usualPortion: 5, unit: "ml" },
  marraqueta: { id: "marraqueta", name: "Marraqueta", per100: { kcal: 267, protein: 8.5, carbs: 55, fat: 1.5 }, usualPortion: 100 },
  huevo: { id: "huevo", name: "Huevo", per100: { kcal: 143, protein: 12.6, carbs: 0.7, fat: 9.5 }, usualPortion: 55 },
  yogur: { id: "yogur", name: "Yogur griego natural 0 %", per100: { kcal: 59, protein: 10.2, carbs: 3.6, fat: 0.4 }, usualPortion: 170 },
  salmon: { id: "salmon", name: "Salmón al horno", per100: { kcal: 208, protein: 20.4, carbs: 0, fat: 13.4 }, usualPortion: 150 },
  quinoa: { id: "quinoa", name: "Quinoa cocida", per100: { kcal: 120, protein: 4.4, carbs: 21.3, fat: 1.9 }, usualPortion: 150 },
  papa: { id: "papa", name: "Papa cocida", per100: { kcal: 87, protein: 1.9, carbs: 20.1, fat: 0.1 }, usualPortion: 200 },
  brocoli: { id: "brocoli", name: "Brócoli al vapor", per100: { kcal: 35, protein: 2.4, carbs: 7.2, fat: 0.4 }, usualPortion: 120 },
  porotos: { id: "porotos", name: "Porotos con riendas", per100: { kcal: 118, protein: 6.2, carbs: 19.5, fat: 1.6 }, usualPortion: 350 },
  lentejas: { id: "lentejas", name: "Lentejas guisadas", per100: { kcal: 116, protein: 9, carbs: 20.1, fat: 0.4 }, usualPortion: 300 },
  carne: { id: "carne", name: "Posta negra a la plancha", per100: { kcal: 190, protein: 30, carbs: 0, fat: 7.5 }, usualPortion: 150 },
  pan_integral: { id: "pan_integral", name: "Pan integral", per100: { kcal: 250, protein: 10, carbs: 43, fat: 3.5 }, usualPortion: 60 },
  pavo: { id: "pavo", name: "Jamón de pavo", per100: { kcal: 104, protein: 18, carbs: 2, fat: 2.5 }, usualPortion: 40 },
  queso: { id: "queso", name: "Quesillo", per100: { kcal: 160, protein: 17, carbs: 3, fat: 9 }, usualPortion: 40 },
  manzana: { id: "manzana", name: "Manzana", per100: { kcal: 52, protein: 0.3, carbs: 13.8, fat: 0.2 }, usualPortion: 150 },
  fideos: { id: "fideos", name: "Fideos cocidos", per100: { kcal: 157, protein: 5.8, carbs: 30.9, fat: 0.9 }, usualPortion: 200 },
  salsa_tomate: { id: "salsa_tomate", name: "Salsa de tomate casera", per100: { kcal: 50, protein: 1.5, carbs: 8, fat: 1.5 }, usualPortion: 100 },
  bebida_isotonica: { id: "bebida_isotonica", name: "Bebida isotónica", per100: { kcal: 24, protein: 0, carbs: 6, fat: 0 }, usualPortion: 500, unit: "ml" },
  gel: { id: "gel", name: "Gel de carbohidratos", per100: { kcal: 250, protein: 0, carbs: 62.5, fat: 0 }, usualPortion: 40 },
};

export function food(id: keyof typeof CATALOG | string): Food {
  const f = CATALOG[id];
  if (!f) throw new Error(`Alimento no encontrado en el catálogo de demostración: ${id}`);
  return f;
}
