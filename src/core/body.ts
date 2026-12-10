// Composición corporal y medidas antropométricas. Código puro: sin IA, sin red.
// La interpretación es prudente y descriptiva: no diagnostica ni reemplaza a un profesional.

export type BodyEval = {
  date: string;
  weightKg: number;
  fatPct: number;
  muscleKg: number; // masa muscular esquelética
  visceral: number; // nivel de grasa visceral (escala del equipo)
  waterPct: number;
  bmrKcal?: number; // metabolismo basal estimado por el equipo
  source?: "gimnasio" | "informe" | "manual";
  /** Equipo o app que hizo la medición (Fitdays, InBody…). Equipos distintos no se comparan directo. */
  device?: string;
  fatKg?: number;
  ffmKg?: number; // masa libre de grasa
  boneKg?: number;
  proteinKg?: number;
  muscleMassKg?: number; // "masa muscular" total (no es lo mismo que músculo esquelético)
  subcutaneousPct?: number;
  bodyAge?: number;
  whr?: number;
};

export type Measurement = {
  date: string;
  weightKg?: number;
  heightCm?: number;
  waistCm?: number;
  hipCm?: number;
  neckCm?: number;
  armCm?: number; // brazo relajado
  thighCm?: number; // muslo medio
};

/**
 * Cambios menores a estos umbrales se describen como "dentro de la variación del equipo".
 * Son valores prudentes y configurables del prototipo; deben validarse con el nutricionista (D10).
 */
export const NOISE = {
  weightKg: 0.5,
  fatPct: 1.0,
  muscleKg: 0.5,
  visceral: 1,
  waterPct: 1.0,
};

export type Insight = { tone: "bien" | "neutro" | "atencion"; text: string };

export const n1 = (v: number) =>
  v.toLocaleString("es-CL", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });

/** Lee una evaluación frente a la anterior y devuelve frases simples, sin diagnóstico. */
export function interpretEval(curr: BodyEval, prev?: BodyEval): Insight[] {
  const out: Insight[] = [];
  if (!prev) {
    out.push({
      tone: "neutro",
      text: "Es tu primera evaluación: queda como punto de partida para comparar las siguientes.",
    });
    return out;
  }
  if (prev.device && curr.device && prev.device !== curr.device) {
    out.push({
      tone: "atencion",
      text: `Esta evaluación es de ${curr.device} y la anterior de ${prev.device}. Cada equipo mide distinto: tómala como un nuevo punto de partida y compara con la próxima del mismo equipo.`,
    });
    return out;
  }
  if (Math.abs(curr.weightKg - prev.weightKg) / prev.weightKg > 0.1) {
    out.push({
      tone: "atencion",
      text: `El peso cambió más de un 10 % desde la evaluación anterior (${n1(prev.weightKg)} → ${n1(curr.weightKg)} kg). Confirma que el informe sea tuyo y que la fecha esté bien antes de guardar.`,
    });
  }
  const dFat = curr.fatPct - prev.fatPct;
  const dMus = curr.muscleKg - prev.muscleKg;
  const dW = curr.weightKg - prev.weightKg;
  const dVis = curr.visceral - prev.visceral;
  const dWater = curr.waterPct - prev.waterPct;

  if (Math.abs(dFat) < NOISE.fatPct) {
    out.push({
      tone: "neutro",
      text: `Grasa corporal estable (${dFat >= 0 ? "+" : "−"}${n1(Math.abs(dFat))} puntos), dentro de la variación normal del equipo.`,
    });
  } else if (dFat < 0) {
    out.push({
      tone: "bien",
      text: `Bajaste ${n1(-dFat)} puntos de grasa corporal desde la evaluación anterior.`,
    });
  } else {
    out.push({
      tone: "atencion",
      text: `La grasa corporal subió ${n1(dFat)} puntos. Revisemos juntos la adherencia de las últimas semanas.`,
    });
  }

  if (Math.abs(dMus) < NOISE.muscleKg) {
    out.push({
      tone: dFat <= -NOISE.fatPct ? "bien" : "neutro",
      text: "Masa muscular estable: si estás bajando grasa, mantener el músculo es justo lo que buscamos.",
    });
  } else if (dMus > 0) {
    out.push({
      tone: "bien",
      text: `Ganaste ${n1(dMus)} kg de masa muscular.`,
    });
  } else {
    out.push({
      tone: "atencion",
      text: `La masa muscular bajó ${n1(-dMus)} kg. Conviene revisar proteína, descanso y entrenamiento de fuerza.`,
    });
  }

  if (Math.abs(dW) >= NOISE.weightKg) {
    // La masa grasa en kg solo se informa si el % de grasa cambió más que el ruido del equipo; si no, sería
    // contradecir la lectura de "grasa estable".
    const fatKg =
      (curr.weightKg * curr.fatPct - prev.weightKg * prev.fatPct) / 100;
    out.push({
      tone: "neutro",
      text:
        Math.abs(dFat) >= NOISE.fatPct
          ? `Peso ${dW < 0 ? "−" : "+"}${n1(Math.abs(dW))} kg; de eso, la masa grasa estimada cambió ${fatKg < 0 ? "−" : "+"}${n1(Math.abs(fatKg))} kg.`
          : `Peso ${dW < 0 ? "−" : "+"}${n1(Math.abs(dW))} kg; con la grasa estable, no se puede atribuir ese cambio a grasa.`,
    });
  }

  if (dVis <= -NOISE.visceral)
    out.push({
      tone: "bien",
      text: `La grasa visceral bajó de ${prev.visceral} a ${curr.visceral}.`,
    });
  else if (dVis >= NOISE.visceral)
    out.push({
      tone: "atencion",
      text: `La grasa visceral subió de ${prev.visceral} a ${curr.visceral}.`,
    });

  if (Math.abs(dWater) >= NOISE.waterPct * 2) {
    out.push({
      tone: "neutro",
      text: "El agua corporal cambió bastante: la hidratación del día afecta la lectura, compara con cautela.",
    });
  }
  return out;
}

/** Tendencia entre dos evaluaciones, en palabras del motor (la IA la cita, no la interpreta). */
export function bodyTrend(curr: BodyEval, prev?: BodyEval) {
  if (!prev || (prev.device && curr.device && prev.device !== curr.device))
    return null;
  const word = (
    d: number,
    noise: number,
    unit: string,
    up: string,
    down: string,
  ) =>
    Math.abs(d) < noise
      ? `estable (${d >= 0 ? "+" : "−"}${n1(Math.abs(d))} ${unit}, dentro de la variación normal del equipo)`
      : `${d < 0 ? down : up} ${n1(Math.abs(d))} ${unit}`;
  return {
    peso: word(
      curr.weightKg - prev.weightKg,
      NOISE.weightKg,
      "kg",
      "subió",
      "bajó",
    ),
    grasa: word(
      curr.fatPct - prev.fatPct,
      NOISE.fatPct,
      "puntos",
      "subió",
      "bajó",
    ),
    musculo: word(
      curr.muscleKg - prev.muscleKg,
      NOISE.muscleKg,
      "kg",
      "subió",
      "bajó",
    ),
    desde: prev.date,
  };
}

export type Indicator = {
  label: string;
  value: string;
  note: string;
  tone: "bien" | "neutro" | "atencion";
};

/** IMC, índice cintura/talla e índice cintura/cadera con referencias generales, sin diagnóstico. */
export function anthropometricIndicators(m: Measurement): Indicator[] {
  const out: Indicator[] = [];
  if (m.weightKg && m.heightCm) {
    const imc = m.weightKg / (m.heightCm / 100) ** 2;
    const cat =
      imc < 18.5
        ? "bajo 18,5"
        : imc < 25
          ? "entre 18,5 y 24,9"
          : imc < 30
            ? "entre 25 y 29,9"
            : "30 o más";
    out.push({
      label: "IMC",
      value: n1(imc),
      note: `Rango ${cat}. En personas musculosas el IMC sobreestima la grasa: mira también la cintura.`,
      tone: imc >= 18.5 && imc < 25 ? "bien" : "neutro",
    });
  }
  if (m.waistCm && m.heightCm) {
    const ict = m.waistCm / m.heightCm;
    out.push({
      label: "Cintura / talla",
      value: ict.toLocaleString("es-CL", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }),
      note:
        ict < 0.5
          ? "Bajo 0,5, la referencia general más usada."
          : "En 0,5 o más (la referencia general más usada es quedar bajo 0,5). Coméntalo con tu nutricionista.",
      tone: ict < 0.5 ? "bien" : "atencion",
    });
  }
  if (m.waistCm && m.hipCm) {
    const icc = m.waistCm / m.hipCm;
    out.push({
      label: "Cintura / cadera",
      value: icc.toLocaleString("es-CL", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }),
      note: "La referencia cambia según sexo biológico; tu nutricionista la interpreta contigo.",
      tone: "neutro",
    });
  }
  return out;
}

export const MEASURE_FIELDS: {
  key: keyof Omit<Measurement, "date">;
  label: string;
  unit: string;
  min: number;
  max: number;
}[] = [
  { key: "weightKg", label: "Peso", unit: "kg", min: 30, max: 250 },
  { key: "heightCm", label: "Estatura", unit: "cm", min: 120, max: 230 },
  { key: "waistCm", label: "Cintura", unit: "cm", min: 40, max: 200 },
  { key: "hipCm", label: "Cadera", unit: "cm", min: 50, max: 200 },
  { key: "neckCm", label: "Cuello", unit: "cm", min: 20, max: 70 },
  { key: "armCm", label: "Brazo relajado", unit: "cm", min: 15, max: 70 },
  { key: "thighCm", label: "Muslo medio", unit: "cm", min: 30, max: 100 },
];
