"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, Info, Lock } from "lucide-react";
import { Button, Card, Chip, Toggle, cx } from "@/components/ui";
import { TODAY } from "@/mocks/plan";
import { formatNumber } from "@/core/nutrition";
import { computeTargets, profileProblem, type BodyProfile, type Goal, type Sex } from "@/core/targets";
import { usePrototype } from "@/components/prototype-provider";

// Pantalla 2 — Anamnesis progresiva: lo mínimo para partir hoy; lo clínico se puede completar después.

const GOALS = ["Bajar grasa", "Ganar músculo", "Rendir en mi deporte", "Comer mejor"];
const SPORTS = [
  "Pesas",
  "Funcional",
  "Calistenia",
  "Running",
  "Trail",
  "Ciclismo ruta",
  "MTB",
  "Rodillo",
  "Natación",
  "Aguas abiertas",
  "Remo",
  "Fútbol",
  "Tenis / pádel",
  "Artes marciales",
  "Yoga / movilidad",
];
const RESTRICTIONS = ["Vegetariano", "Vegano", "Sin lactosa", "Celíaco", "Sin cerdo", "Ninguna"];
const HEALTH = ["Diabetes", "Hipertensión", "Enfermedad renal", "Embarazo o lactancia", "Trastorno alimentario (actual o pasado)", "Ninguna"];

const STEPS = ["Objetivo", "Sobre ti", "Actividad", "Alimentación", "Salud", "Tu plan"];

export default function Anamnesis() {
  const router = useRouter();
  const { body, setBody, ready } = usePrototype();
  const [step, setStep] = useState(0);
  const [goal, setGoal] = useState<Goal>("Bajar grasa");
  const [sports, setSports] = useState<string[]>([]);
  const [restr, setRestr] = useState<string[]>(["Ninguna"]);
  const [health, setHealth] = useState<string[]>([]);
  const [competition, setCompetition] = useState(false);
  const [name, setName] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [height, setHeight] = useState("");
  const [weight, setWeight] = useState("");
  const [sex, setSex] = useState<Sex | "">("");
  const [allergies, setAllergies] = useState("");
  const [dislikes, setDislikes] = useState("");
  const [mealsPerDay, setMealsPerDay] = useState("4");
  const [raceName, setRaceName] = useState("");
  const [raceDate, setRaceDate] = useState("");
  const [raceMin, setRaceMin] = useState("");
  const [loaded, setLoaded] = useState(false);

  // Si ya tiene perfil, se edita lo guardado.
  useEffect(() => {
    if (!ready || loaded) return;
    setLoaded(true);
    if (!body) return;
    setGoal(body.goal);
    setSports(body.sports);
    setRestr(body.restrictions.length ? body.restrictions : ["Ninguna"]);
    setHealth(body.health);
    setName(body.name);
    setBirthDate(body.birthDate);
    setHeight(String(body.heightCm));
    setWeight(String(body.weightKg).replace(".", ","));
    setSex(body.sex);
    setAllergies(body.allergies);
    setDislikes(body.dislikes);
    setMealsPerDay(body.mealsPerDay);
    if (body.competition) {
      setCompetition(true);
      setRaceName(body.competition.name);
      setRaceDate(body.competition.date);
      setRaceMin(String(body.competition.expectedMin));
    }
  }, [ready, loaded, body]);

  const num = (v: string) => Number(v.replace(",", ".").replace(/[^\d.]/g, ""));
  const draft: BodyProfile = {
    name: name.trim(),
    birthDate,
    sex: (sex || "masculino") as Sex,
    heightCm: Math.round(num(height)),
    weightKg: Math.round(num(weight) * 10) / 10,
    goal,
    sports,
    restrictions: restr.filter((r) => r !== "Ninguna"),
    allergies: allergies.trim(),
    dislikes: dislikes.trim(),
    mealsPerDay,
    health: health.filter((h) => h !== "Ninguna"),
    competition:
      competition && raceDate && num(raceMin) > 0
        ? { name: raceName.trim() || "Competencia", date: raceDate, expectedMin: Math.round(num(raceMin)) }
        : null,
    updatedAt: new Date().toISOString(),
  };
  const problem = sex ? profileProblem(draft, TODAY) : "Elige el sexo para los cálculos.";
  const plan = problem ? null : computeTargets(draft, TODAY);

  const toggle = (list: string[], set: (v: string[]) => void, v: string) =>
    set(list.includes(v) ? list.filter((x) => x !== v) : [...list.filter((x) => x !== "Ninguna"), v]);

  const needsReview = health.some((h) => h !== "Ninguna");
  const next = () => {
    if (step === 1 && problem) return;
    if (step < STEPS.length - 1) return setStep(step + 1);
    setBody(draft);
    router.push(body ? "/hoy" : "/personalidad");
  };

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col px-5 pb-[calc(env(safe-area-inset-bottom)+20px)] pt-[max(env(safe-area-inset-top),14px)]">
      <div className="flex items-center gap-3">
        {step === 0 ? (
          <Link href="/" aria-label="Volver" className="-ml-2 grid size-9 place-items-center rounded-full text-ink-2">
            <ChevronLeft className="size-6" />
          </Link>
        ) : (
          <button onClick={() => setStep(step - 1)} aria-label="Paso anterior" className="-ml-2 grid size-9 place-items-center rounded-full text-ink-2">
            <ChevronLeft className="size-6" />
          </button>
        )}
        <div className="flex flex-1 gap-1.5">
          {STEPS.map((s, i) => (
            <div key={s} className={cx("h-1.5 flex-1 rounded-full", i <= step ? "bg-accent" : "bg-surface-2")} />
          ))}
        </div>
        <span className="tabular text-[13px] text-ink-3">
          {step + 1}/{STEPS.length}
        </span>
      </div>

      <section key={step} className="rise mt-8 flex-1">
        <p className="text-[13px] font-semibold uppercase tracking-[0.1em] text-ink-3">{STEPS[step]}</p>

        {step === 0 && (
          <>
            <h1 className="mt-2 text-[28px] font-semibold leading-tight tracking-tight">¿Qué quieres lograr?</h1>
            <div className="mt-6 grid gap-3">
              {GOALS.map((g) => (
                <button
                  key={g}
                  onClick={() => setGoal(g as Goal)}
                  className={cx(
                    "rounded-2xl border px-4 py-4 text-left text-[16px] font-medium transition",
                    goal === g ? "border-transparent bg-accent text-accent-ink" : "border-line bg-surface",
                  )}
                >
                  {g}
                </button>
              ))}
            </div>
          </>
        )}

        {step === 1 && (
          <>
            <h1 className="mt-2 text-[28px] font-semibold leading-tight tracking-tight">Cuéntanos de ti</h1>
            <div className="mt-6 grid gap-3">
              <Field label="Nombre" value={name} onChange={setName} placeholder="Cómo te llamas" />
              <div className="grid grid-cols-2 gap-3">
                <Field label="Fecha de nacimiento" type="date" value={birthDate} onChange={setBirthDate} />
                <Field label="Estatura (cm)" inputMode="numeric" value={height} onChange={setHeight} placeholder="170" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Peso actual (kg)" inputMode="decimal" value={weight} onChange={setWeight} placeholder="70,5" />
                <label className="block rounded-2xl border border-line bg-surface px-4 py-2.5">
                  <span className="block text-[12px] text-ink-3">Sexo para los cálculos</span>
                  <select value={sex} onChange={(e) => setSex(e.target.value as Sex)} className="w-full bg-transparent text-[16px] font-medium outline-none">
                    <option value="">Elegir</option>
                    <option value="masculino">Masculino</option>
                    <option value="femenino">Femenino</option>
                  </select>
                </label>
              </div>
              {problem && (birthDate || height || weight) && <p className="text-[13px] text-danger">{problem}</p>}
              <p className="flex gap-2 rounded-2xl bg-surface-2 p-3 text-[13px] leading-snug text-ink-2">
                <Info className="mt-0.5 size-4 shrink-0" />
                El sexo solo se usa en las fórmulas de energía. Cómo quieres que te hablemos lo eliges después, por separado.
              </p>
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <h1 className="mt-2 text-[28px] font-semibold leading-tight tracking-tight">¿Qué entrenas?</h1>
            <p className="mt-2 text-[15px] text-ink-2">Marca lo que practicas. Lo usamos para sugerirte entrenamientos al agregarlos.</p>
            <div className="mt-5 flex flex-wrap gap-2">
              {SPORTS.map((s) => (
                <button key={s} onClick={() => toggle(sports, setSports, s)}>
                  <Chip active={sports.includes(s)} className="px-3.5 py-2 text-[14px]">
                    {s}
                  </Chip>
                </button>
              ))}
            </div>
            <Card className="mt-5 text-[14px] leading-snug text-ink-2">
              <p className="font-semibold text-ink">Tú decides tus días de entrenamiento</p>
              <p className="mt-1">
                Todos los días parten como descanso. Cuando agregas un entrenamiento en Hoy o en el calendario, ese día cambia y tu alimentación se
                ajusta sola.
              </p>
            </Card>
            <button
              onClick={() => setCompetition(!competition)}
              className="mt-3 flex w-full items-center justify-between rounded-3xl border border-line bg-surface p-4 text-left"
            >
              <span>
                <span className="block text-[15px]">Tengo una competencia próxima</span>
                <span className="text-[13px] text-ink-3">Ajusta tu alimentación los días previos</span>
              </span>
              <Toggle on={competition} />
            </button>
            {competition && (
              <div className="mt-3 grid gap-3">
                <Field label="Nombre de la competencia" value={raceName} onChange={setRaceName} placeholder="Ej. Triatlón sprint" />
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Fecha" type="date" value={raceDate} onChange={setRaceDate} />
                  <Field label="Duración esperada (min)" inputMode="numeric" value={raceMin} onChange={setRaceMin} placeholder="80" />
                </div>
              </div>
            )}
          </>
        )}

        {step === 3 && (
          <>
            <h1 className="mt-2 text-[28px] font-semibold leading-tight tracking-tight">¿Cómo comes?</h1>
            <p className="mt-5 text-[14px] font-medium text-ink-2">Restricciones</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {RESTRICTIONS.map((s) => (
                <button key={s} onClick={() => (s === "Ninguna" ? setRestr(["Ninguna"]) : toggle(restr, setRestr, s))}>
                  <Chip active={restr.includes(s)} className="px-3.5 py-2 text-[14px]">
                    {s}
                  </Chip>
                </button>
              ))}
            </div>
            <div className="mt-5 grid gap-3">
              <Field label="Alergias" value={allergies} onChange={setAllergies} placeholder="Ninguna" />
              <Field label="No me gusta" value={dislikes} onChange={setDislikes} placeholder="Ej. betarraga, hígado" />
              <Field label="Comidas al día" inputMode="numeric" value={mealsPerDay} onChange={setMealsPerDay} placeholder="4" />
            </div>
          </>
        )}

        {step === 4 && (
          <>
            <h1 className="mt-2 text-[28px] font-semibold leading-tight tracking-tight">Tu salud</h1>
            <p className="mt-2 text-[15px] text-ink-2">Puedes completarlo ahora o más tarde. Si marcas algo, tu plan queda en revisión profesional antes de activarse.</p>
            <div className="mt-5 grid gap-2">
              {HEALTH.map((h) => (
                <button
                  key={h}
                  onClick={() => (h === "Ninguna" ? setHealth(["Ninguna"]) : toggle(health, setHealth, h))}
                  className={cx(
                    "flex items-center justify-between rounded-2xl border px-4 py-3.5 text-left text-[15px]",
                    health.includes(h) ? "border-accent-strong bg-surface" : "border-line bg-surface",
                  )}
                >
                  {h}
                  <span className={cx("size-5 rounded-md border-2", health.includes(h) ? "border-accent-strong bg-accent" : "border-line")} />
                </button>
              ))}
            </div>
            <p className="mt-4 flex gap-2 text-[12px] leading-snug text-ink-3">
              <Lock className="mt-0.5 size-3.5 shrink-0" />
              Tu perfil se guarda en tu cuenta, no se envía completo a servicios de IA y el gimnasio no lo ve.
            </p>
          </>
        )}

        {step === 5 && (
          <>
            <h1 className="mt-2 text-[28px] font-semibold leading-tight tracking-tight">Tu plan está listo</h1>
            <p className="mt-2 text-[15px] text-ink-2">
              Objetivo: <b className="text-ink">{goal.toLowerCase()}</b>. Cada día parte como descanso y cambia cuando agregas un entrenamiento:
            </p>
            {needsReview && (
              <p className="mt-4 rounded-2xl bg-amber-500/15 p-3 text-[13px] text-amber-800 dark:text-amber-200">
                Marcaste una condición de salud. Estos números son generales: revísalos con tu médico o nutricionista antes de seguirlos.
              </p>
            )}
            {!plan && <p className="mt-4 text-[14px] text-danger">{problem} Vuelve al paso «Sobre ti».</p>}
            <div className="mt-5 grid gap-2">
              {(plan
                ? ([
                    ["Descanso", plan.descanso],
                    ["Fuerza", plan.fuerza],
                    ["Aeróbico", plan.aerobico],
                    ["Prolongado", plan.prolongado],
                  ] as const)
                : []
              ).map(([label, t]) => (
                <Card key={label} className="flex items-center justify-between py-3.5">
                  <div>
                    <p className="text-[15px] font-semibold">{label}</p>
                    <p className="tabular text-[12px] text-ink-3">
                      P {t.protein} g · C {t.carbs} g · G {t.fat} g
                    </p>
                  </div>
                  <p className="tabular text-[22px] font-semibold">
                    {formatNumber(t.kcal)}
                    <span className="ml-1 text-[13px] font-normal text-ink-3">kcal</span>
                  </p>
                </Card>
              ))}
            </div>
            <p className="mt-4 text-[12px] leading-snug text-ink-3">
              Cálculo general con tus datos (fórmula Mifflin-St Jeor), en revisión profesional. No mostramos fechas de llegada: el progreso se mide con tus evaluaciones.
            </p>
          </>
        )}
      </section>

      <div className="mt-8 grid gap-2">
        <Button onClick={next} disabled={(step === 1 || step === STEPS.length - 1) && !!problem}>
          {step === STEPS.length - 1 ? (body ? "Guardar mi perfil" : "Elegir cómo te hablamos") : "Continuar"}
        </Button>
        {step === 4 && (
          <Button variant="ghost" onClick={next}>
            Completar después
          </Button>
        )}
      </div>
    </main>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  type = "text",
  inputMode,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: string;
  inputMode?: "numeric" | "decimal" | "text";
}) {
  return (
    <label className="block rounded-2xl border border-line bg-surface px-4 py-2.5">
      <span className="block text-[12px] text-ink-3">{label}</span>
      <input
        type={type}
        inputMode={inputMode}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="w-full bg-transparent text-[16px] font-medium outline-none placeholder:text-ink-3"
      />
    </label>
  );
}
