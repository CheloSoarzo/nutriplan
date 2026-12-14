"use client";

import { useEffect } from "react";

// Si una pantalla falla (p. ej. justo después de publicar una versión nueva), ofrecer recargar en vez de dejarla en blanco.
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const stale = /chunk|loading css|failed to fetch dynamically imported module/i.test(`${error.name} ${error.message}`);
  useEffect(() => {
    // Cuenta el error para el panel (sin mensaje ni datos). Una vez por pantalla.
    void fetch("/api/client-error", { method: "POST", keepalive: true }).catch(() => {});
  }, []);
  useEffect(() => {
    // Versión vieja en caché: recargar una sola vez trae la nueva.
    if (stale && !sessionStorage.getItem("e4f-reloaded")) {
      sessionStorage.setItem("e4f-reloaded", "1");
      window.location.reload();
    }
  }, [stale]);
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6 text-center">
      <p className="text-[20px] font-semibold">Algo falló al abrir esta pantalla</p>
      <p className="mt-2 text-[14px] text-ink-3">
        Suele pasar justo después de una actualización. Recarga y debería funcionar.
        {error.digest ? ` (código ${error.digest})` : ""}
      </p>
      <button onClick={() => window.location.reload()} className="mt-6 h-12 rounded-2xl bg-accent text-[15px] font-semibold text-accent-ink">
        Recargar
      </button>
      <button onClick={reset} className="mt-2 h-11 text-[14px] font-semibold text-ink-2">
        Intentar de nuevo
      </button>
      <a href="/hoy" className="mt-1 py-2 text-[13px] text-ink-3">
        Volver al inicio
      </a>
    </main>
  );
}
