// Limpieza al cerrar sesión o cambiar de cuenta (requisito 9): nada personal queda en este teléfono.
// Borra lo del servidor para esta sesión, el almacenamiento local, las cachés de la PWA y los service workers.
export async function clearUserData() {
  await fetch("/api/session", { method: "DELETE", cache: "no-store" }).catch(
    () => {},
  );
  try {
    for (const k of Object.keys(localStorage))
      if (k.startsWith("np-") || k.startsWith("e4f-"))
        localStorage.removeItem(k);
    sessionStorage.clear();
  } catch {}
  if ("caches" in window) {
    const keys = await caches.keys();
    await Promise.all(keys.map((k) => caches.delete(k)));
  }
  if ("serviceWorker" in navigator) {
    const regs = await navigator.serviceWorker.getRegistrations();
    await Promise.all(regs.map((r) => r.unregister()));
  }
}
