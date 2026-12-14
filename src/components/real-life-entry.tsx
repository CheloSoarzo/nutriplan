// Entrada única al Modo vida real (Hoy y Plan): una línea, sin saturar la pantalla.
import Link from "next/link";
import { ChevronRight, LifeBuoy } from "lucide-react";

export function RealLifeEntry({ className = "" }: { className?: string }) {
  return (
    <Link
      href="/vida-real"
      data-testid="entrada-vida-real"
      className={`mt-3 flex h-11 items-center gap-2 rounded-2xl bg-surface-2 px-3 text-[13px] ${className}`}
    >
      <LifeBuoy className="size-4 shrink-0 text-accent-strong" aria-hidden />
      <span className="min-w-0 flex-1 truncate">
        <span className="font-semibold">Modo vida real</span>
        <span className="text-ink-3"> · ¿cambió tu día?</span>
      </span>
      <ChevronRight className="size-4 shrink-0 text-ink-3" />
    </Link>
  );
}
