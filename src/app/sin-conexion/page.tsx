import type { Metadata } from "next";
import { Logo } from "@/components/logo";

export const metadata: Metadata = { title: "Sin conexión", robots: { index: false } };

// Página estática que el service worker muestra cuando no hay red. No contiene datos de la persona.
export default function SinConexion() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 px-6 text-center">
      <div className="mx-auto">
        <Logo size={30} />
      </div>
      <h1 className="text-title font-semibold">Sin conexión</h1>
      <p className="text-[15px] text-ink-2">
        eat4fun necesita internet para mostrar tu diario, tu minuta y tus documentos: tus datos se guardan en tu cuenta, no en este equipo.
        Cuando vuelvas a tener conexión, recarga la página.
      </p>
      <a href="/hoy" className="mx-auto inline-flex h-12 items-center rounded-control bg-accent px-5 text-[15px] font-semibold text-accent-ink">
        Reintentar
      </a>
    </main>
  );
}
