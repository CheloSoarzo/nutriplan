// Lector de informes de bioimpedancia a partir del texto (OCR local o texto del PDF).
// Soporta el informe Fitdays en español y deja un camino genérico para InBody y otros.
// NUNCA extrae datos de identificación (nombre, ID, género, edad, estatura): solo valores corporales.
// Código puro y determinista, probado con un ejemplo ANONIMIZADO (src/core/report-parser.test.ts).

import type { BodyEval } from "./body";

export type ReportKey =
  | "weightKg"
  | "fatKg"
  | "fatPct"
  | "muscleKg"
  | "muscleMassKg"
  | "waterKg"
  | "waterPct"
  | "boneKg"
  | "proteinKg"
  | "ffmKg"
  | "visceral"
  | "bmrKcal"
  | "subcutaneousPct"
  | "bodyAge"
  | "whr";

export type Confidence = "alta" | "media" | "baja";
export type ReportField = { key: ReportKey; value: number; confidence: Confidence };
export type ParsedReport = { device: string; date?: string; fields: ReportField[]; warnings: string[] };

/** Rangos físicamente plausibles para descartar lecturas imposibles del OCR. */
const PLAUSIBLE: Record<ReportKey, [number, number]> = {
  weightKg: [25, 250],
  fatKg: [1, 150],
  fatPct: [3, 70],
  muscleKg: [8, 70],
  muscleMassKg: [15, 110],
  waterKg: [12, 90],
  waterPct: [30, 75],
  boneKg: [1, 6],
  proteinKg: [3, 25],
  ffmKg: [20, 140],
  visceral: [1, 30],
  bmrKcal: [700, 4000],
  subcutaneousPct: [2, 60],
  bodyAge: [10, 99],
  whr: [0.5, 1.4],
};

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/,/g, ".");

/**
 * Número de una celda. El OCR suele perder el punto decimal ("804" por "80.4"): si se indica cuántos
 * decimales usa el informe y el número viene sin punto, se reinserta. Devuelve si hubo que inferirlo.
 */
function num(token: string | undefined, decimals = 1): { v: number; inferred: boolean } | null {
  if (!token) return null;
  const t = token.replace(/[^\d.]/g, "");
  if (!t) return null;
  if (t.includes(".")) return { v: Number(t), inferred: false };
  if (decimals > 0 && t.length > decimals) return { v: Number(t) / 10 ** decimals, inferred: true };
  return { v: Number(t), inferred: decimals > 0 };
}

/** Fila de tabla tipo "Peso 80.4 (61.2-82.8) 100.0 Estándar": valor y rango de referencia. */
function tableRow(lines: string[], label: RegExp) {
  for (const l of lines) {
    const m = l.match(label);
    if (!m) continue;
    const rest = l.slice((m.index ?? 0) + m[0].length);
    const r = rest.match(/^\s*([\d.]+)\s*[(/{\[]?\s*([\d.]+)\s*[-:–]\s*([\d.]+)/);
    if (r) return { value: num(r[1]), lo: num(r[2]), hi: num(r[3]) };
    const only = rest.match(/^\s*([\d.]+)/);
    if (only) return { value: num(only[1]), lo: null, hi: null };
  }
  return null;
}

/** Valor tipo "Grado de grasa visceral 10" o "Grasa subcutánea 17.8 %". */
function labeled(lines: string[], label: RegExp, decimals: number) {
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const m = l.match(label);
    if (!m) continue;
    const rest = l.slice((m.index ?? 0) + m[0].length);
    const r = rest.match(/^[^\d]{0,6}([\d.]+)/);
    if (r) return num(r[1], decimals);
    // En algunos informes el valor queda en la línea siguiente, solo.
    const next = lines[i + 1]?.trim().match(/^([\d.]+)\s*%?$/);
    if (!/\d/.test(rest) && next) return num(next[1], decimals);
  }
  return null;
}

export function detectDevice(text: string): string {
  const t = norm(text);
  if (/fit.{0,2}ays/.test(t) || (t.includes("peso del agua") && t.includes("masa proteica"))) return "Fitdays";
  if (t.includes("inbody")) return "InBody";
  return "Bioimpedancia (formato no reconocido)";
}

export function parseBodyReport(text: string): ParsedReport {
  const t = norm(text);
  const lines = t.split(/\n+/);
  const device = detectDevice(text);
  const fields: ReportField[] = [];
  const warnings: string[] = [];

  const push = (key: ReportKey, v: number | null | undefined, confidence: Confidence) => {
    if (v == null || !Number.isFinite(v)) return;
    const [lo, hi] = PLAUSIBLE[key];
    if (v < lo || v > hi) return; // lectura imposible: mejor dejarla vacía para que la persona la escriba
    fields.push({ key, value: Math.round(v * 100) / 100, confidence });
  };
  const conf = (r: { inferred: boolean } | null, inRange = true): Confidence => (!r ? "baja" : r.inferred || !inRange ? "media" : "alta");

  // Tabla principal (Fitdays). El rango de referencia ayuda a confirmar dónde va el decimal.
  const rows: [ReportKey, RegExp][] = [
    ["weightKg", /(^|\s)peso(?!\s*(del|corporal|objetivo|\())/],
    ["fatKg", /masa grasa(?!\s*\()/],
    ["boneKg", /masa osea/],
    ["proteinKg", /masa proteica/],
    ["waterKg", /peso del agua/],
    ["muscleMassKg", /masa muscular(?!\s*\()/],
    ["muscleKg", /musculo esqueletico(?!\s*\()/],
  ];
  for (const [key, re] of rows) {
    const row = tableRow(lines, re);
    if (!row?.value) continue;
    let v = row.value.v;
    // Si el OCR perdió el decimal y el valor queda 10 veces fuera del rango de referencia, se corrige.
    if (row.lo && row.hi && !row.value.inferred && v > row.hi.v * 5) v = v / 10;
    const near = row.lo && row.hi ? v >= row.lo.v * 0.5 && v <= row.hi.v * 2 : true;
    push(key, v, conf(row.value, near));
  }

  // Otros indicadores.
  push("visceral", labeled(lines, /grasa visceral/, 0)?.v, "alta");
  push("bmrKcal", labeled(lines, /tasa metabolica basal|metabolismo basal/, 0)?.v, "alta");
  const ffm = labeled(lines, /libre de grasa/, 1);
  push("ffmKg", ffm?.v, conf(ffm));
  const sub = labeled(lines, /grasa\s*subcutanea/, 1);
  push("subcutaneousPct", sub?.v, conf(sub));
  const age = labeled(lines, /edad corporal/, 0);
  push("bodyAge", age?.v, "media");
  const whr = labeled(lines, /\bwhr\b|cintura.?cadera/, 2);
  push("whr", whr?.v, conf(whr));

  const get = (k: ReportKey) => fields.find((f) => f.key === k);
  const set = (k: ReportKey, value: number, confidence: Confidence) => {
    const i = fields.findIndex((f) => f.key === k);
    const f = { key: k, value: Math.round(value * 10) / 10, confidence };
    if (i >= 0) fields[i] = f;
    else push(k, f.value, confidence);
  };

  // % de grasa: se calcula desde masa grasa y peso (más fiable que leer el porcentaje con OCR).
  const w = get("weightKg");
  const fk = get("fatKg");
  const pctLine = labeled(lines, /tasa de grasa corporal|grasa corporal\s*\(?%|porcentaje de grasa/, 1);
  if (w && fk) {
    const calc = (fk.value / w.value) * 100;
    set("fatPct", calc, pctLine && Math.abs(pctLine.v - calc) <= 0.6 ? "alta" : "media");
  } else if (pctLine) {
    push("fatPct", pctLine.v, conf(pctLine));
  }
  // Masa libre de grasa = peso − masa grasa, si no se pudo leer.
  if (w && fk && !get("ffmKg")) set("ffmKg", w.value - fk.value, "media");
  // % de agua desde kg de agua y peso.
  const wk = get("waterKg");
  if (w && wk) set("waterPct", (wk.value / w.value) * 100, wk.confidence);

  // Coherencias del propio informe.
  const ff = get("ffmKg");
  if (w && fk && ff && Math.abs(w.value - fk.value - ff.value) > 0.6) {
    warnings.push("Peso, masa grasa y masa libre de grasa no cuadran: revisa esos tres valores.");
    for (const k of ["weightKg", "fatKg", "ffmKg"] as const) {
      const f = get(k);
      if (f) f.confidence = "baja";
    }
  }

  // Fecha de la medición (dd/mm/aaaa). No se lee nada más de la cabecera.
  const d = text.match(/(\d{1,2})[/.-](\d{1,2})[/.-](20\d{2})/);
  const date = d ? `${d[3]}-${d[2].padStart(2, "0")}-${d[1].padStart(2, "0")}` : undefined;

  const missing = (["weightKg", "fatPct", "muscleKg", "visceral"] as const).filter((k) => !get(k));
  if (missing.length) warnings.push("Algunos valores no se pudieron leer: escríbelos a mano o sube una foto más nítida.");

  return { device, date, fields, warnings };
}

/** Convierte lo leído en una evaluación (la persona confirma antes de guardar). */
export function toBodyEval(p: ParsedReport, values: Partial<Record<ReportKey, number>>, date: string): BodyEval | null {
  const v = (k: ReportKey) => values[k] ?? p.fields.find((f) => f.key === k)?.value;
  const weightKg = v("weightKg");
  const fatPct = v("fatPct");
  const muscleKg = v("muscleKg");
  const visceral = v("visceral");
  if (!weightKg || !fatPct || !muscleKg || !visceral) return null;
  const waterPct = v("waterPct") ?? (v("waterKg") ? (v("waterKg")! / weightKg) * 100 : undefined);
  return {
    date,
    weightKg,
    fatPct: Math.round(fatPct * 10) / 10,
    muscleKg,
    visceral: Math.round(visceral),
    waterPct: waterPct ? Math.round(waterPct * 10) / 10 : 0,
    bmrKcal: v("bmrKcal") ? Math.round(v("bmrKcal")!) : undefined,
    fatKg: v("fatKg"),
    ffmKg: v("ffmKg"),
    boneKg: v("boneKg"),
    proteinKg: v("proteinKg"),
    muscleMassKg: v("muscleMassKg"),
    subcutaneousPct: v("subcutaneousPct"),
    bodyAge: v("bodyAge"),
    whr: v("whr"),
    device: p.device,
    source: "informe",
  };
}
