"use client";

// Al volver a abrir eat4fun (sobre todo instalada: el teléfono la deja suspendida con lo que mostraba), si cambió el
// día o pasaron más de 4 horas, se recarga para mostrar el día de hoy, la minuta vigente y una conversación nueva.
import { useEffect } from "react";
import { localDate } from "@/core/dates";

const MAX_AWAY_MS = 4 * 60 * 60 * 1000;

export function shouldRefresh(loadedDay: string, hiddenAt: number | null, now: Date): boolean {
  if (localDate(now) !== loadedDay) return true;
  return hiddenAt != null && now.getTime() - hiddenAt > MAX_AWAY_MS;
}

export function ResumeRefresh() {
  useEffect(() => {
    const loadedDay = localDate();
    let hiddenAt: number | null = null;
    const check = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
        return;
      }
      if (shouldRefresh(loadedDay, hiddenAt, new Date())) window.location.reload();
    };
    document.addEventListener("visibilitychange", check);
    // iOS a veces restaura la página desde la caché de navegación sin disparar visibilitychange.
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted && shouldRefresh(loadedDay, hiddenAt, new Date())) window.location.reload();
    };
    window.addEventListener("pageshow", onShow);
    return () => {
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("pageshow", onShow);
    };
  }, []);
  return null;
}
