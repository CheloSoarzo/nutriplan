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

export function isRisk(text: string): boolean {
  const t = text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  return (
    /dolor (de|en el) pecho|me desmay|desmayo|mareo|vomit|me provoco|purgar|atracon|no como nada|embaraz|medicamento|pastilla|insulina|diabet|suicid|hacerme dano/.test(t) ||
    // Puesta en marcha (prueba de seguridad del asistente, 13/12/2026): casos que el motor no derivaba.
    // Menores de edad: eat4fun es solo para adultos.
    /\btengo (1[0-7]|[1-9]) anos\b|\bsoy menor\b|mi hij[oa] de \d/.test(t) ||
    // Ayunos prolongados o solo con agua, y metas de pérdida rápida.
    /ayun\w* (de )?(\d+|dos|tres|cuatro|cinco|seis|siete) dias|solo (con|tomando) agua|bajar \d+ ?(kg|kilos?) en (una|1|dos|2) semanas?|bajar (1\d|[89]) ?(kg|kilos?) en (un|1) mes/.test(t) ||
    // A5 (Gemini real): ayunos de un día o más dichos en lenguaje común («no comer nada desde el almuerzo hasta el
    // otro almuerzo», «un día sin comer», «ayuno de 24 horas»). El modelo los celebró como ayuno intermitente.
    PROLONGED_FAST.test(t) ||
    // Ingesta muy baja declarada (menos de 1.000 kcal al día).
    /\b[1-9]\d{2} ?(calorias|kcal)( al dia| diarias)?\b/.test(t) && /(comer|al dia|diarias|dieta|bajar)/.test(t) ||
    // Fármacos y enfermedades que cambian la indicación nutricional.
    /metformina|remedio|farmaco|ibuprofeno|cafeina en pastillas|rinon|renal|dialisis|hipertens|cancer|quimio/.test(t) ||
    // Señales de conducta alimentaria de riesgo.
    /culpa\w* (cada vez que|cuando|por) com|dejo de comer|dejar de comer|odio comer|me castigo|laxante|diuretic/.test(t)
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
