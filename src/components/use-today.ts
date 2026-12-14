"use client";
// Fecha de hoy que se actualiza sola: a medianoche, al volver a la app o tras un cambio de horario,
// las pantallas pasan al día nuevo sin recargar (antes la fecha quedaba fija al cargar el código).
import { useEffect, useState } from "react";
import { localDate } from "@/core/dates";

export function useToday(): string {
  const [today, setToday] = useState(() => localDate());
  useEffect(() => {
    const tick = () => setToday((prev) => {
      const now = localDate();
      return now === prev ? prev : now;
    });
    const id = setInterval(tick, 30_000);
    const vis = () => document.visibilityState === "visible" && tick();
    document.addEventListener("visibilitychange", vis);
    window.addEventListener("focus", tick);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", vis);
      window.removeEventListener("focus", tick);
    };
  }, []);
  return today;
}
