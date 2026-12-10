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

export type MessageKey = "almuerzo_pendiente" | "entreno_completado" | "regreso" | "saludo" | "foto_confirmada";

type Vars = Record<string, string | number>;

/*
  Plantillas: {ap:a|b|c} = primer apelativo autorizado de la lista, o nada.
  {sw:x} = garabato situacional x si está permitido, o nada.
  {g:masc|fem|neutro} = concordancia según trato.
  Los números entran como {n:clave} y el servidor los rellena desde el motor.
*/
const TEMPLATES: Record<MessageKey, Record<Style, string>> = {
  saludo: {
    profesional: "Buenos días, {nombre}. Hoy es día de {n:tipo}: tu objetivo es {n:kcal} kcal.",
    amigable: "¡Hola, {nombre}! Hoy toca {n:tipo}. Tu objetivo: {n:kcal} kcal.",
    divertido: "¡{nombre}! Hoy es día de {n:tipo} y la comida viene con refuerzos: {n:kcal} kcal.",
    chileno: "{sw:ya po}, {nombre}, hoy toca {n:tipo}. Son {n:kcal} kcal, {sw:bacán}.",
    sinfiltro: "Ya po {ap:wn|weón|weona|compadre|amiga}, hoy toca {n:tipo}. {sw:puta la wea}, son {n:kcal} kcal: a comer bien.",
  },
  almuerzo_pendiente: {
    profesional: "Aún no registras el almuerzo. ¿Quieres hacerlo ahora?",
    amigable: "¿Y el almuerzo? Regístralo en un toque con una foto.",
    divertido: "Tu almuerzo está en modo incógnito. ¿Le sacamos una foto?",
    chileno: "Ya po, ¿almorzamos o no? Regístralo en un toque.",
    sinfiltro: "Ya po, {ap:wn|weón|weona|compadre|amiga}, ¿almorzaste o te comiste el aire?",
  },
  entreno_completado: {
    profesional:
      "Entrenamiento registrado. Tu cena de hoy incluye {n:carbs} g más de carbohidratos para recuperarte.",
    amigable: "¡Bien hecho! Entrenamiento listo. Tu cena trae {n:carbs} g más de carbohidratos.",
    divertido: "Entrenamiento: completado. Músculos: pidiendo comida. La cena trae {n:carbs} g más de carbohidratos.",
    chileno: "¡{sw:la raja}! Entrenamiento listo. Esta noche tu cena trae {n:carbs} g más de carbohidratos.",
    sinfiltro:
      "¡{ap:crack|seca|reina|compadre|culiao}! {sw:puta la wea}, le pegaste duro hoy. Ojo, la cena trae {n:carbs} g más de carbohidratos.",
  },
  regreso: {
    profesional: "{g:Bienvenido|Bienvenida|Te damos la bienvenida} de vuelta. Retomamos el plan desde hoy.",
    amigable: "¡Qué bueno verte! Partimos de nuevo desde hoy, sin drama.",
    divertido: "¡Volviste! El plan te esperaba con café. Partimos hoy.",
    chileno: "¡Qué bueno verte! Partimos de nuevo desde hoy, sin culpas.",
    sinfiltro: "¿Dónde estabai, {ap:compadre|cabra|hermano|amiga}? Nada de culpas, partimos de nuevo hoy.",
  },
  foto_confirmada: {
    profesional: "Comida registrada: {n:kcal} kcal.",
    amigable: "¡Listo! Registré {n:kcal} kcal.",
    divertido: "Foto procesada, plato registrado: {n:kcal} kcal. Cero filtros de Instagram.",
    chileno: "{sw:bacán}, quedó registrado: {n:kcal} kcal.",
    sinfiltro: "Listo {ap:wn|weona|compadre|amiga}, {n:kcal} kcal registradas. {sw:la raja}.",
  },
};

export type RenderContext = { channel?: "app" | "push"; risk?: boolean };

export function render(key: MessageKey, profile: CommunicationProfile, vars: Vars, ctx: RenderContext = {}): string {
  let style = profile.style;
  // Modo prudente: ante riesgo, siempre Profesional. Push: nunca garabatos (D33, propuesta 10).
  if (ctx.risk) style = "profesional";
  else if (ctx.channel === "push" && (style === "sinfiltro" || style === "chileno")) style = "amigable";

  const effective: CommunicationProfile = { ...profile, style };
  let out = TEMPLATES[key][style];

  out = out.replace(/\{ap:([^}]+)\}/g, (_, list: string) => {
    const term = list.split("|").find((t) => canUseTerm(effective, t));
    return term ?? "";
  });
  out = out.replace(/\{sw:([^}]+)\}/g, (_, term: string) => (canUseTerm(effective, term) ? term : ""));
  out = out.replace(/\{g:([^|}]*)\|([^|}]*)\|([^}]*)\}/g, (_, m: string, f: string, n: string) =>
    profile.treatment === "masculino" ? m : profile.treatment === "femenino" ? f : n,
  );
  out = out.replace(/\{n:([a-z]+)\}/g, (_, k: string) => String(vars[k] ?? ""));
  out = out.replace(/\{nombre\}/g, profile.nickname || profile.name);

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
  adultConfirmed: true,
  strongTermConsent: false,
};
