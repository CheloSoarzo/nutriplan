"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { DEFAULT_PROFILE, type CommunicationProfile } from "@/core/personality";

/** Estilo por defecto sin nombre de ejemplo: el nombre sale del perfil de la persona. */
const NEW_PROFILE: CommunicationProfile = { ...DEFAULT_PROFILE, name: "", nickname: "" };
import type { Training } from "@/core/day-type";
import type { DayType, Macros } from "@/core/nutrition";
import { safetyFor, targetsFor, type BodyProfile, type Safety } from "@/core/targets";
import { rulesFor, type FoodPreference, type FoodRules } from "@/core/restrictions";
import type { Lifestyle } from "@/core/lifestyle";
import { TARGETS, buildDay, type PlanDay, type PlannedMeal } from "@/mocks/plan";
import { useToday } from "./use-today";
import { diaryChanged } from "./diary-client";
import { fetchPlanDays, PLANS_CHANGED, registerDays, toPlanDay, type PersistedDay } from "./plan-client";
import { addDays } from "@/core/dates";
import type { BodyEval, Measurement } from "@/core/body";

export type ThemePref = "system" | "light" | "dark";

type Ctx = {
  /** true cuando ya se cargaron los datos de la cuenta desde el servidor. */
  ready: boolean;
  /** Hay sesión y los datos se guardan en la cuenta. */
  signedIn: boolean;
  body: BodyProfile | null;
  /** Guarda el perfil y espera la confirmación del servidor: null si quedó guardado, o el problema en palabras. */
  setBody: (b: BodyProfile) => Promise<string | null>;
  /** Reglas de alimentos (alergias, restricciones, gustos) calculadas con el perfil. */
  rules: FoodRules;
  /** Límites de seguridad nutricional del perfil (sin déficit, derivación) y sus avisos. */
  safety: Safety | null;
  /** Estado del guardado en la cuenta: lo que la persona cambió llegó (o no) al servidor. */
  saveState: "idle" | "saving" | "saved" | "error";
  /** Envía ya lo pendiente y espera la confirmación. */
  flush: () => Promise<boolean>;
  /** Objetivos calculados con el perfil; null si el perfil está incompleto. */
  targets: Record<DayType, Macros> | null;
  profile: CommunicationProfile;
  setProfile: (p: CommunicationProfile) => void;
  /** Guarda el trato ahora (fin de la personalidad en el onboarding) y espera la confirmación. */
  saveProfileNow: () => Promise<boolean>;
  updateProfile: (p: Partial<CommunicationProfile>) => void;
  theme: ThemePref;
  setTheme: (t: ThemePref) => void;
  trainings: Training[];
  addTraining: (t: Omit<Training, "id">) => string;
  removeTraining: (id: string) => void;
  resetTrainings: () => void;
  bodyEvals: BodyEval[];
  addBodyEval: (e: BodyEval) => void;
  measurements: Measurement[];
  addMeasurement: (m: Measurement) => void;
  resetBody: () => void;
  /** Comidas cambiadas con el asistente, por id de comida (fecha-tipo-índice). */
  mealOverrides: Record<string, PlannedMeal>;
  setMealOverride: (id: string, meal: PlannedMeal | null) => void;
  /** Permiso explícito para usar un proveedor de IA en la nube, guardado en la cuenta (PostgreSQL). Por defecto, no. */
  aiCloudConsent: boolean;
  /** Cambia el permiso en el servidor; true si quedó registrado. */
  setAiCloudConsent: (v: boolean) => Promise<boolean>;
  /** Consentimiento vigente para tratar datos de salud (sin él no se procesa nada nuevo). */
  healthConsent: boolean;
  /** Revoca u otorga el consentimiento de datos de salud en el servidor; true si quedó registrado. */
  setHealthConsent: (v: boolean) => Promise<boolean>;
  /** Sin plan calórico automático por una situación de salud (se deriva a un profesional). */
  planBlocked: boolean;
  /** Medidas habituales de agua de la persona (vaso, botella…). */
  hydrationUnits: { name: string; ml: number }[];
  setHydrationUnits: (u: { name: string; ml: number }[]) => void;
  /** Otro dispositivo guardó antes: claves en conflicto, lo guardado y lo que esta pantalla intentó guardar. */
  conflict: { keys: string[]; mine: Record<string, unknown> } | null;
  /** Preferencias del selector (alergias, intolerancias, gustos, patrones) guardadas en la cuenta. */
  foodPrefs: FoodPreference[];
  /** Versión de las preferencias según el servidor (0 = nunca guardadas). */
  prefsVersion: number;
  /** true cuando ya se leyeron las preferencias del servidor. */
  prefsReady: boolean;
  /** Guarda la lista completa y espera la confirmación: null si quedó guardada, o el problema en palabras. */
  saveFoodPrefs: (items: FoodPreference[]) => Promise<string | null>;
  /** Estilo de vida (opcional y progresivo). */
  lifestyle: Lifestyle | null;
  setLifestyle: (l: Lifestyle) => Promise<boolean>;
  /** Resuelve el conflicto: "mio" vuelve a guardar lo de esta pantalla; "guardado" se queda con lo del servidor. */
  resolveConflict: (keep: "mio" | "guardado") => void;
  /** Días de minutas guardadas (fase C2), por fecha. Mandan sobre la minuta de ejemplo. */
  planDays: Record<string, PersistedDay>;
  /** true cuando ya se leyeron las minutas guardadas. */
  plansReady: boolean;
  reloadPlans: () => Promise<void>;
};

const byDate = <T extends { date: string }>(list: T[]) => [...list].sort((a, b) => a.date.localeCompare(b.date));

const PrototypeContext = createContext<Ctx | null>(null);

// Datos de la persona: se guardan en su cuenta (PostgreSQL con RLS, /api/state y /api/consent). En el teléfono
// solo queda el tema. Cada cuenta parte vacía: sin datos de ejemplo.
// Guardado (P0-6, SEG-07): las acciones discretas se envían al tiro; lo que se escribe seguido (el trato) se agrupa
// un momento, y todo lo pendiente se envía al ocultar o cerrar la página. Si falla, se reintenta y se avisa.
export function PrototypeProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [body, setBodyState] = useState<BodyProfile | null>(null);
  const [profile, setProfileState] = useState<CommunicationProfile>(NEW_PROFILE);
  const [theme, setThemeState] = useState<ThemePref>("system");
  const [trainings, setTrainingsState] = useState<Training[]>([]);
  const [bodyEvals, setBodyEvals] = useState<BodyEval[]>([]);
  const [measurements, setMeasurements] = useState<Measurement[]>([]);
  const [mealOverrides, setMealOverrides] = useState<Record<string, PlannedMeal>>({});
  const [aiCloudConsent, setAiCloudConsentState] = useState(false);
  const [healthConsent, setHealthConsentState] = useState(false);
  const [hydrationUnits, setHydrationUnitsState] = useState<{ name: string; ml: number }[]>([]);
  const [conflict, setConflict] = useState<Ctx["conflict"]>(null);
  const [foodPrefs, setFoodPrefs] = useState<FoodPreference[]>([]);
  const [prefsVersion, setPrefsVersion] = useState(0);
  const [prefsReady, setPrefsReady] = useState(false);
  const [lifestyle, setLifestyleState] = useState<Lifestyle | null>(null);
  const [planDays, setPlanDays] = useState<Record<string, PersistedDay>>({});
  const [plansReady, setPlansReady] = useState(false);
  /** Versión de cada clave según el servidor: se manda con cada cambio para no pisar otro dispositivo. */
  const versions = useRef<Record<string, number>>({});
  const TODAY = useToday();
  const [saveState, setSaveState] = useState<Ctx["saveState"]>("idle");
  const pending = useRef<Record<string, unknown>>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retry = useRef<ReturnType<typeof setTimeout> | null>(null);
  const attempts = useRef(0);
  const inFlight = useRef<Promise<boolean> | null>(null);

  /** Pone en pantalla valores que vienen del servidor (conflicto) o que se recuperan. */
  const applyServer = (st: Record<string, unknown>) => {
    if ("body" in st && st.body) setBodyState(st.body as BodyProfile);
    if ("profile" in st && st.profile) setProfileState({ ...NEW_PROFILE, ...(st.profile as Partial<CommunicationProfile>) });
    if (Array.isArray(st.trainings)) setTrainingsState(st.trainings as Training[]);
    if (Array.isArray(st.bodyEvals)) setBodyEvals(st.bodyEvals as BodyEval[]);
    if (Array.isArray(st.measurements)) setMeasurements(st.measurements as Measurement[]);
    if ("overrides" in st && st.overrides) setMealOverrides(st.overrides as Record<string, PlannedMeal>);
    if ("hydration" in st && (st.hydration as { units?: unknown })?.units) setHydrationUnitsState((st.hydration as { units: { name: string; ml: number }[] }).units);
    if ("lifestyle" in st && st.lifestyle) setLifestyleState(st.lifestyle as Lifestyle);
  };

  useEffect(() => {
    try {
      const t = localStorage.getItem("np-theme") as ThemePref | null;
      if (t) setThemeState(t);
      // Restos de versiones anteriores: el permiso de IA ahora vive en la cuenta, no en el teléfono.
      for (const k of ["np-profile", "np-trainings", "np-body-evals", "np-measurements", "np-meal-overrides", "np-ai-cloud"]) localStorage.removeItem(k);
    } catch {}
    let alive = true;
    const consent = fetch("/api/consent", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!alive || !j?.consents) return;
        setAiCloudConsentState(!!j.consents.ia_nube?.granted);
        setHealthConsentState(!!j.consents.datos_salud?.current);
      })
      .catch(() => {});
    const state = fetch("/api/state", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!alive || !j?.state) return;
        const st = j.state;
        setSignedIn(true);
        versions.current = j.versions ?? {};
        if (st.hydration?.units) setHydrationUnitsState(st.hydration.units);
        if (st.body) setBodyState(st.body);
        if (st.profile) setProfileState({ ...NEW_PROFILE, ...st.profile });
        if (Array.isArray(st.trainings)) setTrainingsState(st.trainings);
        if (Array.isArray(st.bodyEvals)) setBodyEvals(st.bodyEvals);
        if (Array.isArray(st.measurements)) setMeasurements(st.measurements);
        if (st.overrides) setMealOverrides(st.overrides);
        if (st.lifestyle) setLifestyleState(st.lifestyle);
      })
      .catch(() => {});
    const prefs = fetch("/api/preferences", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!alive || !j) return;
        setFoodPrefs(Array.isArray(j.items) ? j.items : []);
        setPrefsVersion(j.version ?? 0);
        setPrefsReady(true);
      })
      .catch(() => {});
    Promise.all([consent, state, prefs]).finally(() => alive && setReady(true));
    return () => {
      alive = false;
    };
  }, []);

  // Minutas guardadas: desde dos semanas atrás hasta ~6 semanas adelante. Se recargan cuando cambia una.
  const reloadPlans = useCallback(async () => {
    const r = await fetchPlanDays(addDays(TODAY, -14), addDays(TODAY, 45));
    if (r.ok) {
      registerDays(r.days);
      setPlanDays(Object.fromEntries(r.days.map((d) => [d.date, d])));
    }
    setPlansReady(true);
  }, [TODAY]);
  useEffect(() => {
    void reloadPlans();
    const on = () => void reloadPlans();
    window.addEventListener(PLANS_CHANGED, on);
    return () => window.removeEventListener(PLANS_CHANGED, on);
  }, [reloadPlans]);

  /** Envía lo pendiente y espera la confirmación. Lo que falla vuelve a la cola y se reintenta. */
  const send = useCallback((): Promise<boolean> => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const patch = pending.current;
    if (!Object.keys(patch).length) return inFlight.current ?? Promise.resolve(true);
    pending.current = {};
    setSaveState("saving");
    const prev = inFlight.current ?? Promise.resolve(true);
    // En orden: un envío espera al anterior para que el servidor no reciba un estado viejo después de uno nuevo.
    const p = prev
      .then(() =>
        fetch("/api/state", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ patch, base: Object.fromEntries(Object.keys(patch).map((k) => [k, versions.current[k] ?? 0])) }),
        }),
      )
      .then(async (r) => {
        if (r.status === 409) {
          // Otro dispositivo guardó antes: no se pisa. Se muestra lo guardado y se ofrece recuperar lo propio.
          const j = await r.json().catch(() => null);
          if (j?.versions) versions.current = { ...versions.current, ...j.versions };
          if (j?.state) applyServer(j.state);
          const keys: string[] = j?.conflicts ?? Object.keys(patch);
          const others = Object.fromEntries(Object.entries(patch).filter(([k]) => !keys.includes(k)));
          setConflict({ keys, mine: Object.fromEntries(keys.map((k) => [k, patch[k]])) });
          setSaveState("error");
          if (Object.keys(others).length) {
            pending.current = { ...others, ...pending.current };
            setTimeout(() => void send(), 0);
          }
          return false;
        }
        if (!r.ok) throw new Error(String(r.status));
        const j = await r.json().catch(() => null);
        if (j?.versions) versions.current = { ...versions.current, ...j.versions };
        attempts.current = 0;
        // Entrenamientos o perfil guardados cambian el objetivo del día: Hoy y el diario lo vuelven a pedir.
        if (patch.trainings !== undefined || patch.body !== undefined) diaryChanged();
        if (!Object.keys(pending.current).length) setSaveState("saved");
        return true;
      })
      .catch(() => {
        pending.current = { ...patch, ...pending.current };
        setSaveState("error");
        const wait = [2000, 5000, 15000, 30000][Math.min(attempts.current++, 3)];
        if (retry.current) clearTimeout(retry.current);
        retry.current = setTimeout(() => void send(), wait);
        return false;
      });
    inFlight.current = p;
    p.finally(() => {
      if (inFlight.current === p) inFlight.current = null;
    });
    return p;
  }, []);

  /** Acción discreta: se guarda al tiro. */
  const save = useCallback(
    (key: string, value: unknown) => {
      pending.current[key] = value;
      return send();
    },
    [send],
  );

  /** Escritura seguida (p. ej. el trato mientras se escribe): se agrupa un momento. */
  const persistSoon = useCallback(
    (key: string, value: unknown) => {
      pending.current[key] = value;
      setSaveState("saving");
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void send(), 400);
    },
    [send],
  );

  // Al ocultar o cerrar la página, lo pendiente se envía con keepalive (respaldo; el envío normal ya va al tiro).
  useEffect(() => {
    const out = () => {
      const patch = pending.current;
      if (!Object.keys(patch).length) return;
      pending.current = {};
      if (timer.current) clearTimeout(timer.current);
      try {
        void fetch("/api/state", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ patch, base: Object.fromEntries(Object.keys(patch).map((k) => [k, versions.current[k] ?? 0])) }),
          keepalive: true,
        }).catch(() => {
          pending.current = { ...patch, ...pending.current };
        });
      } catch {
        pending.current = { ...patch, ...pending.current };
      }
    };
    const vis = () => document.visibilityState === "hidden" && out();
    const online = () => void send();
    window.addEventListener("pagehide", out);
    document.addEventListener("visibilitychange", vis);
    window.addEventListener("online", online);
    return () => {
      window.removeEventListener("pagehide", out);
      document.removeEventListener("visibilitychange", vis);
      window.removeEventListener("online", online);
    };
  }, [send]);

  const applyTheme = useCallback((t: ThemePref) => {
    const dark = t === "dark" || (t === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.classList.toggle("dark", dark);
  }, []);

  useEffect(() => {
    applyTheme(theme);
    if (theme !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const fn = () => applyTheme("system");
    mq.addEventListener("change", fn);
    return () => mq.removeEventListener("change", fn);
  }, [theme, applyTheme]);

  const targets = useMemo(() => targetsFor(body, TODAY), [body, TODAY]);

  /** El perfil se guarda sin agrupar y se espera al servidor, que lo valida (edad, peso, estatura…). */
  const setBody = async (b: BodyProfile): Promise<string | null> => {
    await send();
    setSaveState("saving");
    try {
      const r = await fetch("/api/state", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ patch: { body: b }, base: { body: versions.current.body ?? 0 } }),
      });
      if (r.status === 409) {
        const j = await r.json().catch(() => null);
        if (j?.versions) versions.current = { ...versions.current, ...j.versions };
        if (j?.state?.body) setBodyState(j.state.body);
        setSaveState("error");
        return "Tu perfil cambió en otro dispositivo. Te mostramos la versión guardada: revisa y vuelve a guardar.";
      }
      if (!r.ok) {
        setSaveState("error");
        const j = await r.json().catch(() => null);
        return (j?.error as string) ?? "No pudimos guardar tu perfil. Revisa tu conexión e inténtalo de nuevo.";
      }
      const j = await r.json().catch(() => null);
      if (j?.versions) versions.current = { ...versions.current, ...j.versions };
      setBodyState(b);
      setSaveState("saved");
      diaryChanged();
      return null;
    } catch {
      setSaveState("error");
      return "No pudimos guardar tu perfil. Revisa tu conexión e inténtalo de nuevo.";
    }
  };
  const setProfile = (p: CommunicationProfile) => {
    setProfileState(p);
    persistSoon("profile", p);
  };
  const saveProfileNow = () => save("profile", profile);
  const updateProfile = (p: Partial<CommunicationProfile>) => setProfile({ ...profile, ...p });
  const setTheme = (t: ThemePref) => {
    setThemeState(t);
    try {
      localStorage.setItem("np-theme", t);
    } catch {}
  };

  const setTrainings = (list: Training[]) => {
    setTrainingsState(list);
    void save("trainings", list);
  };
  const addTraining = (t: Omit<Training, "id">) => {
    const id = `t${Date.now().toString(36)}`;
    setTrainings([...trainings, { ...t, id }]);
    return id;
  };
  const removeTraining = (id: string) => setTrainings(trainings.filter((t) => t.id !== id));
  const resetTrainings = () => setTrainings([]);

  // Una evaluación o medición por fecha: si ya existe ese día, se reemplaza.
  const addBodyEval = (e: BodyEval) => {
    const list = byDate([...bodyEvals.filter((x) => x.date !== e.date), e]);
    setBodyEvals(list);
    void save("bodyEvals", list);
  };
  const addMeasurement = (m: Measurement) => {
    const list = byDate([...measurements.filter((x) => x.date !== m.date), m]);
    setMeasurements(list);
    void save("measurements", list);
  };
  const resetBody = () => {
    setBodyEvals([]);
    setMeasurements([]);
    pending.current.bodyEvals = [];
    void save("measurements", []);
  };

  const setMealOverride = (id: string, meal: PlannedMeal | null) => {
    const next = { ...mealOverrides };
    if (meal) next[id] = meal;
    else delete next[id];
    setMealOverrides(next);
    void save("overrides", next);
  };
  const setAiCloudConsent = async (v: boolean) => {
    try {
      const r = await fetch("/api/consent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "ia_nube", granted: v }),
      });
      if (!r.ok) return false;
      const j = await r.json();
      setAiCloudConsentState(!!j.consents?.ia_nube?.granted);
      return true;
    } catch {
      return false;
    }
  };
  const setHealthConsent = async (v: boolean) => {
    try {
      const r = await fetch("/api/consent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "datos_salud", granted: v }),
      });
      if (!r.ok) return false;
      const j = await r.json();
      setHealthConsentState(!!j.consents?.datos_salud?.current);
      setAiCloudConsentState(!!j.consents?.ia_nube?.granted);
      return true;
    } catch {
      return false;
    }
  };
  const setHydrationUnits = (u: { name: string; ml: number }[]) => {
    setHydrationUnitsState(u);
    void save("hydration", { units: u });
  };
  const resolveConflict = (keep: "mio" | "guardado") => {
    const c = conflict;
    setConflict(null);
    if (!c) return;
    if (keep === "mio") {
      applyServer(c.mine);
      for (const [k, v] of Object.entries(c.mine)) pending.current[k] = v;
      void send();
    } else setSaveState("saved");
  };
  const saveFoodPrefs = async (items: FoodPreference[]): Promise<string | null> => {
    try {
      const r = await fetch("/api/preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items, version: prefsVersion }),
      });
      const j = await r.json().catch(() => null);
      if (r.status === 409 && j?.current) {
        // Otro dispositivo guardó antes: se muestra lo guardado y la persona decide de nuevo.
        setFoodPrefs(j.current.items);
        setPrefsVersion(j.current.version);
        return j.error ?? "Otro dispositivo guardó antes. Revisa y vuelve a guardar.";
      }
      if (!r.ok) return j?.error ?? "No pudimos guardar. Inténtalo de nuevo.";
      setFoodPrefs(j.items);
      setPrefsVersion(j.version);
      diaryChanged();
      return null;
    } catch {
      return "Sin conexión. Revisa tu internet e inténtalo de nuevo.";
    }
  };
  const setLifestyle = (l: Lifestyle) => {
    setLifestyleState(l);
    return save("lifestyle", l);
  };
  const rules = useMemo(() => rulesFor(body, foodPrefs), [body, foodPrefs]);
  const safety = useMemo(() => (body ? safetyFor(body) : null), [body]);

  return (
    <PrototypeContext.Provider
      value={{
        ready,
        signedIn,
        body,
        setBody,
        rules,
        safety,
        foodPrefs,
        prefsVersion,
        prefsReady,
        saveFoodPrefs,
        lifestyle,
        setLifestyle,
        saveState,
        flush: send,
        targets,
        // Sin apodo propio, se usa el nombre del perfil (nunca un nombre de ejemplo).
        profile: profile.name || profile.nickname ? profile : { ...profile, name: body?.name?.trim().split(/\s+/)[0] ?? "" },
        setProfile,
        saveProfileNow,
        updateProfile,
        theme,
        setTheme,
        trainings,
        addTraining,
        removeTraining,
        resetTrainings,
        bodyEvals,
        addBodyEval,
        measurements,
        addMeasurement,
        resetBody,
        mealOverrides,
        setMealOverride,
        aiCloudConsent,
        setAiCloudConsent,
        healthConsent,
        setHealthConsent,
        planBlocked: !!safety?.planBlocked,
        hydrationUnits,
        setHydrationUnits,
        conflict,
        resolveConflict,
        planDays,
        plansReady,
        reloadPlans,
      }}
    >
      {children}
    </PrototypeContext.Provider>
  );
}

export function usePrototype(): Ctx {
  const ctx = useContext(PrototypeContext);
  if (!ctx) throw new Error("usePrototype fuera de PrototypeProvider");
  return ctx;
}

/** Día del plan calculado con los entrenamientos que la persona agregó y las comidas que cambió. */
export function useDay(date: string): PlanDay {
  const { trainings, mealOverrides, targets, rules, planBlocked, planDays } = usePrototype();
  // Fase C2: si hay una minuta guardada para ese día, manda (es la que la persona generó y editó).
  const saved = planDays[date];
  if (saved && !planBlocked) return toPlanDay(saved);
  const day = buildDay(date, trainings, mealOverrides, targets ?? TARGETS, rules);
  // Sin plan automático (situación de salud): no se muestra ninguna minuta ni objetivo de ejemplo.
  return planBlocked ? { ...day, meals: [], notices: undefined } : day;
}
