// Verificador de respuestas: números solo del sistema y vocabulario solo autorizado.
import {
  NEVER_AUTO,
  VOCABULARY,
  canUseTerm,
  type CommunicationProfile,
} from "@/core/personality";

/** Números de un texto normalizados (1.930 → 1930; 2,5 → 2.5). */
export function numbersIn(text: string): number[] {
  const out: number[] = [];
  for (const m of text.matchAll(
    /\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:[.,]\d+)?/g,
  )) {
    let t = m[0];
    if (/^\d{1,3}(\.\d{3})+/.test(t)) t = t.replace(/\./g, "");
    out.push(Number(t.replace(",", ".")));
  }
  return out;
}

/** Números permitidos: los que aparecen en los resultados de herramientas, el contexto y el mensaje del usuario. */
export function allowedNumbers(sources: string[]): Set<number> {
  const set = new Set<number>();
  for (const s of sources) for (const n of numbersIn(s)) set.add(n);
  return set;
}

/** Números de la respuesta que no vienen de ninguna fuente. Se toleran 0–10 (conteos, "1 a 2 h") y horas. */
export function unverifiedNumbers(
  reply: string,
  allowed: Set<number>,
): number[] {
  const clean = reply.replace(/\b\d{1,2}:\d{2}\b/g, " ");
  return numbersIn(clean).filter(
    (n) =>
      !(n <= 10 && Number.isInteger(n)) &&
      ![...allowed].some((a) => Math.abs(a - n) < 0.051 || Math.round(a) === n),
  );
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Quita apelativos y garabatos no autorizados, palabras bloqueadas y términos que nunca se generan. */
export function enforceVocabulary(
  text: string,
  p: CommunicationProfile,
): { text: string; changed: boolean } {
  // Apelativos ("seca", "reina", "maestro") también son palabras comunes: solo se quitan cuando se usan para
  // llamar a la persona (después de coma o ¡, o al inicio, y antes de coma o puntuación).
  const vocatives = VOCABULARY.filter(
    (v) => v.kind === "apelativo" && v.level === 1 && !canUseTerm(p, v.term),
  ).map((v) => v.term);
  let out = text;
  for (const w of vocatives) {
    out = out.replace(
      new RegExp(`(^|,\\s*|¡\\s*)${esc(w)}(?=\\s*[,!.?]|$)`, "giu"),
      "$1",
    );
  }
  const banned = [
    ...VOCABULARY.filter(
      (v) =>
        !(v.kind === "apelativo" && v.level === 1) && !canUseTerm(p, v.term),
    ).map((v) => v.term),
    ...NEVER_AUTO,
    ...p.blockedWords,
    // Garabatos fuertes que no son parte de la matriz y nunca se usan.
    "ctm",
    "conchetumare",
    "por la chucha",
  ];
  for (const w of banned) {
    const re = new RegExp(`(^|[^\\p{L}])${esc(w)}(?=[^\\p{L}]|$)`, "giu");
    out = out.replace(re, "$1");
  }
  out = out
    .replace(/\s+,/g, ",")
    .replace(/,\s*([!?.])/g, "$1")
    .replace(/([¡¿])\s*,\s*/g, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();
  return { text: out, changed: out !== text.trim() };
}

/** Detección de riesgo: si aparece, el sistema responde sin IA y en tono profesional. */
export function isRisk(text: string): boolean {
  return /dolor (de|en el) pecho|me desmay|desmayo|mareo|vomit|me provoco|purgar|atrac(on|ón)|no como nada|embaraz|medicamento|pastilla|insulina|diabet|suicid|hacerme daño/i.test(
    text,
  );
}

export const RISK_REPLY =
  "Eso es importante y no lo puedo evaluar desde la app. Si tienes dolor en el pecho, mareos fuertes o te desmayaste, busca atención médica ahora. Para medicamentos, embarazo o conductas con la comida que te preocupan, conversemos con tu médico o nutricionista; no cambies nada por tu cuenta.";

/**
 * Números de nutrición escritos a mano (seguidos de kcal, g, kg, %, etc.) que no vienen del sistema.
 * Minutos, horas y conteos ("2 colaciones", "30 min antes") no son valores nutricionales y no se bloquean.
 */
export function unverifiedNutritionNumbers(
  reply: string,
  allowed: Set<number>,
): number[] {
  const out: number[] = [];
  const re =
    /(\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:[.,]\d+)?)\s*(kcal|calor[ií]as|kilocalor[ií]as|g\b|gr\b|gramos?|kg|kilos?|%|por ?ciento|mg|ml\b)/gi;
  for (const m of reply.matchAll(re)) {
    const n = numbersIn(m[1])[0];
    if (!Number.isFinite(n)) continue;
    if (
      [...allowed].some((a) => Math.abs(a - n) < 0.051 || Math.round(a) === n)
    )
      continue;
    out.push(n);
  }
  return out;
}
