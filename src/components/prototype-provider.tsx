"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { DEFAULT_PROFILE, type CommunicationProfile } from "@/core/personality";
import type { Training } from "@/core/day-type";
import { SEED_TRAININGS, buildDay, type PlanDay } from "@/mocks/plan";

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
};

const PrototypeContext = createContext<Ctx | null>(null);

// Estado del prototipo guardado solo en este navegador (localStorage). No sale del dispositivo.
export function PrototypeProvider({ children }: { children: React.ReactNode }) {
  const [profile, setProfileState] = useState<CommunicationProfile>(DEFAULT_PROFILE);
  const [theme, setThemeState] = useState<ThemePref>("system");
  const [trainings, setTrainingsState] = useState<Training[]>(SEED_TRAININGS);

  useEffect(() => {
    try {
      const p = localStorage.getItem("np-profile");
      if (p) setProfileState({ ...DEFAULT_PROFILE, ...JSON.parse(p) });
      const t = localStorage.getItem("np-theme") as ThemePref | null;
      if (t) setThemeState(t);
      const tr = localStorage.getItem("np-trainings");
      if (tr) setTrainingsState(JSON.parse(tr));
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

  return (
    <PrototypeContext.Provider
      value={{ profile, setProfile, updateProfile, theme, setTheme, trainings, addTraining, removeTraining, resetTrainings }}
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

/** Día del plan calculado con los entrenamientos que la persona agregó. */
export function useDay(date: string): PlanDay {
  return buildDay(date, usePrototype().trainings);
}
