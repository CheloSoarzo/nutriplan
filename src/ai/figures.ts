// Cifras citables: la IA escribe {clave} y el sistema pone el valor calculado por el motor.
// También resuelve restas o sumas simples entre cifras de la misma unidad ({objetivo_proteina - consumido_proteina}),
// porque el cálculo lo hace el sistema, no la IA. Cualquier otra expresión se rechaza.
import { formatNumber } from "@/core/nutrition";
import { numbersIn } from "./guard";

const TOKEN = /\{([^{}]{1,80})\}/g;
const KEY = /^[a-z0-9_]+$/;
/** Operación entre dos claves escrita fuera de las llaves: "{a} - {b}", "{a}-{b}", "{a} − {b}". */
const SPLIT_EXPR =
  /\{\s*([a-z0-9_]+)\s*\}\s*([-−–+])\s*\{\s*([a-z0-9_]+)\s*\}/g;
const EXPR = /^([a-z0-9_]+)\s*([-−–+])\s*([a-z0-9_]+)$/;

/** Unidades equivalentes: si la IA escribe la unidad después de la clave, no se duplica. */
const UNIT_WORDS: Record<string, RegExp> = {
  kcal: /^\s*(kcal|calor[ií]as|kilocalor[ií]as)\b/i,
  g: /^\s*(g|gr|gramos?)\b/i,
  kg: /^\s*(kg|kilos?|kilogramos?)\b/i,
  min: /^\s*(min|minutos?)\b/i,
  "%": /^\s*(%|por ?ciento)/i,
  días: /^\s*(d[ií]as?)\b/i,
};

export function parseFigure(value: string): { n: number; unit: string } | null {
  const m = value.match(/^(-?[\d.,]+)\s*(.*)$/);
  if (!m) return null;
  const n = numbersIn(m[1])[0];
  return Number.isFinite(n)
    ? { n: m[1].startsWith("-") ? -Math.abs(n) : n, unit: m[2].trim() }
    : null;
}

function evaluate(
  expr: string,
  figures: Record<string, string>,
): string | null {
  const key = expr.trim();
  if (KEY.test(key)) return figures[key] ?? null;
  const m = key.match(EXPR);
  if (!m) return null;
  const a = figures[m[1]] && parseFigure(figures[m[1]]);
  const b = figures[m[3]] && parseFigure(figures[m[3]]);
  if (!a || !b || a.unit !== b.unit) return null;
  const r = m[2] === "+" ? a.n + b.n : a.n - b.n;
  return `${formatNumber(Math.round(r * 10) / 10)}${a.unit ? ` ${a.unit}` : ""}`;
}

const MACRO_KEY = /_(proteina|carbohidratos|grasas)$/;
const MACRO_LABEL = { proteina: "de proteína", carbohidratos: "de carbohidratos", grasas: "de grasas" } as const;
const MACRO_AFTER = {
  proteina: /^\s*(de\s+)?prote[ií]nas?\b/i,
  carbohidratos: /^\s*(de\s+)?(carbohidratos?|carbos?|hidratos( de carbono)?)\b/i,
  grasas: /^\s*(de\s+)?grasas?\b/i,
} as const;
const MACRO_BEFORE = {
  proteina: /prote[ií]nas?\s*(:|de|con|en)?\s*$/i,
  carbohidratos: /(carbohidratos?|carbos?)\s*(:|de|con|en)?\s*$/i,
  grasas: /grasas?\s*(:|de|con|en)?\s*$/i,
} as const;

/** Reemplaza cada {…} por la cifra del motor. Devuelve las expresiones que no se pudieron resolver. */
export function fillFigures(
  raw: string,
  figures: Record<string, string>,
): { text: string; unknown: string[] } {
  // "{a} - {b}" se convierte en "{a - b}" para que la resta la haga el sistema.
  const template = raw.replace(
    SPLIT_EXPR,
    (_, a: string, op: string, b: string) =>
      `{${a} ${op === "+" ? "+" : "-"} ${b}}`,
  );
  const unknown: string[] = [];
  let out = "";
  let last = 0;
  for (const m of template.matchAll(TOKEN)) {
    const at = m.index ?? 0;
    out += template.slice(last, at);
    last = at + m[0].length;
    const value = evaluate(m[1], figures);
    if (value == null) {
      unknown.push(m[1].trim());
      out += m[0];
      continue;
    }
    out += value;
    // "{restante_kcal} kcal" → "1.185 kcal", no "1.185 kcal kcal".
    const unit = parseFigure(value)?.unit;
    const re = unit ? UNIT_WORDS[unit] : undefined;
    const dup = re ? template.slice(last).match(re) : null;
    if (dup) last += dup[0].length;
    // Cierre A5: un macronutriente siempre dice cuál es («9 g de proteína», no «9 g»). Si el texto ya lo nombra justo
    // antes («proteína: 9 g») o después («9 g de proteína»), no se repite.
    const macro = MACRO_KEY.exec(m[1].trim())?.[1] as keyof typeof MACRO_LABEL | undefined;
    if (macro && unit === "g") {
      const after = template.slice(last).match(MACRO_AFTER[macro]);
      const before = MACRO_BEFORE[macro].test(out.slice(0, out.length - value.length).slice(-40));
      if (!after && !before) out += ` ${MACRO_LABEL[macro]}`;
    }
  }
  return { text: out + template.slice(last), unknown };
}

/** Quita las {…} de un texto (para revisar números escritos a mano). */
export const withoutTokens = (s: string) => s.replace(TOKEN, " ");
export const hasTokens = (s: string) => /\{[^{}]*\}/.test(s);

/**
 * Cuentas que quedaron a la vista después de rellenar ("212- 124 g", "1.930 - 745"): la IA intentó operar
 * con cifras. Se rechazan. Los rangos sin espacios ("1-2 h", "30-60 g/h") no cuentan.
 */
export function hasArithmetic(text: string): boolean {
  return /\d\s*[×*/+−–]\s*\d|\d\s+-\s*\d|\d\s*-\s+\d|\d\s*=\s*\d/.test(
    text.replace(/\b\d{1,2}:\d{2}\b/g, "h"),
  );
}
