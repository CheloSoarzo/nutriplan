// Entrada única al Modo vida real (Hoy y Plan): una tarjeta, sin saturar la pantalla.
import Link from "next/link";
import { ArrowRight, LifeBuoy } from "lucide-react";

export function RealLifeEntry({ className = "" }: { className?: string }) {
  return (
    <Link
      href="/vida-real"
      data-testid="entrada-vida-real"
      className={`mt-3 flex items-center gap-3 rounded-3xl border border-line bg-surface px-4 py-3 ${className}`}
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-accent text-accent-ink">
        <LifeBuoy className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold">Modo vida real</span>
        <span className="block text-[13px] text-ink-3">¿Sin tiempo, comes afuera o cambió tu día? Adaptamos tu minuta.</span>
      </span>
      <ArrowRight className="size-4 shrink-0 text-ink-3" />
    </Link>
  );
}
