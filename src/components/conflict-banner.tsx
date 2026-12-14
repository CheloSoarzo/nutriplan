"use client";
// Aviso de conflicto entre dispositivos (fase B): otro teléfono o navegador guardó antes. No se pisa en silencio:
// la pantalla ya muestra lo guardado y la persona elige si recupera lo suyo.
import { usePrototype } from "./prototype-provider";

const NAMES: Record<string, string> = {
  body: "tu perfil",
  trainings: "tus entrenamientos",
  bodyEvals: "tus evaluaciones",
  measurements: "tus medidas",
  overrides: "los cambios de comidas",
  profile: "cómo te hablamos",
  hydration: "tus medidas de agua",
};

export function ConflictBanner() {
  const { conflict, resolveConflict } = usePrototype();
  if (!conflict) return null;
  return (
    <div role="alert" data-testid="conflicto" className="fixed inset-x-3 top-[max(env(safe-area-inset-top),10px)] z-50 mx-auto max-w-md rounded-3xl border border-line bg-surface p-4 shadow-xl">
      <p className="text-[14px] font-semibold">Cambios desde otro dispositivo</p>
      <p className="mt-1 text-[13px] text-ink-2">
        Otro dispositivo guardó {conflict.keys.map((k) => NAMES[k] ?? k).join(", ")} antes que este. Te mostramos la versión guardada. ¿Qué
        quieres conservar?
      </p>
      <div className="mt-3 flex gap-2">
        <button onClick={() => resolveConflict("guardado")} className="h-11 flex-1 rounded-xl bg-accent text-[13px] font-semibold text-accent-ink">
          La guardada
        </button>
        <button onClick={() => resolveConflict("mio")} className="h-11 flex-1 rounded-xl bg-surface-2 text-[13px] font-semibold">
          Recuperar la de este equipo
        </button>
      </div>
    </div>
  );
}
