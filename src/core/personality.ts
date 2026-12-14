// Motor de personalidad — capa de presentación pura.
// Recibe un mensaje ya decidido (con sus números) y solo cambia las palabras alrededor.
// Reglas de la propuesta v0.3 + ADR D13 y D33.

export type Style = "profesional" | "amigable" | "divertido" | "chileno" | "sinfiltro";
export type Treatment = "masculino" | "femenino" | "neutro";

export const STYLES: { id: Style; name: string; description: string; adultOnly?: boolean }[] = [
  { id: "profesional", name: "Profesional", description: "Claro y sobrio. Sin modismos." },
  { id: "amigable", name: "Amigable", description: "Cercano y cálido. El estilo por defecto." },
  { id: "divertido", name: "Divertido", description: "Liviano, con humor suave." },
  { id: "chileno", name: "Chileno", description: "Ya po, bacán, la raja. Sin garabatos fuertes." },
  {
    id: "sinfiltro",
    name: "Chileno sin filtro",
    description: "Garabatos y trato de confianza. Solo mayores de 18, con tu autorización.",
    adultOnly: true,
  },
];

export type CommunicationProfile = {
  name: string;
  nickname?: string;
  pronouns: string;
  treatment: Treatment;
  style: Style;
  /** 0 ninguno · 1 suaves · 2 fuertes situacionales · 3 fuertes dirigidos */
  swearLevel: 0 | 1 | 2 | 3;
  humorLevel: 0 | 1 | 2 | 3;
  situationalSwearing: boolean;
  /** Apelativos que la persona marcó uno por uno. */
  authorizedTerms: string[];
  blockedWords: string[];
  adultConfirmed: boolean;
  /** Autorización separada para «culiao» (D33). */
  strongTermConsent: boolean;
};

export type VocabularyEntry = {
  term: string;
  kind: "situacional" | "apelativo";
  treatment: Treatment | "cualquiera";
  level: 1 | 2 | 3;
  needsAdult?: boolean;
  needsSeparateConsent?: boolean;
};

export const VOCABULARY: VocabularyEntry[] = [
  { term: "ya po", kind: "situacional", treatment: "cualquiera", level: 1 },
  { term: "bacán", kind: "situacional", treatment: "cualquiera", level: 1 },
  { term: "la raja", kind: "situacional", treatment: "cualquiera", level: 1 },
  { term: "qué paja", kind: "situacional", treatment: "cualquiera", level: 1 },
  { term: "puta la wea", kind: "situacional", treatment: "cualquiera", level: 2 },
  { term: "ctm", kind: "situacional", treatment: "cualquiera", level: 2 },
  { term: "por la chucha", kind: "situacional", treatment: "cualquiera", level: 2 },
  { term: "compadre", kind: "apelativo", treatment: "masculino", level: 1 },
  { term: "hermano", kind: "apelativo", treatment: "masculino", level: 1 },
  { term: "maestro", kind: "apelativo", treatment: "masculino", level: 1 },
  { term: "crack", kind: "apelativo", treatment: "masculino", level: 1 },
  { term: "amiga", kind: "apelativo", treatment: "femenino", level: 1 },
  { term: "reina", kind: "apelativo", treatment: "femenino", level: 1 },
  { term: "seca", kind: "apelativo", treatment: "femenino", level: 1 },
  { term: "cabra", kind: "apelativo", treatment: "femenino", level: 1 },
  { term: "wn", kind: "apelativo", treatment: "masculino", level: 2, needsAdult: true },
  { term: "weón", kind: "apelativo", treatment: "masculino", level: 2, needsAdult: true },
  { term: "weona", kind: "apelativo", treatment: "femenino", level: 2, needsAdult: true },
  {
    term: "culiao",
    kind: "apelativo",
    treatment: "masculino",
    level: 3,
    needsAdult: true,
    needsSeparateConsent: true,
  },
];

/** Palabras que nunca se generan automáticamente, aunque alguien las agregue. */
export const NEVER_AUTO = ["culia"];

const STYLE_MAX_SWEAR: Record<Style, number> = {
  profesional: 0,
  amigable: 0,
  divertido: 0,
  chileno: 1,
  sinfiltro: 3,
};

export function canUseTerm(profile: CommunicationProfile, term: string): boolean {
  const entry = VOCABULARY.find((v) => v.term === term);
  if (!entry) return false;
  if (NEVER_AUTO.includes(term)) return false;
  if (profile.blockedWords.some((b) => b.trim() && term.includes(b.trim().toLowerCase()))) return false;
  // Los modismos de nivel 1 los permite el estilo; los niveles 2 y 3 exigen además el nivel elegido por la persona.
  const styleMax = STYLE_MAX_SWEAR[profile.style];
  if (entry.level > styleMax) return false;
  if (entry.level >= 2 && entry.level > profile.swearLevel) return false;
  if (entry.needsAdult && !profile.adultConfirmed) return false;
  if (entry.kind === "situacional") {
    return entry.level < 2 || profile.situationalSwearing;
  }
  // Apelativo: siempre requiere estar en la lista autorizada y calzar con el trato.
  if (profile.treatment === "neutro") return false;
  if (entry.treatment !== profile.treatment) return false;
  if (!profile.authorizedTerms.includes(term)) return false;
  if (entry.needsSeparateConsent && !profile.strongTermConsent) return false;
  return true;
}

export type MessageKey =
  | "almuerzo_pendiente"
  | "entreno_completado"
  | "entreno_sin_cambio"
  | "regreso"
  | "saludo"
  | "intro_asistente"
  | "foto_confirmada";

type Vars = Record<string, string | number>;

/*
  Plantillas: {ap:a|b|c} = primer apelativo autorizado de la lista, o nada.
  {sw:x} = garabato situacional x si está permitido, o nada.
  {g:masc|fem|neutro} = concordancia según trato.
  Los números entran como {n:clave} y el servidor los rellena desde el motor.
  Una lista = variantes que rotan (ctx.variant, p. ej. el día del mes) para no repetir el mismo chiste a diario.
  Regla de tono: máximo un remate por mensaje; los datos van claros y sin chiste encima.
*/
type T = string | string[];
const TEMPLATES: Record<MessageKey, Record<Style, T>> = {
  saludo: {
    profesional: "Hola, {nombre}",
    amigable: "¡Hola, {nombre}!",
    divertido: ["¡Hola, {nombre}!", "¡Buenas, {nombre}!", "¡Vamos, {nombre}!"],
    chileno: ["¿Cómo va, {nombre}?", "¡Buenas, {nombre}!", "¿Qué tal, {nombre}?"],
    sinfiltro: ["¿Qué onda, {ap:wn|weón|weona|compadre|amiga}?", "¡Buenas, {ap:compadre|crack|amiga|wn}!", "¿Cómo va, {nombre}?"],
  },
  intro_asistente: {
    profesional: "Hoy es día de {n:tipo}: tu objetivo es {n:kcal} kcal. ¿En qué te ayudo?",
    amigable: "Hoy toca {n:tipo}, con {n:kcal} kcal de objetivo. ¿En qué te ayudo?",
    divertido: "Hoy toca {n:tipo}: {n:kcal} kcal de objetivo. ¿Qué necesitas?",
    chileno: "Hoy toca {n:tipo}, con {n:kcal} kcal. ¿En qué te ayudo?",
    sinfiltro: "Hoy toca {n:tipo}, {n:kcal} kcal. ¿Qué necesitai, {ap:compadre|crack|amiga|wn}?",
  },
  almuerzo_pendiente: {
    profesional: "Aún no registras el almuerzo. ¿Quieres hacerlo ahora?",
    amigable: "¿Y el almuerzo? Regístralo en un toque con una foto.",
    divertido: ["¿Ya almorzaste? Una foto y listo.", "El almuerzo sigue sin registrar. ¿Foto?"],
    chileno: ["¿Almorzaste? Regístralo en un toque.", "Falta el almuerzo. Una foto y listo."],
    sinfiltro: ["Ya po, {ap:wn|weón|weona|compadre|amiga}, ¿almorzaste o no?", "Falta el almuerzo, {ap:compadre|crack|amiga|wn}. Una foto y listo."],
  },
  entreno_completado: {
    profesional: "Entrenamiento registrado. Tu día suma {n:carbs} g de carbohidratos para recuperarte.",
    amigable: "¡Bien hecho! Tu día suma {n:carbs} g de carbohidratos para recuperarte.",
    divertido: ["¡Bien ahí! Tu día suma {n:carbs} g de carbohidratos.", "Sesión lista. Sumamos {n:carbs} g de carbohidratos a tu día."],
    chileno: ["¡{sw:la raja}! Sesión lista: tu día suma {n:carbs} g de carbohidratos.", "¡Bien ahí! Tu día suma {n:carbs} g de carbohidratos."],
    sinfiltro:
      "¡{ap:crack|seca|reina|compadre|culiao}! {sw:puta la wea}, le pegaste duro. Tu día suma {n:carbs} g de carbohidratos.",
  },
  entreno_sin_cambio: {
    profesional: "Entrenamiento registrado. Tu objetivo de hoy no cambia.",
    amigable: "¡Bien hecho! Quedó registrado; tu objetivo de hoy sigue igual.",
    divertido: "Sesión registrada. Tu objetivo de hoy sigue igual.",
    chileno: "¡Bien ahí! Quedó registrado; tu objetivo sigue igual.",
    sinfiltro: "¡Bien ahí, {ap:crack|compadre|amiga}! Quedó registrado; el objetivo sigue igual.",
  },
  regreso: {
    profesional: "{g:Bienvenido|Bienvenida|Te damos la bienvenida} de vuelta. Retomamos el plan desde hoy.",
    amigable: "¡Qué bueno verte! Partimos de nuevo desde hoy, sin drama.",
    divertido: "¡Volviste! Partimos de nuevo hoy, sin culpas.",
    chileno: "¡Qué bueno verte! Partimos de nuevo desde hoy, sin culpas.",
    sinfiltro: "¿Dónde estabai, {ap:compadre|cabra|hermano|amiga}? Nada de culpas, partimos de nuevo hoy.",
  },
  foto_confirmada: {
    profesional: "Comida registrada: {n:kcal} kcal.",
    amigable: "¡Listo! Registré {n:kcal} kcal.",
    divertido: "Plato registrado: {n:kcal} kcal.",
    chileno: "{sw:bacán}, quedó registrado: {n:kcal} kcal.",
    sinfiltro: "Listo {ap:wn|weona|compadre|amiga}, {n:kcal} kcal registradas.",
  },
};

export type RenderContext = { channel?: "app" | "push"; risk?: boolean; variant?: number };

export function render(key: MessageKey, profile: CommunicationProfile, vars: Vars, ctx: RenderContext = {}): string {
  let style = profile.style;
  // Modo prudente: ante riesgo, siempre Profesional. Push: nunca garabatos (D33, propuesta 10).
  if (ctx.risk) style = "profesional";
  else if (ctx.channel === "push" && (style === "sinfiltro" || style === "chileno")) style = "amigable";

  const effective: CommunicationProfile = { ...profile, style };
  const tpl = TEMPLATES[key][style];
  let out = Array.isArray(tpl) ? tpl[Math.abs(ctx.variant ?? 0) % tpl.length] : tpl;

  out = out.replace(/\{ap:([^}]+)\}/g, (_, list: string) => {
    const term = list.split("|").find((t) => canUseTerm(effective, t));
    return term ?? "";
  });
  out = out.replace(/\{sw:([^}]+)\}/g, (_, term: string) => (canUseTerm(effective, term) ? term : ""));
  out = out.replace(/\{g:([^|}]*)\|([^|}]*)\|([^}]*)\}/g, (_, m: string, f: string, n: string) =>
    profile.treatment === "masculino" ? m : profile.treatment === "femenino" ? f : n,
  );
  out = out.replace(/\{n:([a-z]+)\}/g, (_, k: string) => String(vars[k] ?? ""));
  const who = (profile.nickname || profile.name || "").trim();
  out = who ? out.replace(/\{nombre\}/g, who) : out.replace(/,?\s*\{nombre\}/g, "");

  return tidy(out);
}

/** Limpia comas y espacios que quedan cuando un apelativo o garabato no se usa. */
function tidy(s: string): string {
  let t = s
    .replace(/\s+,/g, ",")
    .replace(/,\s*([!?.])/g, "$1")
    .replace(/([¡¿])\s*[,!]?\s*!/g, "$1")
    .replace(/¡\s*!/g, "")
    .replace(/^\s*[,.]\s*/g, "")
    .replace(/\s{2,}/g, " ")
    .replace(/\.\s*\./g, ".")
    .replace(/,\s*,/g, ",")
    .replace(/\s+([.!?])/g, "$1")
    .replace(/\s+$/g, "")
    .trim();
  if (t.startsWith(",")) t = t.slice(1).trim();
  // Mayúscula al inicio de cada oración, también después de ¡ o ¿.
  return t.replace(/(^|[.!?]\s+)([¡¿]?)(\p{Ll})/gu, (_, a: string, b: string, c: string) => a + b + c.toUpperCase());
}

export const DEFAULT_PROFILE: CommunicationProfile = {
  name: "Matías",
  nickname: "Mati",
  pronouns: "él",
  treatment: "masculino",
  style: "chileno",
  swearLevel: 1,
  humorLevel: 2,
  situationalSwearing: false,
  authorizedTerms: ["compadre", "crack"],
  blockedWords: [],
  adultConfirmed: false, // Se confirma explícitamente en «Cómo te hablamos» (SEG-24).
  strongTermConsent: false,
};
