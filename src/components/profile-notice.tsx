"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Info, X } from "lucide-react";
import { usePrototype } from "@/components/prototype-provider";

const SEEN_KEY = "e4f-avisos-vistos";

/**
 * Avisos del perfil, discretos (14/12: sin cajas amarillas en Hoy). Si falta el perfil, se pide completarlo.
 * Los avisos de salud se muestran en una línea gris y se pueden cerrar («Entendido»): no vuelven en este teléfono.
 * Una alergia que el catálogo no reconoce no se puede cerrar: es seguridad.
 * La diferencia del día frente a la referencia ya no se muestra aquí (ruido sin acción).
 */
export function ProfileNotice() {
  const { ready, targets, safety, rules } = usePrototype();
  const [seen, setSeen] = useState<string[] | null>(null);
  useEffect(() => {
    try {
      setSeen(JSON.parse(localStorage.getItem(SEEN_KEY) ?? "[]"));
    } catch {
      setSeen([]);
    }
  }, []);
  if (!ready || seen === null) return null;
  if (!targets)
    return (
      <Link href="/anamnesis" className="mt-3 block rounded-3xl border border-accent/60 bg-surface p-4">
        <p className="text-[15px] font-semibold">Completa tu perfil</p>
        <p className="mt-1 text-[13px] text-ink-2">Con tu peso, estatura, edad y objetivo calculamos tu plan.</p>
      </Link>
    );
  const health = (safety?.notices ?? []).filter((n) => !seen.includes(n));
  const allergy = rules.unrecognized.length
    ? `No reconocemos «${rules.unrecognized.join("», «")}» en el catálogo: revisa los ingredientes de cada comida, no podemos asegurar que el plan lo excluya.`
    : null;
  if (!health.length && !allergy) return null;
  const dismiss = (n: string) => {
    const next = [...seen, n];
    setSeen(next);
    try {
      localStorage.setItem(SEEN_KEY, JSON.stringify(next));
    } catch {
      // Sin almacenamiento: se oculta solo en esta visita.
    }
  };
  return (
    <div className="mt-3 space-y-2" role="note">
      {allergy && <Line text={allergy} />}
      {health.map((n) => (
        <Line key={n} text={n} onClose={() => dismiss(n)} />
      ))}
    </div>
  );
}

function Line({ text, onClose }: { text: string; onClose?: () => void }) {
  return (
    <p className="flex items-start gap-2 rounded-2xl bg-surface-2 py-2 pl-3 pr-1 text-[12px] leading-snug text-ink-2">
      <Info className="mt-0.5 size-3.5 shrink-0 text-ink-3" aria-hidden />
      <span className="min-w-0 flex-1 py-0.5">{text}</span>
      {onClose && (
        <button onClick={onClose} aria-label="Entendido, ocultar aviso" className="-my-1 grid size-8 shrink-0 place-items-center rounded-full text-ink-3">
          <X className="size-3.5" />
        </button>
      )}
    </p>
  );
}
