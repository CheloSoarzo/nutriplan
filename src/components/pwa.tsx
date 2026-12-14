"use client";

// Registro del service worker y aviso de versión nueva (fase D). Solo en producción y en contexto seguro.
// El service worker no guarda datos personales (ver public/sw.js).
import { useEffect, useState } from "react";

export function PwaRegister() {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator) || !window.isSecureContext) return;
    let reg: ServiceWorkerRegistration | undefined;
    navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .then((r) => {
        reg = r;
        if (r.waiting && navigator.serviceWorker.controller) setWaiting(r.waiting);
        r.addEventListener("updatefound", () => {
          const nw = r.installing;
          nw?.addEventListener("statechange", () => {
            if (nw.state === "installed" && navigator.serviceWorker.controller) setWaiting(nw);
          });
        });
      })
      .catch(() => {});
    // Solo se recarga cuando una versión nueva reemplaza a otra que ya controlaba la página (botón «Actualizar»).
    // En la primera visita clients.claim() también dispara controllerchange: ahí no hay nada que recargar.
    const hadController = Boolean(navigator.serviceWorker.controller);
    let reloaded = false;
    const onChange = () => {
      if (reloaded || !hadController) return;
      reloaded = true;
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener("controllerchange", onChange);
    const t = setInterval(() => void reg?.update().catch(() => {}), 60 * 60 * 1000);
    return () => {
      clearInterval(t);
      navigator.serviceWorker.removeEventListener("controllerchange", onChange);
    };
  }, []);
  if (!waiting) return null;
  return (
    <div role="status" className="fixed inset-x-3 top-[max(env(safe-area-inset-top),12px)] z-[90] mx-auto flex max-w-md items-center gap-3 rounded-card border border-line bg-surface px-4 py-3 shadow-pop">
      <p className="flex-1 text-[14px]">Hay una versión nueva de eat4fun.</p>
      <button type="button" onClick={() => waiting.postMessage("skipWaiting")} className="h-10 rounded-control bg-accent px-4 text-[14px] font-semibold text-accent-ink">
        Actualizar
      </button>
    </div>
  );
}
