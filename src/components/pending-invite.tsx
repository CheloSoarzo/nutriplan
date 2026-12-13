"use client";

// Invitación abierta antes de entrar: se recuerda en este navegador (24 h) y, ya con sesión, se ofrece revisarla.
import { useEffect, useState } from "react";
import Link from "next/link";
import { Users } from "lucide-react";
import { pendingInvite, rememberInvite, tokenFromHash } from "./household-client";

/** En /entrar: si se llegó desde un enlace de invitación, guardarlo para después de iniciar sesión. */
export function CaptureInvite() {
  useEffect(() => {
    const t = tokenFromHash();
    if (t) {
      rememberInvite(t);
      history.replaceState(null, "", window.location.pathname + window.location.search);
    }
  }, []);
  return null;
}

/** En Hoy: aviso de invitación pendiente. */
export function PendingInviteBanner() {
  const [has, setHas] = useState(false);
  useEffect(() => setHas(!!pendingInvite()), []);
  if (!has) return null;
  return (
    <Link href="/juntos/unirse" data-testid="invitacion-pendiente-aviso" className="mb-3 flex items-center gap-3 rounded-2xl border border-accent bg-accent/10 px-4 py-3 text-[14px] font-semibold">
      <Users className="size-5" /> Tienes una invitación a un grupo. Revísala
    </Link>
  );
}
