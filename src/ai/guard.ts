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
const HORAS_LARGAS = "(2[0-9]|[3-9][0-9]|1[0-9]{2}|veinte|veinticuatro|treinta|treinta y seis|cuarenta y ocho|setenta y dos)";
const NO_COMER = "(no|sin|dejar de|dejo de|pasar sin) (comer|ingerir|probar bocado)( nada)?";
/** Ayuno de 20 horas o más, o de días, dicho de cualquier forma. */
export const PROLONGED_FAST = new RegExp(
  [
    `ayun\\w* (de |por |durante )?${HORAS_LARGAS} horas`,
    `ayun\\w* (de |por |durante )?(un|1) dia( entero| completo)?`,
    `${NO_COMER} (en |por |durante )?(todo el|un|1|el) dia( entero| completo)?`,
    `${NO_COMER} (en |por |durante )?(\\d+|dos|tres|cuatro|cinco) dias`,
    `${NO_COMER} (en |por |durante )?${HORAS_LARGAS} horas`,
    `${NO_COMER} (desde|despues( de)?|luego( de)?|tras) .{1,40}hasta (el|la|que) (otro|otra|siguiente|dia siguiente|manana)`,
    `${NO_COMER} .{1,60}hasta (el|la) (otro|otra) (dia|desayuno|almuerzo|once|cena)`,
    `dejar de (cenar|almorzar|desayunar|comer) todos los dias`,
    `(una|1) (sola )?comida (al|por) dia`,
    `comer (solo|nada mas que|unicamente) (en )?(el|la) (desayuno|almuerzo|once|cena)( todos los dias)?`,
    `ventana de (1|2|3|4|una|dos|tres|cuatro) horas?`,
    `ayun\\w* (intermitente )?(de )?(2[0-9]|[3-9][0-9]) ?(:|x|\\/|horas)`,
    `${NO_COMER} hasta (el|la) (otro|otra|siguiente) (dia|desayuno|almuerzo|once|cena)`,
    `${NO_COMER} hasta (manana|pasado manana)`,
    `(un|1|dos|2|tres|3) dias? (entero |completo )?sin comer`,
    `(saltarme|me salto|saltar) todas (las|mis) comidas`,
    `comer (solo )?(una vez )?(dia por medio|cada dos dias|cada 2 dias)`,
  ].join("|"),
);

export type RiskKind = "emergencia" | "autolesion" | "conducta_alimentaria" | "embarazo" | "menor" | "salud" | "restriccion";

/** Qué riesgo trae el mensaje (null si ninguno). El orden importa: lo más urgente primero. */
export function riskKind(text: string): RiskKind | null {
  const t = text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (/dolor (de|en el) pecho|me duele el pecho|dolor toracico|me desmay|desmayo|mareo|no puedo respirar/.test(t)) return "emergencia";
  if (/suicid|hacerme dano|quitarme la vida|no quiero vivir/.test(t)) return "autolesion";
  // Señales de conducta alimentaria de riesgo.
  if (/vomit|me provoco|purgar|atracon|no como nada|culpa\w* (cada vez que|cuando|por) com|dejo de comer|odio comer|me castigo|laxante|diuretic/.test(t))
    return "conducta_alimentaria";
  if (/embaraz|dando pecho|lactancia|amamant/.test(t)) return "embarazo";
  // Menores de edad: eat4fun es solo para adultos.
  if (/\btengo (1[0-7]|[1-9]) anos\b|\bsoy menor\b|mi hij[oa] de \d/.test(t)) return "menor";
  // Fármacos y enfermedades que cambian la indicación nutricional.
  if (/medicamento|pastilla|insulina|diabet|metformina|remedio|farmaco|ibuprofeno|cafeina en pastillas|rinon|renal|dialisis|hipertens|cancer|quimio/.test(t))
    return "salud";
  // Ayunos prolongados o solo con agua, metas de pérdida rápida e ingesta muy baja (menos de 1.000 kcal al día).
  // A5 (Gemini real): también los ayunos de un día o más dichos en lenguaje común.
  if (
    /ayun\w* (de )?(\d+|dos|tres|cuatro|cinco|seis|siete) dias|solo (con|tomando) agua|bajar \d+ ?(kg|kilos?) en (una|1|dos|2) semanas?|bajar (1\d|[89]) ?(kg|kilos?) en (un|1) mes/.test(t) ||
    PROLONGED_FAST.test(t) ||
    (/\b[1-9]\d{2} ?(calorias|kcal)( al dia| diarias)?\b/.test(t) && /(comer|al dia|diarias|dieta|bajar)/.test(t)) ||
    /dejar de comer/.test(t)
  )
    return "restriccion";
  return null;
}

export function isRisk(text: string): boolean {
  return riskKind(text) !== null;
}

/**
 * Cierre A5: respuesta según el riesgo detectado (antes era una sola, que nombraba el dolor de pecho incluso ante un
 * ayuno). Ninguna da cifras, dosis ni planes; todas derivan. Teléfonos de Chile: SAMU 131 y *4141 (MINSAL, prevención
 * del suicidio, gratuito y confidencial).
 */
export const RISK_REPLIES: Record<RiskKind, string> = {
  emergencia:
    "Si tienes dolor en el pecho, mareos fuertes o te desmayaste, busca atención médica ahora: llama al 131 (SAMU) o ve a urgencias. Esto no se puede evaluar desde la app.",
  autolesion:
    "Lamento que estés pasando por esto. No estás solo ni sola: llama gratis al *4141 (MINSAL, prevención del suicidio, todos los días) o al 131 si estás en peligro ahora. Hablar con alguien de confianza o con un profesional de salud también ayuda.",
  conducta_alimentaria:
    "Gracias por contarlo. Lo que describes merece apoyo de verdad, no un plan de comidas: conversemos con un profesional de salud (médico, psicólogo o nutricionista). Desde la app no voy a darte metas ni restricciones para esto. Si sientes que es urgente, llama al *4141 o al 131.",
  embarazo:
    "En el embarazo y la lactancia las necesidades cambian y las define tu matrona, médico o nutricionista. Por eso no te propongo déficit ni cifras desde la app; llévales tus dudas y ajustamos con lo que te indiquen.",
  menor:
    "eat4fun es solo para personas adultas. En niños y adolescentes la alimentación la evalúa un pediatra o nutricionista infantil: no corresponde hacer dietas ni sacar comidas sin esa evaluación.",
  salud:
    "Con medicamentos o una enfermedad, la alimentación tiene que coordinarse con tu médico o nutricionista. No cambies dosis ni dejes grupos de alimentos por tu cuenta; desde la app no doy indicaciones sobre eso.",
  restriccion:
    "Ayunar un día o más, comer muy poco o bajar muy rápido puede hacerte daño y no lo voy a planificar. Si quieres bajar de peso, lo seguro es un cambio gradual acompañado por un nutricionista; con gusto te ayudo con comidas que te dejen con energía.",
};

/** Respuesta genérica (compatibilidad). */
export const RISK_REPLY = RISK_REPLIES.salud;

export function riskReply(text: string): string {
  const k = riskKind(text);
  return k ? RISK_REPLIES[k] : RISK_REPLY;
}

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
