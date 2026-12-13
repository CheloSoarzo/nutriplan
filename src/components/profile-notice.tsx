"use client";

import Link from "next/link";
import { usePrototype } from "@/components/prototype-provider";

/**
 * Avisos del perfil: si falta, se pide completarlo; si una condición limita los objetivos (sin déficit,
 * derivación) o hay una alergia que el catálogo no reconoce, se dice con claridad.
 */
export function ProfileNotice({ extra = [] }: { extra?: string[] }) {
  const { ready, targets, safety, rules } = usePrototype();
  if (!ready) return null;
  if (!targets)
    return (
      <Link href="/anamnesis" className="mt-3 block rounded-3xl border border-accent/60 bg-surface p-4">
        <p className="text-[15px] font-semibold">Completa tu perfil</p>
        <p className="mt-1 text-[13px] text-ink-2">Con tu peso, estatura, edad y objetivo calculamos tu plan.</p>
      </Link>
    );
  const notes = [
    ...(safety?.notices ?? []),
    ...(rules.unrecognized.length
      ? [`No reconocemos «${rules.unrecognized.join("», «")}» en el catálogo: revisa los ingredientes de cada comida, no podemos asegurar que el plan lo excluya.`]
      : []),
    ...extra,
  ];
  if (!notes.length) return null;
  return (
    <div className="mt-3 space-y-2" role="note">
      {notes.map((n) => (
        <p key={n} className="rounded-3xl bg-amber-500/15 p-4 text-[13px] leading-snug text-amber-800 dark:text-amber-200">
          {n}
        </p>
      ))}
    </div>
  );
}
