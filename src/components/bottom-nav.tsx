"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Activity,
  Camera,
  CalendarDays,
  Dumbbell,
  House,
  Mic,
  Plus,
  Ruler,
  ScanBarcode,
  Sparkles,
  TrendingUp,
  Type,
  UserRound,
  X,
} from "lucide-react";
import { cx } from "./ui";

const TABS = [
  { href: "/hoy", label: "Hoy", icon: House },
  { href: "/plan", label: "Plan", icon: CalendarDays },
  { href: "/progreso", label: "Progreso", icon: TrendingUp },
  { href: "/ajustes", label: "Perfil", icon: UserRound },
];

const QUICK = [
  { href: "/registro?modo=camara", label: "Foto del plato", icon: Camera, primary: true },
  { href: "/registro?modo=voz", label: "Voz", icon: Mic, demoOnly: true },
  { href: "/registro?modo=texto", label: "Texto", icon: Type },
  { href: "/registro?modo=codigo", label: "Código de barras", icon: ScanBarcode, demoOnly: true },
  { href: "/entrenamiento", label: "Entrenamiento", icon: Dumbbell },
  { href: "/progreso/inbody", label: "Bioimpedancia", icon: Activity },
  { href: "/medidas", label: "Medidas", icon: Ruler },
  { href: "/asistente", label: "Asistente", icon: Sparkles },
];

/** `demo`: muestra también voz y código de barras, que aún son simulados (solo desarrollo o presentaciones). */
export function BottomNav({ demo = false }: { demo?: boolean }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  const keyboard = useKeyboardOpen();
  const isActive = (href: string) => pathname === href || pathname.startsWith(href + "/");
  const left = TABS.slice(0, 2);
  const right = TABS.slice(2);

  return (
    <>
      {/* En Hoy el asistente ya está dentro del dashboard; en el resto de pantallas queda el botón flotante. */}
      {!keyboard && pathname !== "/asistente" && pathname !== "/hoy" && (
        <Link
          href="/asistente"
          aria-label="Abrir asistente"
          className="fixed bottom-[calc(env(safe-area-inset-bottom)+92px)] right-[max(calc(env(safe-area-inset-right)+16px),calc(50vw-224px+16px))] z-30 grid size-12 place-items-center rounded-full border border-line bg-surface text-ink shadow-lg shadow-black/10"
        >
          <Sparkles className="size-5" />
        </Link>
      )}

      {open && (
        <div className="fixed inset-0 z-40" role="dialog" aria-label="Registro rápido">
          <button aria-label="Cerrar" className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setOpen(false)} />
          <div className="rise absolute inset-x-0 bottom-0 mx-auto max-w-md rounded-t-[28px] border border-line bg-surface px-5 pb-[calc(env(safe-area-inset-bottom)+104px)] pt-3">
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-line" />
            <p className="mb-3 text-[13px] font-semibold uppercase tracking-[0.08em] text-ink-3">Registro rápido</p>
            <div className="grid grid-cols-4 gap-2.5">
              {QUICK.filter((q) => demo || !("demoOnly" in q)).map((q) => (
                <Link
                  key={q.href}
                  href={q.href}
                  className={cx(
                    "flex aspect-square flex-col items-center justify-center gap-1.5 rounded-3xl px-1 text-center text-[11px] font-semibold leading-tight",
                    q.primary ? "bg-accent text-accent-ink" : "bg-surface-2 text-ink",
                  )}
                >
                  <q.icon className="size-6" />
                  {q.label}
                </Link>
              ))}
            </div>
            <p className="mt-4 text-center text-[12px] text-ink-3">Mantén apretado el botón + para dictar por voz</p>
          </div>
        </div>
      )}

      <nav aria-label="Navegación principal" hidden={keyboard} className="fixed inset-x-0 bottom-0 z-50 mx-auto max-w-md border-t border-line bg-surface/90 pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] backdrop-blur-xl">
        <div className="grid grid-cols-5 items-center px-2 pt-1.5">
          {left.map((t) => (
            <TabLink key={t.href} {...t} active={isActive(t.href)} />
          ))}
          <div className="grid place-items-center">
            <QuickButton open={open} onToggle={() => setOpen((o) => !o)} />
          </div>
          {right.map((t) => (
            <TabLink key={t.href} {...t} active={isActive(t.href)} />
          ))}
        </div>
      </nav>
    </>
  );
}

function TabLink({ href, label, icon: Icon, active }: { href: string; label: string; icon: typeof House; active: boolean }) {
  return (
    <Link href={href} aria-current={active ? "page" : undefined} className={cx("flex min-h-12 flex-col items-center justify-center gap-0.5 py-1.5 text-[11px] font-medium", active ? "text-ink" : "text-ink-2")}>
      <Icon className={cx("size-[22px]", active && "stroke-[2.4]")} />
      {label}
    </Link>
  );
}

function QuickButton({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  // Toque: abre el abanico. Mantener apretado: va directo a dictar.
  let timer: ReturnType<typeof setTimeout> | undefined;
  let longPress = false;
  return (
    <button
      aria-label={open ? "Cerrar registro rápido" : "Registro rápido"}
      aria-expanded={open}
      onPointerDown={() => {
        longPress = false;
        timer = setTimeout(() => {
          longPress = true;
          window.location.href = "/registro?modo=voz&auto=1";
        }, 550);
      }}
      onPointerUp={() => clearTimeout(timer)}
      onPointerLeave={() => clearTimeout(timer)}
      onClick={() => {
        if (!longPress) onToggle();
      }}
      className="-mt-6 grid size-[60px] place-items-center rounded-full bg-accent text-accent-ink shadow-lg shadow-lime-500/25 transition active:scale-95"
    >
      {open ? <X className="size-7" /> : <Plus className="size-7 stroke-[2.6]" />}
    </button>
  );
}

/**
 * Teclado en pantalla abierto (corrección C2): hay un campo de texto con foco y la ventana visible se achicó (iOS
 * achica visualViewport; Android, la ventana). Así la barra y el botón flotante no tapan el campo ni el teclado.
 */
function useKeyboardOpen() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const vv = window.visualViewport;
    let max = vv?.height ?? window.innerHeight;
    const typing = () => {
      const el = document.activeElement as HTMLElement | null;
      if (!el) return false;
      if (el.tagName === "TEXTAREA" || el.isContentEditable) return true;
      return el.tagName === "INPUT" && !["checkbox", "radio", "range", "button", "submit", "file", "color"].includes((el as HTMLInputElement).type);
    };
    const check = () => {
      const h = vv?.height ?? window.innerHeight;
      if (!typing()) max = Math.max(max, h);
      setOpen(typing() && h < max * 0.75);
    };
    const later = () => setTimeout(check, 50);
    vv?.addEventListener("resize", check);
    window.addEventListener("resize", check);
    document.addEventListener("focusin", later);
    document.addEventListener("focusout", later);
    return () => {
      vv?.removeEventListener("resize", check);
      window.removeEventListener("resize", check);
      document.removeEventListener("focusin", later);
      document.removeEventListener("focusout", later);
    };
  }, []);
  return open;
}
