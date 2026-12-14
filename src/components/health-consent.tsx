"use client";
// Revocar (o volver a dar) el consentimiento para tratar datos de salud (corrección fase A → B).
// Al revocar, el servidor deja de procesar: no se registran comidas, agua ni perfil y el asistente no responde con
// tus datos. Exportar, eliminar la cuenta y escribirnos siguen disponibles en «Mi cuenta».
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { usePrototype } from "./prototype-provider";

export function HealthConsent() {
  const { healthConsent, setHealthConsent } = usePrototype();
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [state, setState] = useState<"idle" | "saving" | "error">("idle");
  const revoke = async () => {
    setState("saving");
    if (await setHealthConsent(false)) router.push("/cuenta?consentimiento=revocado");
    else setState("error");
  };
  return (
    <div className="px-4 py-3.5" data-testid="consentimiento-salud">
      <div className="flex items-start gap-3">
        <ShieldCheck className="mt-0.5 size-5 shrink-0 text-ink-3" />
        <div className="flex-1">
          <p className="text-[15px] font-semibold">Datos de salud</p>
          <p className="text-[13px] leading-snug text-ink-3">
            {healthConsent
              ? "Autorizaste tratar tu perfil, medidas y registro de comidas para calcular tu plan. Puedes revocarlo cuando quieras."
              : "Sin autorización vigente: no procesamos datos nuevos."}
          </p>
        </div>
      </div>
      {healthConsent && !confirming && (
        <button onClick={() => setConfirming(true)} className="mt-2 h-11 rounded-xl bg-surface-2 px-3 text-[13px] font-semibold text-danger">
          Revocar autorización
        </button>
      )}
      {confirming && (
        <div className="mt-2 rounded-2xl bg-surface-2 p-3 text-[13px]" role="alertdialog" aria-label="Confirmar revocación">
          <p>
            Dejaremos de procesar tus datos de salud: no podrás registrar comidas ni usar el plan o el asistente hasta que vuelvas a autorizar. Tus
            datos no se borran: puedes exportarlos o eliminar tu cuenta en «Mi cuenta».
          </p>
          <div className="mt-2 flex gap-2">
            <button onClick={revoke} disabled={state === "saving"} className="h-11 rounded-xl bg-danger px-3 font-semibold text-white disabled:opacity-40">
              Sí, revocar
            </button>
            <button onClick={() => setConfirming(false)} className="h-11 rounded-xl px-3 font-semibold">
              Cancelar
            </button>
          </div>
          {state === "error" && <p className="mt-2 text-danger">No pudimos registrar el cambio. Inténtalo de nuevo.</p>}
        </div>
      )}
    </div>
  );
}
