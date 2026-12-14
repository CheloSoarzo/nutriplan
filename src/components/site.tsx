// Encabezado y pie del sitio público (landing y «Nuestra ciencia»). Fase D.
// Usa el logo oficial sin cambios (components/logo.tsx) y los tokens de globals.css.
import Link from "next/link";
import { Logo } from "@/components/logo";

export const SITE_NAV = [
  { href: "/#como-funciona", label: "Cómo funciona" },
  { href: "/#funcionalidades", label: "Funcionalidades" },
  { href: "/#planes", label: "Planes" },
  { href: "/ciencia", label: "Ciencia" },
  { href: "/#preguntas", label: "Preguntas frecuentes" },
];

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-bg/90 pt-[env(safe-area-inset-top)] backdrop-blur">
      <a href="#contenido" className="sr-only z-[80] rounded-control bg-accent px-4 py-2 font-semibold text-accent-ink focus:not-sr-only focus:fixed focus:left-3 focus:top-3">
        Saltar al contenido
      </a>
      <div className="mx-auto flex h-16 max-w-[1200px] items-center gap-6 px-5 md:px-8">
        <Link href="/" aria-label="eat4fun beta, inicio" className="shrink-0">
          <Logo size={28} />
        </Link>
        <nav aria-label="Sitio" className="hidden flex-1 items-center justify-center gap-1 lg:flex">
          {SITE_NAV.map((n) => (
            <Link key={n.href} href={n.href} className="rounded-control px-3 py-2 text-[14px] font-medium text-ink-2 hover:bg-surface-2 hover:text-ink">
              {n.label}
            </Link>
          ))}
        </nav>
        <Link
          href="/hoy"
          className="ml-auto inline-flex h-11 shrink-0 items-center rounded-control bg-ink px-4 text-[14px] font-semibold text-bg hover:opacity-90 lg:ml-0"
        >
          Ir a la app
        </Link>
      </div>
      {/* Móvil y tablet: las secciones en una fila desplazable (sin menú oculto). */}
      <nav aria-label="Secciones" className="flex gap-1 overflow-x-auto px-3 pb-2 lg:hidden">
        {SITE_NAV.map((n) => (
          <Link key={n.href} href={n.href} className="shrink-0 rounded-full border border-line px-3 py-1.5 text-[13px] font-medium text-ink-2">
            {n.label}
          </Link>
        ))}
      </nav>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t border-line bg-surface">
      <div className="mx-auto grid max-w-[1200px] gap-6 px-5 py-10 text-[14px] text-ink-2 md:grid-cols-[1fr_auto] md:px-8">
        <div>
          <Logo size={24} />
          <p className="mt-3 font-semibold text-ink">Come. Disfruta. Evoluciona.</p>
          <p className="mt-2 max-w-md text-[13px] text-ink-3">
            eat4fun entrega orientación alimentaria general. No es un tratamiento ni reemplaza la atención de un nutricionista o un médico.
          </p>
        </div>
        <nav aria-label="Legal y ayuda" className="flex flex-wrap items-start gap-x-5 gap-y-2">
          <Link href="/ciencia" className="underline-offset-4 hover:underline">
            Nuestra ciencia
          </Link>
          <Link href="/privacidad" className="underline-offset-4 hover:underline">
            Privacidad
          </Link>
          <Link href="/terminos" className="underline-offset-4 hover:underline">
            Términos
          </Link>
          <Link href="/hoy" className="underline-offset-4 hover:underline">
            Ir a la app
          </Link>
        </nav>
      </div>
    </footer>
  );
}
