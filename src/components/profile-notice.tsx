"use client";

import Link from "next/link";
import { usePrototype } from "@/components/prototype-provider";

/** Aviso cuando aún no hay perfil: los números son de referencia hasta completarlo. */
export function ProfileNotice() {
  const { ready, targets } = usePrototype();
  if (!ready || targets) return null;
  return (
    <Link href="/anamnesis" className="mt-3 block rounded-3xl border border-accent/60 bg-surface p-4">
      <p className="text-[15px] font-semibold">Completa tu perfil</p>
      <p className="mt-1 text-[13px] text-ink-2">
        Con tu peso, estatura, edad y objetivo calculamos tu plan. Mientras, los números son solo de referencia.
      </p>
    </Link>
  );
}
