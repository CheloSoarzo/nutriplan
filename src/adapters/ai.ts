// Interfaces de la capa de IA (propuesta v0.3, sección 9.1) y adaptadores SIMULADOS para la Fase 1.
// Ningún adaptador de este archivo llama a servicios externos. Los reales (Fase 9) implementarán
// las mismas interfaces y se elegirán por configuración, sin tocar las pantallas.

import { CATALOG } from "@/mocks/catalog";
import { DAY_TYPE_LABEL, formatNumber, type DayType, type Macros } from "@/core/nutrition";
import { TARGETS } from "@/mocks/plan";
import type { FuelPlan } from "@/core/sport-fuel";

/** Contexto mínimo del día que el servidor entrega al asistente (nunca la anamnesis completa). */
export type ChatContext = {
  type: DayType;
  target: Macros;
  remainingKcal: number;
  /** Estrategia de la sesión principal del día, si hay. */
  fuel?: FuelPlan;
  /** Cena planificada (título y kcal), para responder "¿qué ceno?". */
  dinner?: { title: string; kcal: number };
};

export type VisionCandidate = {
  label: string;
  foodId?: string; // sin foodId = "sin datos": no se le inventan valores
  grams: number;
  range: [number, number];
  confidence: number; // 0–1
};

export interface VisionAdapter {
  analyzeMeal(input: { imageRef: string; plateSize?: "chico" | "normal" | "grande" }): Promise<VisionCandidate[]>;
}

export interface SpeechToText {
  transcribe(input: { audioRef: string }): Promise<string>;
}

export type ParsedItem = { label: string; foodId?: string; grams: number };

export interface MealTextParser {
  parse(text: string): ParsedItem[];
}

export type ChatReply = { text: string; suggestions?: string[]; action?: { kind: "swap" | "log"; label: string; level: "A" | "B" | "C" | "D" } };

export interface ChatAdapter {
  reply(message: string, ctx: ChatContext): Promise<ChatReply>;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------- Visión simulada ----------
export const mockVision: VisionAdapter = {
  async analyzeMeal({ plateSize }) {
    await wait(1400);
    const k = plateSize === "grande" ? 1.2 : plateSize === "chico" ? 0.8 : 1;
    return [
      { label: "Pechuga de pollo a la plancha", foodId: "pollo", grams: Math.round(160 * k), range: [130, 190], confidence: 0.91 },
      { label: "Arroz blanco cocido", foodId: "arroz", grams: Math.round(170 * k), range: [140, 210], confidence: 0.86 },
      { label: "Ensalada chilena (tomate y cebolla)", foodId: "ensalada", grams: Math.round(120 * k), range: [90, 160], confidence: 0.78 },
      { label: "Palta", foodId: "palta", grams: Math.round(35 * k), range: [25, 50], confidence: 0.64 },
      { label: "Salsa no identificada", grams: 20, range: [10, 30], confidence: 0.32 },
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
const KEYWORDS: { re: RegExp; foodId: string }[] = [
  { re: /porotos?/, foodId: "porotos" },
  { re: /lentejas?/, foodId: "lentejas" },
  { re: /ensalada/, foodId: "ensalada" },
  { re: /marraquetas?|pan batido/, foodId: "marraqueta" },
  { re: /pan integral/, foodId: "pan_integral" },
  { re: /huevos?/, foodId: "huevo" },
  { re: /palta/, foodId: "palta" },
  { re: /pollo/, foodId: "pollo" },
  { re: /arroz/, foodId: "arroz" },
  { re: /avena/, foodId: "avena" },
  { re: /pl[aá]tanos?/, foodId: "platano" },
  { re: /manzanas?/, foodId: "manzana" },
  { re: /yogu?r/, foodId: "yogur" },
  { re: /salm[oó]n/, foodId: "salmon" },
  { re: /quinoa/, foodId: "quinoa" },
  { re: /papas?/, foodId: "papa" },
  { re: /fideos|tallarines|pasta/, foodId: "fideos" },
  { re: /leche/, foodId: "leche" },
  { re: /queso|quesillo/, foodId: "queso" },
];

const QUANTITIES: { re: RegExp; factor: number }[] = [
  { re: /\bmedi[ao]\b/, factor: 0.5 },
  { re: /\b(una?|un)\b/, factor: 1 },
  { re: /\bdos\b/, factor: 2 },
  { re: /\btres\b/, factor: 3 },
];

export const localParser: MealTextParser = {
  parse(text) {
    const parts = text
      .toLowerCase()
      .split(/,| y | con /)
      .map((p) => p.trim())
      .filter(Boolean);
    const out: ParsedItem[] = [];
    for (const part of parts) {
      const hit = KEYWORDS.find((k) => k.re.test(part));
      if (!hit) continue;
      const f = CATALOG[hit.foodId];
      const q = QUANTITIES.find((q) => q.re.test(part));
      const factor = q?.factor ?? 1;
      if (out.some((o) => o.foodId === hit.foodId)) continue;
      out.push({ label: f.name, foodId: f.id, grams: Math.round(f.usualPortion * factor) });
    }
    return out;
  },
};

// ---------- Asistente simulado ----------
export const mockChat: ChatAdapter = {
  async reply(message, ctx) {
    const remainingToday = () => formatNumber(ctx.remainingKcal);
    await wait(700);
    const m = message.toLowerCase();
    if (/(por qu[eé]|porque).*(carbo|arroz)/.test(m) || /carbohidrat/.test(m)) {
      const rest = TARGETS.descanso.carbs;
      const text =
        ctx.type === "descanso"
          ? `Hoy es día de descanso: tu objetivo es ${ctx.target.carbs} g de carbohidratos. Si agregas un entrenamiento, el día cambia y te sube el objetivo.`
          : `Hoy es día de ${DAY_TYPE_LABEL[ctx.type].toLowerCase()}: tu objetivo sube a ${ctx.target.carbs} g de carbohidratos (vs ${rest} g en descanso) para que rindas y te recuperes. El extra va alrededor del entrenamiento.`;
      return { text, suggestions: ["Cámbiame la cena", "Voy a un restaurante"] };
    }
    if (/menos carbo/.test(m)) {
      return {
        text: `Hoy es día de ${DAY_TYPE_LABEL[ctx.type].toLowerCase()}: tu objetivo es ${ctx.target.carbs} g de carbohidratos. Los días que entrenas sube según la sesión; en descanso no los necesitas para rendir.`,
        suggestions: ["Cámbiame la cena"],
      };
    }
    if (/antes de|pre.?entreno|durante|entren|competencia|carrera|triatl|pedale|trote/.test(m)) {
      if (!ctx.fuel) {
        return {
          text: "Hoy no tienes entrenamiento agregado, así que es día de descanso. Si vas a entrenar, agrégalo en Hoy y te armo qué comer antes, durante y después según la duración y el esfuerzo.",
          suggestions: ["¿Por qué menos carbohidratos hoy?"],
        };
      }
      const t = ctx.fuel.training;
      const lines = ctx.fuel.steps.map((s) => `${s.when[0].toUpperCase()}${s.when.slice(1)}: ${s.title}. ${s.detail}`).join(" ");
      return {
        text: `Para ${t.sport.toLowerCase()} de ${t.durationMin} min a las ${t.time}: ${lines}`,
        suggestions: ["Cámbiame la cena"],
      };
    }
    if (/cen(o|ar|a\b)|me quedan/.test(m) && !/cambi/.test(m)) {
      return {
        text: ctx.dinner
          ? `Te quedan ${remainingToday()} kcal. Tu cena planificada es ${ctx.dinner.title.toLowerCase()} (${formatNumber(ctx.dinner.kcal)} kcal) y ya calza con lo que te falta. Si quieres otra, te la cambio manteniendo la proteína.`
          : `Te quedan ${remainingToday()} kcal para hoy.`,
        suggestions: ["Cámbiame la cena", "Voy a un restaurante"],
      };
    }
    if (/cambi|reemplaz|no tengo|no me gusta/.test(m)) {
      return {
        text: "Te propongo una alternativa para la cena: posta negra a la plancha con papas y ensalada. El motor ajusta las porciones para que mantenga tu proteína y quede dentro de tu objetivo de hoy.",
        action: { kind: "swap", label: "Aplicar cambio en la cena", level: "B" },
        suggestions: ["Otra opción", "Déjalo así"],
      };
    }
    if (/restaurant|carta|salir a comer|comer fuera|almorzar fuera|completo|sushi/.test(m)) {
      return {
        text: `Sácale una foto a la carta y te marco las opciones que mejor calzan con lo que te queda hoy (${remainingToday()} kcal). Pregúntale al garzón por alérgenos.`,
        suggestions: ["Abrir cámara para la carta"],
      };
    }
    if (/hambre|ansiedad|antojo/.test(m)) {
      return {
        text: `Te quedan ${remainingToday()} kcal para hoy. Una opción: adelantar la colación que sigue y tomar agua. Si el hambre se repite varios días, revisamos el plan con calma.`,
        suggestions: ["¿Qué colación me sirve?"],
      };
    }
    if (/dolor|mareo|medicamento|pastilla|desmay/.test(m)) {
      return {
        text: "Eso es importante y no lo puedo evaluar yo. Si tienes dolor en el pecho, mareos fuertes o te desmayaste, busca atención médica ahora. No cambies medicamentos sin tu médico.",
      };
    }
    return {
      text: "Puedo explicarte tu plan, cambiar una comida por otra que calce, ayudarte a registrar lo que comiste o a elegir en un restaurante.",
      suggestions: ["¿Por qué tantos carbohidratos hoy?", "Cámbiame la cena", "Voy a un restaurante"],
    };
  },
};

// ---------- Informes de bioimpedancia (InBody u otros) ----------
// Fase 1: extracción simulada. Fase 2+: extracción local (texto del PDF / OCR en el servidor propio, D17);
// la IA externa solo como respaldo y sin anamnesis. El archivo no sale del dispositivo en el prototipo.

export type ExtractedField = { key: "weightKg" | "fatPct" | "muscleKg" | "visceral" | "waterPct" | "bmrKcal"; value: number; confidence: "alta" | "media" | "baja" };
export type ExtractedReport = { device: string; date: string; fields: ExtractedField[] };

export interface ReportExtractor {
  extract(file: { name: string; type: string }): Promise<ExtractedReport>;
}

export const mockReportExtractor: ReportExtractor = {
  async extract() {
    await new Promise((r) => setTimeout(r, 900));
    return {
      device: "Bioimpedancia (formato genérico)",
      date: "2026-12-10",
      fields: [
        { key: "weightKg", value: 80.4, confidence: "alta" },
        { key: "fatPct", value: 20.5, confidence: "alta" },
        { key: "muscleKg", value: 37.0, confidence: "alta" },
        { key: "visceral", value: 8, confidence: "media" },
        { key: "waterPct", value: 56.1, confidence: "media" },
        { key: "bmrKcal", value: 1752, confidence: "baja" },
      ],
    };
  },
};
