// Interfaces de la capa de IA (propuesta v0.3, sección 9.1) y adaptadores SIMULADOS para la Fase 1.
// Ningún adaptador de este archivo llama a servicios externos. Los reales (Fase 9) implementarán
// las mismas interfaces y se elegirán por configuración, sin tocar las pantallas.

import { CATALOG } from "@/mocks/catalog";

export type VisionCandidate = {
  label: string;
  foodId?: string; // sin foodId = "sin datos": no se le inventan valores
  grams: number;
  range: [number, number];
  confidence: number; // 0–1
};

export interface VisionAdapter {
  analyzeMeal(input: {
    imageRef: string;
    plateSize?: "chico" | "normal" | "grande";
  }): Promise<VisionCandidate[]>;
}

export interface SpeechToText {
  transcribe(input: { audioRef: string }): Promise<string>;
}

/**
 * Alimento reconocido en un texto. Sin foodId = no está en el catálogo: se informa (nunca se omite ni se le
 * asignan calorías) para que la persona lo busque o lo cree. grams solo si se conoce (catálogo o «150 g»).
 */
export type ParsedItem = { label: string; foodId?: string; grams?: number; count?: number };

export interface MealTextParser {
  parse(text: string): ParsedItem[];
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------- Visión simulada ----------
export const mockVision: VisionAdapter = {
  async analyzeMeal({ plateSize }) {
    await wait(1400);
    const k = plateSize === "grande" ? 1.2 : plateSize === "chico" ? 0.8 : 1;
    return [
      {
        label: "Pechuga de pollo a la plancha",
        foodId: "pollo",
        grams: Math.round(160 * k),
        range: [130, 190],
        confidence: 0.91,
      },
      {
        label: "Arroz blanco cocido",
        foodId: "arroz",
        grams: Math.round(170 * k),
        range: [140, 210],
        confidence: 0.86,
      },
      {
        label: "Ensalada chilena (tomate y cebolla)",
        foodId: "ensalada",
        grams: Math.round(120 * k),
        range: [90, 160],
        confidence: 0.78,
      },
      {
        label: "Palta",
        foodId: "palta",
        grams: Math.round(35 * k),
        range: [25, 50],
        confidence: 0.64,
      },
      {
        label: "Salsa no identificada",
        grams: 20,
        range: [10, 30],
        confidence: 0.32,
      },
    ];
  },
};

// ---------- Voz simulada ----------
export const mockSpeech: SpeechToText = {
  async transcribe() {
    await wait(900);
    return "Almorcé porotos con riendas, una ensalada chilena y media marraqueta";
  },
};

// ---------- Parser local de texto (funciona de verdad, sin IA) ----------
// Se compara sin tildes ni mayúsculas («Brócoli» = «brocoli»). El orden importa: lo más específico primero.
const KEYWORDS: { re: RegExp; foodId: string }[] = [
  { re: /porotos?/, foodId: "porotos" },
  { re: /lentejas?/, foodId: "lentejas" },
  { re: /salsa de tomate|salsa pomodoro/, foodId: "salsa_tomate" },
  { re: /ensalada|tomate|lechuga/, foodId: "ensalada" },
  { re: /marraquetas?|pan batido|pan blanco/, foodId: "marraqueta" },
  { re: /pan integral|tostadas?|pan/, foodId: "pan_integral" },
  { re: /huevos?/, foodId: "huevo" },
  { re: /palta|aguacate/, foodId: "palta" },
  { re: /pollo|pechuga/, foodId: "pollo" },
  { re: /pavo/, foodId: "pavo" },
  { re: /arroz/, foodId: "arroz" },
  { re: /avena/, foodId: "avena" },
  { re: /platanos?|banana/, foodId: "platano" },
  { re: /manzanas?/, foodId: "manzana" },
  { re: /yogu?r/, foodId: "yogur" },
  { re: /salmon/, foodId: "salmon" },
  { re: /quinoa|quinua/, foodId: "quinoa" },
  { re: /papas?|pure/, foodId: "papa" },
  { re: /fideos|tallarines|pasta|spaghetti|espagueti/, foodId: "fideos" },
  { re: /leche/, foodId: "leche" },
  { re: /queso|quesillo/, foodId: "queso" },
  { re: /brocoli|brecol/, foodId: "brocoli" },
  { re: /posta|carne|vacuno|bistec|filete|lomo|asado/, foodId: "carne" },
  { re: /nuez|nueces/, foodId: "nueces" },
  { re: /aceite/, foodId: "aceite" },
  { re: /isotonica|gatorade|powerade/, foodId: "bebida_isotonica" },
  { re: /\bgel\b/, foodId: "gel" },
];

/** Minúsculas y sin tildes, para comparar nombres de alimentos. */
const plain = (t: string) =>
  t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

const QUANTITIES: { re: RegExp; factor: number }[] = [
  { re: /\bmedi[ao]\b/, factor: 0.5 },
  { re: /\b(una?|un)\b/, factor: 1 },
  { re: /\bdos\b/, factor: 2 },
  { re: /\btres\b/, factor: 3 },
];

/** Palabras que no son alimentos (verbos de comer, artículos, cantidades). */
const FILLER = /\b(me|comi|comimos|almorce|desayune|cene|once|tome|tomamos|hoy|ayer|en|el|la|los|las|un|una|unos|unas|de|del|al|medio|media|dos|tres|cuatro|plato|porcion|poquito|algo|tambien|despues|luego|y|solo|un poco)\b/g;
/** Platos compuestos que no se deben partir en «con» (se tratan como un alimento a resolver). */
const COMPOSITE = [/cafe con leche/, /\bte con leche/, /pan con palta/];
/** Platos del catálogo cuyo nombre lleva «con» (no se parten). */
const DISHES = [/porotos? con riendas/];

export const localParser: MealTextParser = {
  parse(text) {
    let src = plain(text);
    // Protege los platos compuestos para no partirlos («café con leche» ≠ café + 250 ml de leche).
    for (const re of [...COMPOSITE, ...DISHES]) src = src.replace(re, (m) => m.replace(/ con /g, " __con__ "));
    const parts = src
      .split(/,|;|\n|\.| y | con /)
      .map((p) => p.replace(/ __con__ /g, " con ").trim())
      .filter(Boolean);
    const out: ParsedItem[] = [];
    for (const part of parts) {
      const composite = COMPOSITE.some((re) => re.test(part));
      const hit = composite ? undefined : KEYWORDS.find((k) => k.re.test(part));
      // Gramos explícitos («arroz 150 g»), por ejemplo los que estima la IA al mirar una foto.
      const g = part.match(/(\d{1,4}(?:[.,]\d+)?)\s*(?:g|gr|grs|gramos|ml)\b/);
      const grams = g ? Math.min(1500, Math.max(1, Math.round(Number(g[1].replace(",", "."))))) : null;
      const q = QUANTITIES.find((q) => q.re.test(part));
      const factor = q?.factor ?? 1;
      if (!hit) {
        // Sin datos en el catálogo: se informa con su nombre, sin inventarle valores.
        const name = (g ? part.replace(g[0], "") : part).replace(FILLER, " ").replace(/\d+/g, " ").replace(/\s+/g, " ").trim();
        if (name.replace(/[^a-z]/g, "").length < 3) continue;
        if (out.some((o) => !o.foodId && o.label.toLowerCase() === name)) continue;
        out.push({ label: name[0].toUpperCase() + name.slice(1), ...(grams ? { grams } : {}), ...(q && !grams ? { count: factor } : {}) });
        continue;
      }
      const f = CATALOG[hit.foodId];
      if (out.some((o) => o.foodId === hit.foodId)) continue;
      out.push({
        label: f.name,
        foodId: f.id,
        grams: grams ?? Math.round(f.usualPortion * factor),
        ...(grams ? {} : { count: factor }),
      });
    }
    return out;
  },
};

// ---------- Asistente ----------
// Ya no vive aquí: src/ai/ (orquestador, herramientas del motor, verificador y proveedores intercambiables, ADR-010).

// ---------- Informes de bioimpedancia ----------
// Ya no es simulado: OCR local en el teléfono (src/adapters/ocr.ts) + lector determinista (src/core/report-parser.ts).
// La IA externa queda solo como respaldo futuro, sin anamnesis y con autorización (D17, ADR-009).
