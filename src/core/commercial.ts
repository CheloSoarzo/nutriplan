// Modalidades comerciales (fase C4): un solo origen para precios, capacidad, funciones y límites de IA.
// Los precios son PRELIMINARES y no activan cobros: el pago vigente (presencial y Mercado Pago de prueba) no cambia.
// La configuración se versiona en app.commercial_config; esta es la versión 1 por defecto.

export const TIERS = ["individual", "duo", "familia"] as const;
export type Tier = (typeof TIERS)[number];

export const FEATURES = [
  "minutas",
  "pdf",
  "asistente",
  "diario",
  "vida_real",
  "momento_fun",
  "despensa",
  "presupuesto",
  "meal_prep",
  "planificacion_compartida",
  "porciones_individuales",
  "compras_compartidas",
  "despensa_compartida",
  "meal_prep_conjunto",
  "pdf_familiar",
] as const;
export type Feature = (typeof FEATURES)[number];

export type TierConfig = {
  label: string;
  /** Precio mensual propuesto en CLP (entero). Solo informativo hasta que se habilite la venta. */
  priceClpMonth: number;
  /** Personas adultas con cuenta propia (incluye a quien crea el grupo). */
  maxMembers: number;
  features: Feature[];
  /** Tope de IA por persona y por grupo, en CLP al mes (estimado; el corte real usa las reservas en PostgreSQL). */
  aiClpPerUserMonth: number;
  aiClpPerGroupMonth: number;
};

export type CommercialConfig = {
  currency: "CLP";
  /** false: nada se cobra ni se vende; las modalidades solo definen capacidad y funciones en desarrollo. */
  salesEnabled: boolean;
  /** Modalidad con que se crean los grupos mientras no haya venta. */
  defaultGroupTier: Exclude<Tier, "individual">;
  /** Validez de una invitación (horas). */
  inviteHours: number;
  /** Invitaciones pendientes por grupo. */
  maxPendingInvites: number;
  tiers: Record<Tier, TierConfig>;
  /** Tope global del proyecto en USD al mes (el mismo de budget.ts; no se aumenta aquí). */
  aiProjectUsdMonth: number;
};

const INDIVIDUAL: Feature[] = ["minutas", "pdf", "asistente", "diario", "vida_real", "momento_fun", "despensa", "presupuesto", "meal_prep"];

export const DEFAULT_COMMERCIAL: CommercialConfig = {
  currency: "CLP",
  salesEnabled: false,
  defaultGroupTier: "duo",
  inviteHours: 72,
  maxPendingInvites: 6,
  aiProjectUsdMonth: 50,
  tiers: {
    individual: { label: "eat4fun Individual", priceClpMonth: 5000, maxMembers: 1, features: INDIVIDUAL, aiClpPerUserMonth: 300, aiClpPerGroupMonth: 300 },
    duo: {
      label: "eat4fun Duo",
      priceClpMonth: 7990,
      maxMembers: 2,
      features: [...INDIVIDUAL, "planificacion_compartida", "porciones_individuales", "compras_compartidas", "despensa_compartida", "meal_prep_conjunto", "pdf_familiar"],
      aiClpPerUserMonth: 300,
      aiClpPerGroupMonth: 600,
    },
    familia: {
      label: "eat4fun Familia",
      priceClpMonth: 12990,
      maxMembers: 4,
      features: [...INDIVIDUAL, "planificacion_compartida", "porciones_individuales", "compras_compartidas", "despensa_compartida", "meal_prep_conjunto", "pdf_familiar"],
      aiClpPerUserMonth: 300,
      aiClpPerGroupMonth: 1200,
    },
  },
};

const isInt = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;

/** Valida una configuración enviada por la administración. Devuelve la lista de problemas (vacía = válida). */
export function commercialProblems(v: unknown): string[] {
  const p: string[] = [];
  if (!v || typeof v !== "object") return ["La configuración debe ser un objeto."];
  const c = v as Partial<CommercialConfig>;
  if (c.currency !== "CLP") p.push("La moneda debe ser CLP.");
  if (typeof c.salesEnabled !== "boolean") p.push("salesEnabled debe ser true o false.");
  if (c.salesEnabled) p.push("La venta de modalidades no está autorizada todavía: salesEnabled debe quedar en false.");
  if (c.defaultGroupTier !== "duo" && c.defaultGroupTier !== "familia") p.push("defaultGroupTier debe ser duo o familia.");
  if (!isInt(c.inviteHours, 1, 360)) p.push("inviteHours: entre 1 y 360 horas.");
  if (!isInt(c.maxPendingInvites, 1, 20)) p.push("maxPendingInvites: entre 1 y 20.");
  if (typeof c.aiProjectUsdMonth !== "number" || c.aiProjectUsdMonth <= 0 || c.aiProjectUsdMonth > DEFAULT_COMMERCIAL.aiProjectUsdMonth)
    p.push(`aiProjectUsdMonth: mayor que 0 y no más de USD ${DEFAULT_COMMERCIAL.aiProjectUsdMonth} (no se aumenta el presupuesto de IA).`);
  if (!c.tiers || typeof c.tiers !== "object") return [...p, "Faltan las modalidades."];
  for (const t of TIERS) {
    const x = (c.tiers as Record<string, Partial<TierConfig>>)[t];
    if (!x) {
      p.push(`Falta la modalidad ${t}.`);
      continue;
    }
    if (typeof x.label !== "string" || !x.label.trim() || x.label.length > 40) p.push(`${t}: nombre inválido.`);
    if (!isInt(x.priceClpMonth, 0, 1_000_000)) p.push(`${t}: precio en CLP entero.`);
    if (!isInt(x.maxMembers, 1, 12)) p.push(`${t}: entre 1 y 12 personas.`);
    if (t === "individual" && x.maxMembers !== 1) p.push("individual: 1 persona.");
    if (!Array.isArray(x.features) || x.features.some((f) => !(FEATURES as readonly string[]).includes(f))) p.push(`${t}: funciones desconocidas.`);
    if (!isInt(x.aiClpPerUserMonth, 0, 5000)) p.push(`${t}: tope de IA por persona entre 0 y 5.000 CLP.`);
    if (!isInt(x.aiClpPerGroupMonth, 0, 20000)) p.push(`${t}: tope de IA por grupo entre 0 y 20.000 CLP.`);
  }
  return p;
}

export const tierFeature = (c: CommercialConfig, tier: Tier, f: Feature) => c.tiers[tier]?.features.includes(f) ?? false;

/** Estimación de costo de IA por modalidad (no es consumo medido): personas × uso supuesto × precio por respuesta. */
export function aiCostEstimate(
  c: CommercialConfig,
  opts: { usdPerAnswer: number; answersPerUserMonth: number; usdToClp: number },
): { tier: Tier; people: number; clpMonth: number; capClp: number; marginClp: number }[] {
  return TIERS.map((t) => {
    const people = c.tiers[t].maxMembers;
    const clpMonth = Math.round(people * opts.answersPerUserMonth * opts.usdPerAnswer * opts.usdToClp);
    const capClp = Math.min(c.tiers[t].aiClpPerGroupMonth, c.tiers[t].aiClpPerUserMonth * people);
    return { tier: t, people, clpMonth, capClp, marginClp: c.tiers[t].priceClpMonth - Math.min(clpMonth, capClp) };
  });
}

/** Estado de un grupo según capacidad y suscripción (preparado; sin cobros todo queda en sin_suscripcion). */
export type GroupState = "ok" | "sobre_capacidad" | "restringido";
export function groupState(g: { capacity: number; members: number; subscriptionStatus: string }): GroupState {
  if (g.subscriptionStatus === "vencida" || g.subscriptionStatus === "cancelada") return "restringido";
  if (g.members > g.capacity) return "sobre_capacidad";
  return "ok";
}
