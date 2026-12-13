"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui";
import { usePrototype } from "@/components/prototype-provider";

/** Último paso del onboarding: guarda el trato en la cuenta y, solo con la confirmación del servidor, entra. */
export function StartButton() {
  const router = useRouter();
  const { saveProfileNow } = usePrototype();
  const [state, setState] = useState<"idle" | "saving" | "error">("idle");
  return (
    <div className="mt-8 grid gap-2">
      {state === "error" && (
        <p role="alert" className="text-[14px] text-danger">
          No pudimos guardar tu elección. Revisa tu conexión e inténtalo de nuevo.
        </p>
      )}
      <Button
        className="w-full"
        disabled={state === "saving"}
        onClick={async () => {
          setState("saving");
          if (await saveProfileNow()) router.push("/hoy");
          else setState("error");
        }}
      >
        {state === "saving" ? "Guardando…" : "Empezar"}
      </Button>
    </div>
  );
}
