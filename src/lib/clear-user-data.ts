// Cierre de sesión (requisito 9): se cierra la sesión de Better Auth y no queda nada personal en este teléfono:
// almacenamiento local, cachés de la PWA y service workers. Los datos de la cuenta siguen en el servidor.
export async function clearUserData() {
  await fetch("/api/auth/sign-out", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
    cache: "no-store",
  }).catch(() => {});
  try {
    for (const k of Object.keys(localStorage))
      if (k.startsWith("np-") || k.startsWith("e4f-"))
        localStorage.removeItem(k);
    sessionStorage.clear();
  } catch {}
  // Algunos navegadores (Firefox en ventana privada, Safari con restricciones) rechazan estas API: no deben impedir salir.
  try {
    if ("caches" in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
  } catch {}
  try {
    if ("serviceWorker" in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister()));
    }
  } catch {}
}
