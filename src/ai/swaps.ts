// Alternativas para "cámbiame la comida". El sistema ajusta sus porciones a los macros de la comida original,
// así el día sigue calzando con el objetivo. Datos de demostración (D9).
import type { PlannedMeal } from "@/mocks/plan";

type Option = Omit<PlannedMeal, "id" | "slot" | "time" | "status" | "source">;

export const SWAPS: Record<PlannedMeal["slot"], Option[]> = {
  Desayuno: [
    {
      title: "Tostadas integrales con huevo y palta",
      items: [
        { foodId: "pan_integral", grams: 80 },
        { foodId: "huevo", grams: 110 },
        { foodId: "palta", grams: 50 },
      ],
    },
    {
      title: "Yogur griego con avena y plátano",
      items: [
        { foodId: "yogur", grams: 170 },
        { foodId: "avena", grams: 50 },
        { foodId: "platano", grams: 120 },
      ],
    },
  ],
  Colación: [
    {
      title: "Sándwich de pavo y quesillo",
      items: [
        { foodId: "pan_integral", grams: 60 },
        { foodId: "pavo", grams: 40 },
        { foodId: "queso", grams: 30 },
      ],
    },
    {
      title: "Plátano con nueces",
      items: [
        { foodId: "platano", grams: 120 },
        { foodId: "nueces", grams: 15 },
      ],
    },
  ],
  Almuerzo: [
    {
      title: "Posta negra con papas y ensalada chilena",
      items: [
        { foodId: "carne", grams: 150 },
        { foodId: "papa", grams: 250 },
        { foodId: "ensalada", grams: 150 },
        { foodId: "aceite", grams: 5 },
      ],
    },
    {
      title: "Salmón con papas y brócoli",
      items: [
        { foodId: "salmon", grams: 130 },
        { foodId: "papa", grams: 220 },
        { foodId: "brocoli", grams: 120 },
      ],
    },
    {
      title: "Pollo con quinoa y brócoli",
      items: [
        { foodId: "pollo", grams: 160 },
        { foodId: "quinoa", grams: 180 },
        { foodId: "brocoli", grams: 150 },
        { foodId: "aceite", grams: 8 },
      ],
    },
  ],
  "Pre-entreno": [
    {
      title: "Plátano con pan integral",
      items: [
        { foodId: "platano", grams: 120 },
        { foodId: "pan_integral", grams: 60 },
      ],
    },
  ],
  Once: [
    {
      title: "Marraqueta con huevo",
      items: [
        { foodId: "marraqueta", grams: 100 },
        { foodId: "huevo", grams: 55 },
      ],
    },
  ],
  Cena: [
    {
      title: "Posta negra con papas y ensalada",
      items: [
        { foodId: "carne", grams: 140 },
        { foodId: "papa", grams: 250 },
        { foodId: "ensalada", grams: 150 },
        { foodId: "aceite", grams: 5 },
      ],
    },
    {
      title: "Salmón con arroz y brócoli",
      items: [
        { foodId: "salmon", grams: 130 },
        { foodId: "arroz", grams: 180 },
        { foodId: "brocoli", grams: 120 },
      ],
    },
    {
      title: "Pollo con quinoa y brócoli",
      items: [
        { foodId: "pollo", grams: 150 },
        { foodId: "quinoa", grams: 160 },
        { foodId: "brocoli", grams: 150 },
        { foodId: "aceite", grams: 8 },
      ],
    },
    {
      title: "Pollo al horno con papas y ensalada chilena",
      items: [
        { foodId: "pollo", grams: 150 },
        { foodId: "papa", grams: 220 },
        { foodId: "ensalada", grams: 150 },
        { foodId: "aceite", grams: 5 },
      ],
    },
    {
      title: "Tortilla de huevos con ensalada y pan integral",
      items: [
        { foodId: "huevo", grams: 165 },
        { foodId: "ensalada", grams: 150 },
        { foodId: "pan_integral", grams: 60 },
        { foodId: "aceite", grams: 5 },
      ],
    },
    {
      title: "Lentejas con huevo y ensalada",
      items: [
        { foodId: "lentejas", grams: 300 },
        { foodId: "huevo", grams: 55 },
        { foodId: "ensalada", grams: 150 },
      ],
    },
  ],
  Durante: [],
};
