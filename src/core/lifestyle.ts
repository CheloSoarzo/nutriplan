// Perfil de estilo de vida (fase C1): opcional y progresivo. Sirve para ajustar el plan a la vida real (horarios,
// tiempo para cocinar, equipamiento, presupuesto). Ningún campo es obligatorio y nada se infiere: lo no respondido
// queda sin respuesta. No son datos clínicos.

export const LIFESTYLE_OPTIONS = {
  meals: ["2", "3", "4", "5", "6"],
  cookTime: ["nada", "15", "30", "60", "mas"],
  cookSkill: ["basica", "intermedia", "avanzada"],
  work: ["presencial", "remoto", "mixto", "no_trabajo"],
  shifts: ["no", "dia", "noche", "rotativos"],
  eatOut: ["nunca", "1_2", "3_5", "diario"],
  budget: ["bajo", "medio", "alto"],
  cookMode: ["diario", "lotes", "mixto"],
  variety: ["poca", "media", "mucha"],
} as const;

export const EQUIPMENT = ["refrigerador", "congelador", "microondas", "horno", "air_fryer", "olla_presion", "licuadora", "cocina_gas"] as const;
export const SLOT_PREFS = ["desayuno", "almuerzo", "once", "cena", "colacion"] as const;

export const LIFESTYLE_LABEL: Record<string, string> = {
  nada: "No cocino", "15": "Hasta 15 min", "30": "Hasta 30 min", "60": "Hasta 1 hora", mas: "Más de 1 hora",
  basica: "Básica", intermedia: "Intermedia", avanzada: "Avanzada",
  presencial: "Presencial", remoto: "Remoto", mixto: "Mixto", no_trabajo: "No trabajo fuera de casa",
  no: "No", dia: "Turnos de día", noche: "Turnos de noche", rotativos: "Turnos rotativos",
  nunca: "Nunca", "1_2": "1–2 veces por semana", "3_5": "3–5 veces por semana", diario: "Todos los días",
  bajo: "Ajustado", medio: "Medio", alto: "Holgado",
  lotes: "Cocino por lotes", poca: "Poca (me gusta repetir)", media: "Media", mucha: "Mucha",
  refrigerador: "Refrigerador", congelador: "Congelador", microondas: "Microondas", horno: "Horno", air_fryer: "Air fryer",
  olla_presion: "Olla a presión", licuadora: "Licuadora", cocina_gas: "Cocina",
};

type Opt = typeof LIFESTYLE_OPTIONS;
export type Lifestyle = {
  [K in keyof Opt]?: Opt[K][number];
} & {
  /** Horario habitual de cada comida (HH:MM). */
  times?: Partial<Record<(typeof SLOT_PREFS)[number], string>>;
  /** Comidas que suele saltarse. */
  skips?: (typeof SLOT_PREFS)[number][];
  equipment?: (typeof EQUIPMENT)[number][];
  /** En el trabajo tiene refrigerador / microondas. */
  workFridge?: boolean;
  workMicrowave?: boolean;
  /** Personas para las que cocina (incluida ella). */
  people?: number;
  /** Alimentos que suele tener en casa (ids del catálogo). */
  pantry?: string[];
  updatedAt?: string;
};

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const ID = /^[a-z0-9_]{1,64}$/;

/** Deja solo campos conocidos con valores válidos. Lo desconocido se descarta (no se guarda texto libre). */
export function sanitizeLifestyle(v: unknown, now = new Date().toISOString()): Lifestyle {
  const x = (v && typeof v === "object" && !Array.isArray(v) ? v : {}) as Record<string, unknown>;
  const out: Lifestyle = {};
  for (const [k, list] of Object.entries(LIFESTYLE_OPTIONS))
    if ((list as readonly unknown[]).includes(x[k])) (out as Record<string, unknown>)[k] = x[k];
  if (x.times && typeof x.times === "object") {
    const t: Record<string, string> = {};
    for (const s of SLOT_PREFS) {
      const val = (x.times as Record<string, unknown>)[s];
      if (typeof val === "string" && TIME.test(val)) t[s] = val;
    }
    if (Object.keys(t).length) out.times = t;
  }
  const pick = <T extends string>(arr: unknown, allowed: readonly T[]) =>
    Array.isArray(arr) ? [...new Set(arr.filter((a): a is T => (allowed as readonly unknown[]).includes(a)))] : [];
  const skips = pick(x.skips, SLOT_PREFS);
  if (skips.length) out.skips = skips;
  const eq = pick(x.equipment, EQUIPMENT);
  if (eq.length) out.equipment = eq;
  if (typeof x.workFridge === "boolean") out.workFridge = x.workFridge;
  if (typeof x.workMicrowave === "boolean") out.workMicrowave = x.workMicrowave;
  if (typeof x.people === "number" && Number.isInteger(x.people) && x.people >= 1 && x.people <= 12) out.people = x.people;
  if (Array.isArray(x.pantry)) {
    const p = [...new Set(x.pantry.filter((a): a is string => typeof a === "string" && ID.test(a)))].slice(0, 60);
    if (p.length) out.pantry = p;
  }
  if (Object.keys(out).length) out.updatedAt = now;
  return out;
}

/** Cuántas preguntas respondió (para mostrar el avance, sin exigir nada). */
export function lifestyleProgress(l: Lifestyle | null | undefined) {
  const keys = [...Object.keys(LIFESTYLE_OPTIONS), "times", "equipment", "people", "workFridge", "pantry"];
  const done = keys.filter((k) => l && (l as Record<string, unknown>)[k] !== undefined).length;
  return { done, total: keys.length };
}
