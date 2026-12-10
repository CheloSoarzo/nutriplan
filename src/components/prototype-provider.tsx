"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { DEFAULT_PROFILE, type CommunicationProfile } from "@/core/personality";
import type { Training } from "@/core/day-type";
import { SEED_TRAININGS, buildDay, type PlanDay, type PlannedMeal } from "@/mocks/plan";
import type { BodyEval, Measurement } from "@/core/body";
import { BODY_EVALS, MEASUREMENTS } from "@/mocks/demo";

export type ThemePref = "system" | "light" | "dark";

type Ctx = {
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

function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

const PrototypeContext = createContext<Ctx | null>(null);

// Estado del prototipo guardado solo en este navegador (localStorage). No sale del dispositivo.
export function PrototypeProvider({ children }: { children: React.ReactNode }) {
  const [profile, setProfileState] = useState<CommunicationProfile>(DEFAULT_PROFILE);
  const [theme, setThemeState] = useState<ThemePref>("system");
  const [trainings, setTrainingsState] = useState<Training[]>(SEED_TRAININGS);
  const [bodyEvals, setBodyEvals] = useState<BodyEval[]>(BODY_EVALS);
  const [measurements, setMeasurements] = useState<Measurement[]>(MEASUREMENTS);
  const [mealOverrides, setMealOverrides] = useState<Record<string, PlannedMeal>>({});
  const [aiCloudConsent, setAiCloudConsentState] = useState(false);

  useEffect(() => {
    try {
      const p = localStorage.getItem("np-profile");
      if (p) setProfileState({ ...DEFAULT_PROFILE, ...JSON.parse(p) });
      const t = localStorage.getItem("np-theme") as ThemePref | null;
      if (t) setThemeState(t);
      const tr = localStorage.getItem("np-trainings");
      if (tr) setTrainingsState(JSON.parse(tr));
      const be = localStorage.getItem("np-body-evals");
      if (be) setBodyEvals(JSON.parse(be));
      const ms = localStorage.getItem("np-measurements");
      if (ms) setMeasurements(JSON.parse(ms));
      const mo = localStorage.getItem("np-meal-overrides");
      if (mo) setMealOverrides(JSON.parse(mo));
      setAiCloudConsentState(localStorage.getItem("np-ai-cloud") === "1");
    } catch {
      /* sin almacenamiento: se usan valores por defecto */
    }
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

  const setProfile = (p: CommunicationProfile) => {
    setProfileState(p);
    try {
      localStorage.setItem("np-profile", JSON.stringify(p));
    } catch {}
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
    try {
      localStorage.setItem("np-trainings", JSON.stringify(list));
    } catch {}
  };
  const addTraining = (t: Omit<Training, "id">) => {
    const id = `t${Date.now().toString(36)}`;
    setTrainings([...trainings, { ...t, id }]);
    return id;
  };
  const removeTraining = (id: string) => setTrainings(trainings.filter((t) => t.id !== id));
  const resetTrainings = () => setTrainings(SEED_TRAININGS);

  // Una evaluación o medición por fecha: si ya existe ese día, se reemplaza.
  const addBodyEval = (e: BodyEval) => {
    const list = byDate([...bodyEvals.filter((x) => x.date !== e.date), e]);
    setBodyEvals(list);
    save("np-body-evals", list);
  };
  const addMeasurement = (m: Measurement) => {
    const list = byDate([...measurements.filter((x) => x.date !== m.date), m]);
    setMeasurements(list);
    save("np-measurements", list);
  };
  const resetBody = () => {
    setBodyEvals(BODY_EVALS);
    setMeasurements(MEASUREMENTS);
    try {
      localStorage.removeItem("np-body-evals");
      localStorage.removeItem("np-measurements");
    } catch {}
  };

  const setMealOverride = (id: string, meal: PlannedMeal | null) => {
    const next = { ...mealOverrides };
    if (meal) next[id] = meal;
    else delete next[id];
    setMealOverrides(next);
    save("np-meal-overrides", next);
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
        profile,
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
  const { trainings, mealOverrides } = usePrototype();
  return buildDay(date, trainings, mealOverrides);
}
