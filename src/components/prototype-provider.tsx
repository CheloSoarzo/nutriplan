"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { DEFAULT_PROFILE, type CommunicationProfile } from "@/core/personality";

/** Estilo por defecto sin nombre de ejemplo: el nombre sale del perfil de la persona. */
const NEW_PROFILE: CommunicationProfile = { ...DEFAULT_PROFILE, name: "", nickname: "" };
import type { Training } from "@/core/day-type";
import type { DayType, Macros } from "@/core/nutrition";
import { computeTargets, profileProblem, type BodyProfile } from "@/core/targets";
import { TARGETS, TODAY, buildDay, type PlanDay, type PlannedMeal } from "@/mocks/plan";
import type { BodyEval, Measurement } from "@/core/body";

export type ThemePref = "system" | "light" | "dark";

type Ctx = {
  /** true cuando ya se cargaron los datos de la cuenta desde el servidor. */
  ready: boolean;
  /** Hay sesión y los datos se guardan en la cuenta. */
  signedIn: boolean;
  body: BodyProfile | null;
  setBody: (b: BodyProfile) => void;
  /** Objetivos calculados con el perfil; null si el perfil está incompleto. */
  targets: Record<DayType, Macros> | null;
  profile: CommunicationProfile;
  setProfile: (p: CommunicationProfile) => void;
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
  /** Permiso explícito para usar un proveedor de IA en la nube. Por defecto, no. */
  aiCloudConsent: boolean;
  setAiCloudConsent: (v: boolean) => void;
};

const byDate = <T extends { date: string }>(list: T[]) => [...list].sort((a, b) => a.date.localeCompare(b.date));

const PrototypeContext = createContext<Ctx | null>(null);

// Datos de la persona: se guardan en su cuenta (PostgreSQL con RLS, /api/state). En el teléfono solo quedan el
// tema y el permiso de IA. Cada cuenta parte vacía: sin datos de ejemplo.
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
  const pending = useRef<Record<string, unknown>>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    try {
      const t = localStorage.getItem("np-theme") as ThemePref | null;
      if (t) setThemeState(t);
      setAiCloudConsentState(localStorage.getItem("np-ai-cloud") === "1");
      // Restos del prototipo con datos de ejemplo: ya no se usan.
      for (const k of ["np-profile", "np-trainings", "np-body-evals", "np-measurements", "np-meal-overrides"]) localStorage.removeItem(k);
    } catch {}
    let alive = true;
    fetch("/api/state", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!alive || !j?.state) return;
        const st = j.state;
        setSignedIn(true);
        if (st.body) setBodyState(st.body);
        if (st.profile) setProfileState({ ...NEW_PROFILE, ...st.profile });
        if (Array.isArray(st.trainings)) setTrainingsState(st.trainings);
        if (Array.isArray(st.bodyEvals)) setBodyEvals(st.bodyEvals);
        if (Array.isArray(st.measurements)) setMeasurements(st.measurements);
        if (st.overrides) setMealOverrides(st.overrides);
      })
      .catch(() => {})
      .finally(() => alive && setReady(true));
    return () => {
      alive = false;
    };
  }, []);

  /** Guarda en la cuenta (agrupa cambios seguidos en un solo envío). */
  const persist = useCallback((key: string, value: unknown) => {
    pending.current[key] = value;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const patch = pending.current;
      pending.current = {};
      fetch("/api/state", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
        keepalive: true,
      }).catch(() => {
        pending.current = { ...patch, ...pending.current };
      });
    }, 400);
  }, []);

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

  const targets = useMemo(() => (body && !profileProblem(body, TODAY) ? computeTargets(body, TODAY) : null), [body]);

  const setBody = (b: BodyProfile) => {
    setBodyState(b);
    persist("body", b);
  };
  const setProfile = (p: CommunicationProfile) => {
    setProfileState(p);
    persist("profile", p);
  };
  const updateProfile = (p: Partial<CommunicationProfile>) => setProfile({ ...profile, ...p });
  const setTheme = (t: ThemePref) => {
    setThemeState(t);
    try {
      localStorage.setItem("np-theme", t);
    } catch {}
  };

  const setTrainings = (list: Training[]) => {
    setTrainingsState(list);
    persist("trainings", list);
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
    persist("bodyEvals", list);
  };
  const addMeasurement = (m: Measurement) => {
    const list = byDate([...measurements.filter((x) => x.date !== m.date), m]);
    setMeasurements(list);
    persist("measurements", list);
  };
  const resetBody = () => {
    setBodyEvals([]);
    setMeasurements([]);
    persist("bodyEvals", []);
    persist("measurements", []);
  };

  const setMealOverride = (id: string, meal: PlannedMeal | null) => {
    const next = { ...mealOverrides };
    if (meal) next[id] = meal;
    else delete next[id];
    setMealOverrides(next);
    persist("overrides", next);
  };
  const setAiCloudConsent = (v: boolean) => {
    setAiCloudConsentState(v);
    try {
      localStorage.setItem("np-ai-cloud", v ? "1" : "0");
    } catch {}
  };

  return (
    <PrototypeContext.Provider
      value={{
        ready,
        signedIn,
        body,
        setBody,
        targets,
        // Sin apodo propio, se usa el nombre del perfil (nunca un nombre de ejemplo).
        profile: profile.name || profile.nickname ? profile : { ...profile, name: body?.name?.trim().split(/\s+/)[0] ?? "" },
        setProfile,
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
  const { trainings, mealOverrides, targets } = usePrototype();
  return buildDay(date, trainings, mealOverrides, targets ?? TARGETS);
}
