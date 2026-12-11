"use client";

import { authClient } from "@/lib/auth-client";

export function SignOutButton() {
  return (
    <button
      onClick={async () => {
        await authClient.signOut();
        window.location.href = "/entrar";
      }}
      className="mt-4 h-11 rounded-full border border-line bg-surface text-[14px] font-semibold"
    >
      Cerrar sesión
    </button>
  );
}
