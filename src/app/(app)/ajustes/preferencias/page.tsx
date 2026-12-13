"use client";
// Preferencias alimentarias desde Perfil (fase C1). Se editan aquí sin repetir el onboarding.
import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { usePrototype } from "@/components/prototype-provider";
import { FoodPreferencesEditor } from "@/components/food-preferences";
import { Button, PageHeader } from "@/components/ui";
import type { FoodPreference } from "@/core/restrictions";

export default function Preferencias() {
  const { foodPrefs, prefsReady, saveFoodPrefs, rules } = usePrototype();
  const [draft, setDraft] = useState<FoodPreference[] | null>(null);
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (prefsReady && draft === null) setDraft(foodPrefs);
  }, [prefsReady, foodPrefs, draft]);

  const dirty = draft !== null && JSON.stringify(draft) !== JSON.stringify(foodPrefs);
  const save = async () => {
    if (!draft) return;
    setState("saving");
    setError(null);
    const problem = await saveFoodPrefs(draft);
    if (problem) {
      setError(problem);
      // Conflicto: otro dispositivo guardó antes. Se vuelve a mostrar lo guardado para decidir de nuevo.
      if (problem.startsWith("Otro dispositivo")) setDraft(null);
      setState("idle");
      return;
    }
    setState("saved");
  };

  return (
    <main>
      <PageHeader title="Preferencias alimentarias" subtitle="Alergias, lo que no comes y lo que te encanta" back="/ajustes" />
      {draft === null ? (
        <p className="mt-4 flex items-center gap-2 text-[13px] text-ink-3" role="status">
          <Loader2 className="size-4 animate-spin" /> Cargando…
        </p>
      ) : (
        <>
          <FoodPreferencesEditor value={draft} onChange={(v) => { setDraft(v); setState("idle"); }} />
          {rules.unrecognized.length > 0 && (
            <p className="mt-4 rounded-2xl bg-amber-500/15 p-3 text-[13px] leading-snug text-amber-800 dark:text-amber-200">
              No reconocemos «{rules.unrecognized.join("», «")}» en el catálogo: no podemos asegurar que el plan lo excluya.
            </p>
          )}
          <div className="sticky bottom-[calc(env(safe-area-inset-bottom)+84px)] mt-5 grid gap-2">
            {error && (
              <p role="alert" className="rounded-2xl bg-surface p-3 text-[14px] text-danger">
                {error}
              </p>
            )}
            {state === "saved" && !dirty && (
              <p role="status" className="text-center text-[13px] text-ink-2" data-testid="preferencias-guardadas">
                Guardado en tu cuenta. El plan ya usa estas preferencias.
              </p>
            )}
            <Button onClick={() => void save()} disabled={!dirty || state === "saving"}>
              {state === "saving" && <Loader2 className="size-4 animate-spin" />}
              Guardar preferencias
            </Button>
          </div>
        </>
      )}
    </main>
  );
}
