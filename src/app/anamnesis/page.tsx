"use client";

import { useToday } from "@/components/use-today";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, Info, Lock } from "lucide-react";
import { Button, Card, Chip, Toggle, cx } from "@/components/ui";

import { formatNumber } from "@/core/nutrition";
import { PLAN_BLOCKED_TEXT, profileProblem, safetyFor, targetsFor, type BodyProfile, type Goal, type Sex } from "@/core/targets";
import { rulesFor, type FoodPreference } from "@/core/restrictions";
import { FoodPreferencesEditor } from "@/components/food-preferences";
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

/**
 * Fase D: onboarding reanudable. Si se interrumpe (recarga, la app pasa a segundo plano), una cuenta NUEVA retoma
 * en el mismo paso con lo ya elegido. El borrador vive solo en sessionStorage (se borra al cerrar la pestaña y al
 * cerrar sesión) y NO incluye datos de salud ni medidas corporales (peso, estatura, condiciones, alergias): esos no
 * se guardan en el dispositivo ni en el servidor antes del consentimiento; se vuelven a escribir si hace falta.
 * Lo que ya se guardó en la cuenta (consentimientos, perfil) lo retoma el servidor (src/server/onboarding.ts).
 */
const DRAFT_KEY = "e4f-onboarding-borrador";
type OnboardingDraft = { v: 1; step: number; goal: Goal; sports: string[]; restr: string[]; mealsPerDay: string; name: string; birthDate: string; sex: Sex | ""; dislikes: string };

const STEPS = ["Objetivo", "Sobre ti", "Actividad", "Alimentación", "Salud", "Privacidad", "Tu plan"];
const PRIVACY_STEP = 5;

export default function Anamnesis() {
  const TODAY = useToday();
  const router = useRouter();
  const params = useSearchParams();
  const { body, setBody, ready, foodPrefs, prefsReady, saveFoodPrefs } = usePrototype();
  const [prefs, setPrefs] = useState<FoodPreference[] | null>(null);
  const [showText, setShowText] = useState(false);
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
  const [resumed, setResumed] = useState(false);
  const [healthConsent, setHealthConsent] = useState(false);
  const [aiConsent, setAiConsent] = useState(false);
  const [aiAvailable, setAiAvailable] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Consentimientos guardados en la cuenta (no en el teléfono).
  useEffect(() => {
    fetch("/api/consent", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!j?.consents) return;
        setHealthConsent(!!j.consents.datos_salud?.current);
        setAiConsent(!!j.consents.ia_nube?.granted);
        if (j.ia_disponible === false) setAiAvailable(false);
      })
      .catch(() => {});
  }, []);

  // Preferencias del selector: se parte de lo guardado (una cuenta existente no repite nada).
  useEffect(() => {
    if (prefsReady && prefs === null) setPrefs(foodPrefs);
  }, [prefsReady, foodPrefs, prefs]);

  // Si ya tiene perfil, se edita lo guardado.
  useEffect(() => {
    if (!ready || loaded) return;
    setLoaded(true);
    if (!body) {
      try {
        const d = JSON.parse(sessionStorage.getItem(DRAFT_KEY) ?? "null") as OnboardingDraft | null;
        if (d?.v === 1) {
          setGoal(d.goal);
          setSports(d.sports);
          setRestr(d.restr);
          setMealsPerDay(d.mealsPerDay);
          setName(d.name);
          setBirthDate(d.birthDate);
          setSex(d.sex);
          setDislikes(d.dislikes);
          // Los pasos con datos de salud se retoman desde «Sobre ti» si faltan medidas (no se guardaron).
          setStep(Math.min(d.step, 1));
          if (d.step > 1) setResumed(true);
        }
      } catch {}
      return;
    }
    // Cuenta existente a la que solo le faltan los consentimientos: se va directo a ese paso.
    if (params.get("paso") === "privacidad") setStep(PRIVACY_STEP);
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
    if (body.allergies || body.dislikes) setShowText(true);
    setMealsPerDay(body.mealsPerDay);
    if (body.competition) {
      setCompetition(true);
      setRaceName(body.competition.name);
      setRaceDate(body.competition.date);
      setRaceMin(String(body.competition.expectedMin));
    }
  }, [ready, loaded, body]);

  // Borrador sin datos de salud mientras la cuenta es nueva (ver DRAFT_KEY).
  useEffect(() => {
    if (!loaded || body) return;
    const d: OnboardingDraft = { v: 1, step, goal, sports, restr, mealsPerDay, name, birthDate, sex, dislikes };
    try {
      sessionStorage.setItem(DRAFT_KEY, JSON.stringify(d));
    } catch {}
  }, [loaded, body, step, goal, sports, restr, mealsPerDay, name, birthDate, sex, dislikes]);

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
  const plan = problem ? null : targetsFor(draft, TODAY);

  const toggle = (list: string[], set: (v: string[]) => void, v: string) =>
    set(list.includes(v) ? list.filter((x) => x !== v) : [...list.filter((x) => x !== "Ninguna"), v]);

  const safety = problem ? null : safetyFor(draft);
  const foodRules = rulesFor(draft, prefs ?? []);

  /** Registra un consentimiento en la cuenta y espera la confirmación. */
  const postConsent = async (kind: "datos_salud" | "ia_nube", granted: boolean) => {
    const r = await fetch("/api/consent", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind, granted }),
    }).catch(() => null);
    return !!r?.ok;
  };

  const next = async () => {
    setError(null);
    if (step === 1 && problem) return;
    if (step === PRIVACY_STEP) {
      if (!healthConsent) return setError("Para calcular tu plan necesitamos tu autorización para tratar estos datos.");
      setSaving(true);
      const ok = (await postConsent("datos_salud", true)) && (await postConsent("ia_nube", aiAvailable && aiConsent));
      setSaving(false);
      if (!ok) return setError("No pudimos guardar tus autorizaciones. Revisa tu conexión e inténtalo de nuevo.");
      return setStep(step + 1);
    }
    if (step < STEPS.length - 1) return setStep(step + 1);
    setSaving(true);
    const failed = await setBody(draft);
    if (failed) {
      setSaving(false);
      return setError(failed);
    }
    // Las preferencias se guardan después del consentimiento (son datos de salud) y solo si cambiaron.
    if (prefs && JSON.stringify(prefs) !== JSON.stringify(foodPrefs)) {
      const p = await saveFoodPrefs(prefs);
      if (p) {
        setSaving(false);
        return setError(`Tu perfil quedó guardado, pero no tus preferencias alimentarias: ${p} Puedes revisarlas en Perfil.`);
      }
    }
    setSaving(false);
    try {
      sessionStorage.removeItem(DRAFT_KEY);
    } catch {}
    // Solo después de que el servidor confirmó: la siguiente pantalla la decide el servidor según lo que falte.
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
            {!body && (
              <div className="mt-3 rounded-3xl bg-ink p-5 text-bg" data-testid="bienvenida">
                <p className="text-[18px] font-semibold">Bienvenido a eat4fun</p>
                <p className="mt-1 text-[14px] opacity-80">
                  En unos 2 minutos armamos tu plan. Luego tienes tu minuta con recetas chilenas, el registro de lo que comes, la lista de
                  compras y un asistente que te ayuda en el día a día.
                </p>
                <ul className="mt-3 grid grid-cols-2 gap-2 text-[13px] font-semibold">
                  <li className="rounded-2xl bg-accent px-3 py-2 text-accent-ink">Minutas y recetas</li>
                  <li className="rounded-2xl bg-accent px-3 py-2 text-accent-ink">Diario de comidas</li>
                  <li className="rounded-2xl bg-accent px-3 py-2 text-accent-ink">Compras y despensa</li>
                  <li className="rounded-2xl bg-accent px-3 py-2 text-accent-ink">Asistente</li>
                </ul>
              </div>
            )}
            <h1 className="mt-6 text-[28px] font-semibold leading-tight tracking-tight">¿Qué quieres lograr?</h1>
            <div className="mt-6 grid gap-3">
              {GOALS.map((g) => (
                <button
                  key={g}
                  onClick={() => setGoal(g as Goal)}
                  aria-pressed={goal === g}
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
            {resumed && (
              <p role="status" className="mt-3 rounded-control bg-surface-2 px-3 py-2 text-[14px] text-ink-2" data-testid="onboarding-retomado">
                Retomamos donde quedaste. Por privacidad, tu estatura, peso y datos de salud no se guardan hasta que autorices su uso: vuelve a escribirlos.
              </p>
            )}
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
                <button key={s} type="button" aria-pressed={sports.includes(s)} onClick={() => toggle(sports, setSports, s)}>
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
              type="button"
              role="switch"
              aria-checked={competition}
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
                <button key={s} type="button" aria-pressed={restr.includes(s)} onClick={() => (s === "Ninguna" ? setRestr(["Ninguna"]) : toggle(restr, setRestr, s))}>
                  <Chip active={restr.includes(s)} className="px-3.5 py-2 text-[14px]">
                    {s}
                  </Chip>
                </button>
              ))}
            </div>
            <p className="mt-6 text-[14px] font-medium text-ink-2">Tus alimentos</p>
            <p className="mt-1 text-[12px] leading-snug text-ink-3">Marca lo que aplique. Puedes cambiarlo después en Perfil.</p>
            <div className="mt-3">
              {prefs ? <FoodPreferencesEditor value={prefs} onChange={setPrefs} /> : <p className="text-[13px] text-ink-3">Cargando…</p>}
            </div>
            <div className="mt-5 grid gap-3">
              {foodRules.unrecognized.length > 0 && (
                <p className="rounded-2xl bg-amber-500/15 p-3 text-[13px] leading-snug text-amber-800 dark:text-amber-200">
                  No reconocemos «{foodRules.unrecognized.join("», «")}» en nuestro catálogo, así que no podemos asegurar que el plan lo
                  excluya. Revisa los ingredientes de cada comida.
                </p>
              )}
              <p className="text-[12px] leading-snug text-ink-3">
                Las alergias y restricciones se aplican al plan, a las alternativas y a la lista de compras. No garantizamos la ausencia de
                trazas ni de contaminación cruzada.
              </p>
              {showText ? (
                <>
                  <Field label="Alergias e intolerancias" value={allergies} onChange={setAllergies} placeholder="Ej. maní, mariscos (o deja vacío)" />
                  <Field label="No me gusta" value={dislikes} onChange={setDislikes} placeholder="Ej. betarraga, hígado" />
                </>
              ) : (
                <button onClick={() => setShowText(true)} className="h-11 text-left text-[13px] font-semibold text-accent-strong">
                  Prefiero escribirlo en texto libre
                </button>
              )}
              <Field label="Comidas al día" inputMode="numeric" value={mealsPerDay} onChange={setMealsPerDay} placeholder="4" />
            </div>
          </>
        )}

        {step === 4 && (
          <>
            <h1 className="mt-2 text-[28px] font-semibold leading-tight tracking-tight">Tu salud</h1>
            <p className="mt-2 text-[15px] text-ink-2">
              Es voluntario. Lo usamos solo para no darte objetivos que no te convienen: por ejemplo, con embarazo, lactancia o un trastorno
              alimentario no calculamos déficit de energía. No reemplaza a tu equipo de salud.
            </p>
            <div className="mt-5 grid gap-2">
              {HEALTH.map((h) => (
                <button
                  key={h}
                  onClick={() => (h === "Ninguna" ? setHealth(["Ninguna"]) : toggle(health, setHealth, h))}
                  aria-pressed={health.includes(h)}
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
              Tu perfil se guarda en tu cuenta. Las condiciones de salud no se envían al asistente de IA.
            </p>
          </>
        )}

        {step === PRIVACY_STEP && (
          <>
            <h1 className="mt-2 text-[28px] font-semibold leading-tight tracking-tight">Tus datos, tus permisos</h1>
            <button
              onClick={() => setHealthConsent(!healthConsent)}
              role="checkbox"
              aria-checked={healthConsent}
              className="mt-6 flex w-full items-start gap-3 rounded-3xl border border-line bg-surface p-4 text-left"
            >
              <span className={cx("mt-0.5 size-5 shrink-0 rounded-md border-2", healthConsent ? "border-accent-strong bg-accent" : "border-line")} />
              <span>
                <span className="block text-[15px] font-semibold">Autorizo el tratamiento de mis datos de salud y cuerpo (obligatorio)</span>
                <span className="mt-1 block text-[13px] leading-snug text-ink-2">
                  Peso, estatura, edad, condiciones de salud, alergias, medidas y evaluaciones. Se usan solo para calcular y adaptar tu plan, se
                  guardan en tu cuenta y puedes pedir que se borren. Detalle en la <Link href="/privacidad" className="underline">política de privacidad</Link>.
                </span>
              </span>
            </button>
            {aiAvailable && <button
              onClick={() => setAiConsent(!aiConsent)}
              role="switch"
              aria-checked={aiConsent}
              aria-label="Permitir IA en la nube"
              className="mt-3 flex w-full items-start justify-between gap-3 rounded-3xl border border-line bg-surface p-4 text-left"
            >
              <span>
                <span className="block text-[15px] font-semibold">Asistente con IA en la nube (recomendado)</span>
                <span className="mt-1 block text-[13px] leading-snug text-ink-2">
                  Para conversar, el asistente envía a Google Gemini tu mensaje (o la foto), la conversación reciente, el resumen del día (objetivo,
                  entrenamientos, comidas), lo que le pediste recordar, tu primer nombre y, si preguntas por tu progreso, tus mediciones. No envía tu
                  correo ni tus condiciones de salud. Sin este permiso, el asistente responde con el motor de eat4fun, sin IA. Lo puedes cambiar en
                  Perfil cuando quieras.
                </span>
              </span>
              <Toggle on={aiConsent} />
            </button>}
          </>
        )}

        {step === PRIVACY_STEP + 1 && (
          <>
            <h1 className="mt-2 text-[28px] font-semibold leading-tight tracking-tight">
              {safety?.planBlocked ? "Tu perfil está listo" : "Tu plan está listo"}
            </h1>
            {safety?.planBlocked ? (
              <p className="mt-2 text-[15px] text-ink-2" data-testid="plan-bloqueado">{PLAN_BLOCKED_TEXT}</p>
            ) : (
              <p className="mt-2 text-[15px] text-ink-2">
                Objetivo: <b className="text-ink">{goal.toLowerCase()}</b>. Cada día parte como descanso y cambia cuando agregas un entrenamiento:
              </p>
            )}
            {safety?.notices.map((n) => (
              <p key={n} className="mt-4 rounded-2xl bg-amber-500/15 p-3 text-[13px] text-amber-800 dark:text-amber-200">
                {n}
              </p>
            ))}
            {problem && <p className="mt-4 text-[14px] text-danger">{problem} Vuelve al paso «Sobre ti».</p>}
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
              Cálculo general con tus datos (fórmula Mifflin-St Jeor). Las reglas todavía no tienen revisión de un nutricionista: úsalas como
              referencia, no como indicación clínica. No mostramos fechas de llegada: el progreso se mide con tus evaluaciones.
            </p>
          </>
        )}
      </section>

      <div className="mt-8 grid gap-2">
        {error && (
          <p role="alert" className="text-[14px] text-danger">
            {error}
          </p>
        )}
        <Button onClick={next} disabled={saving || ((step === 1 || step === STEPS.length - 1) && !!problem) || (step === PRIVACY_STEP && !healthConsent)}>
          {saving ? "Guardando…" : step === STEPS.length - 1 ? (body ? "Guardar mi perfil" : "Elegir cómo te hablamos") : "Continuar"}
        </Button>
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
