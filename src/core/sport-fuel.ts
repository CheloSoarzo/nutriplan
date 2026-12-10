// Estrategia nutricional deportiva según las características reales de cada sesión:
// deporte, duración, intensidad (RPE), hora, si hay otra sesión el mismo día y si es competencia.
// Referencias generales (Burke y cols. 2011; Jeukendrup 2014; posición ACSM/AND/DC 2016).
// BORRADOR hasta validación nutricional (D9): los textos no reemplazan al nutricionista.

import { familyOf, type Training } from "./day-type";

export type FuelStep = { when: "antes" | "durante" | "después" | "día previo"; title: string; detail: string };
export type FuelPlan = { training: Training; steps: FuelStep[]; fluidsMl: number };

const r5 = (n: number) => Math.round(n / 5) * 5;
const hhmm = (min: number) => `${String(Math.floor((((min % 1440) + 1440) % 1440) / 60)).padStart(2, "0")}:${String((((min % 1440) + 1440) % 1440) % 60).padStart(2, "0")}`;
const toMin = (t: string) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

/** Carbohidratos por hora durante la sesión según duración (y familia). */
export function carbsPerHour(t: Training): number {
  const fam = familyOf(t.sport);
  if (fam === "fuerza" || fam === "bajo impacto") return 0;
  if (t.durationMin < 60) return 0;
  if (t.durationMin < 120) return 30;
  if (t.durationMin < 150) return 60;
  return 75; // >2,5 h: 60–90 g/h con mezcla glucosa + fructosa, solo si el intestino está entrenado
}

export function fuelPlan(t: Training, sameDay: Training[], weightKg: number): FuelPlan {
  const fam = familyOf(t.sport);
  const start = toMin(t.time);
  const hours = t.durationMin / 60;
  const hard = (t.rpe ?? 6) >= 8;
  const steps: FuelStep[] = [];

  // Antes
  if (fam === "bajo impacto") {
    steps.push({ when: "antes", title: "Sin preparación especial", detail: "Come según tu minuta; lleva agua." });
  } else if (start !== null && start < 9 * 60 && t.durationMin <= 75 && !t.competition) {
    steps.push({ when: "antes", title: `${hhmm(start - 45)} · algo liviano`, detail: "Si entrenas temprano: un plátano o una tostada con miel 30–60 min antes. El desayuno completo, después." });
  } else {
    const gPerKg = t.competition || t.durationMin >= 90 ? 2 : 1;
    steps.push({
      when: "antes",
      title: `${start !== null ? `${hhmm(start - 150)}–${hhmm(start - 90)} · ` : ""}comida previa`,
      detail: `Unos ${r5(gPerKg * weightKg)} g de carbohidratos, poca grasa y fibra${t.competition ? "; nada nuevo el día de la competencia" : ""}.`,
    });
  }

  // Durante
  const cph = carbsPerHour(t);
  const fluidsMl = fam === "bajo impacto" ? 0 : Math.round((hard || hours >= 1.5 ? 600 : 450) * hours / 50) * 50;
  if (cph > 0) {
    const total = r5(cph * hours);
    steps.push({
      when: "durante",
      title: `${cph} g de carbohidratos por hora`,
      detail: `≈ ${total} g en total (por ejemplo ${Math.max(1, Math.round(total / 25))} geles de 25 g o bebida isotónica), desde los 20–30 min.${hours >= 2 ? " Agrega sodio si sudas mucho." : ""}${cph > 60 ? " Sube a 90 g/h solo si ya lo probaste entrenando." : ""}`,
    });
  } else if (fam !== "bajo impacto") {
    steps.push({ when: "durante", title: "Solo agua", detail: t.durationMin >= 45 && hard ? "Sesión corta e intensa: agua; enjuagarte con bebida isotónica es opcional." : "Agua a sorbos según sed." });
  }

  // Después
  if (fam !== "bajo impacto") {
    const next = sameDay.filter((o) => o.id !== t.id && start !== null && (toMin(o.time) ?? 0) > start).sort((a, b) => a.time.localeCompare(b.time))[0];
    const gapH = next && start !== null ? ((toMin(next.time) ?? 0) - (start + t.durationMin)) / 60 : null;
    const protein = r5(0.3 * weightKg);
    if (gapH !== null && gapH < 8) {
      steps.push({
        when: "después",
        title: `Recarga rápida antes de ${next!.sport}`,
        detail: `Tienes ${Math.max(0, Math.round(gapH))} h: ${r5(1 * weightKg)} g de carbohidratos por hora en las primeras horas y ${protein} g de proteína.`,
      });
    } else {
      steps.push({
        when: "después",
        title: `${start !== null ? `Hasta ${hhmm(start + t.durationMin + 120)} · ` : ""}recuperación`,
        detail: `${protein} g de proteína${fam === "fuerza" ? " y tu comida normal" : hard || hours >= 1.5 ? " con carbohidratos en la comida siguiente" : " en la comida siguiente"}.`,
      });
    }
  }

  return { training: t, steps, fluidsMl };
}

/** Preparación para una competencia según su duración esperada. */
export function competitionPrep(expectedMin: number, weightKg: number): FuelStep[] {
  if (expectedMin >= 90) {
    return [
      { when: "día previo", title: "Carga de carbohidratos 36–48 h antes", detail: `${r5(10 * weightKg)}–${r5(12 * weightKg)} g de carbohidratos al día (10–12 g/kg), con poca fibra.` },
      { when: "antes", title: "Comida previa 2–4 h antes", detail: `${r5(1 * weightKg)}–${r5(4 * weightKg)} g de carbohidratos, conocidos y fáciles de digerir.` },
    ];
  }
  return [
    { when: "día previo", title: "Día previo alto en carbohidratos", detail: `Para una prueba de menos de 90 min no hace falta carga: ${r5(7 * weightKg)}–${r5(10 * weightKg)} g de carbohidratos en las 24 h previas.` },
    { when: "antes", title: "Comida previa 2–3 h antes", detail: `${r5(1 * weightKg)}–${r5(2 * weightKg)} g de carbohidratos, poca grasa y fibra.` },
  ];
}
