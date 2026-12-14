"use client";

// Estructura multiplataforma (fase D). Una sola app y una sola lógica: cambia solo la disposición.
// - Móvil (< 768 px): navegación inferior (bottom-nav.tsx), contenido a todo el ancho.
// - Tablet (768–1023 px): navegación inferior, contenido más ancho y grillas de 2 columnas donde ayuda.
// - Escritorio (≥ 1024 px): barra lateral (compacta hasta 1279 px), encabezado superior con selector
//   personal/grupo, asistente en panel lateral sin salir de la pantalla y área de trabajo amplia.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import {
  BookOpenCheck,
  CalendarDays,
  CalendarRange,
  ChefHat,
  FileText,
  House,
  NotebookPen,
  Plus,
  Settings,
  ShoppingBasket,
  Sparkles,
  Package,
  Sun,
  TrendingUp,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { Logo } from "./logo";
import { cx } from "./ui";
import { AssistantChat } from "@/app/(app)/asistente/chat";

type NavItem = { href: string; label: string; icon: typeof House; match?: RegExp };
export const DESKTOP_NAV: { title: string; items: NavItem[] }[] = [
  {
    title: "Tu día",
    items: [
      { href: "/hoy", label: "Resumen", icon: House },
      { href: "/diario", label: "Diario", icon: NotebookPen },
      { href: "/plan", label: "Mi minuta", icon: BookOpenCheck, match: /^\/plan($|\/(minutas|generar)(\/|$))/ },
      { href: "/plan/semana", label: "Calendario", icon: CalendarRange, match: /^\/plan\/(semana|calendario)/ },
      { href: "/progreso", label: "Progreso", icon: TrendingUp },
    ],
  },
  {
    title: "Vida real",
    items: [
      { href: "/vida-real", label: "Modo vida real", icon: Sun, match: /^\/vida-real(?!\/presupuesto)/ },
      { href: "/juntos", label: "Comamos juntos", icon: Users },
    ],
  },
  {
    title: "Cocina y compras",
    items: [
      { href: "/compras", label: "Compras", icon: ShoppingBasket },
      { href: "/despensa", label: "Despensa", icon: Package },
      { href: "/meal-prep", label: "Meal prep", icon: ChefHat },
      { href: "/vida-real/presupuesto", label: "Presupuesto", icon: Wallet },
      { href: "/documentos", label: "Documentos", icon: FileText, match: /^\/(documentos|plan\/descargar)/ },
    ],
  },
];

const AssistantPanelCtx = createContext<{ open: boolean; toggle: (v?: boolean) => void }>({ open: false, toggle: () => {} });
export const useAssistantPanel = () => useContext(AssistantPanelCtx);

const isActive = (path: string, it: NavItem) => (it.match ? it.match.test(path) : path === it.href || path.startsWith(`${it.href}/`));

export function AppShell({ children, inGroup, bottomNav }: { children: React.ReactNode; inGroup: boolean; bottomNav: React.ReactNode }) {
  const path = usePathname();
  const [panel, setPanel] = useState(false);
  const toggle = useCallback((v?: boolean) => setPanel((p) => (typeof v === "boolean" ? v : !p)), []);
  // Escape cierra el panel del asistente.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setPanel(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const groupView = path.startsWith("/juntos");

  return (
    <AssistantPanelCtx.Provider value={{ open: panel, toggle }}>
      <a href="#contenido" className="sr-only z-[80] rounded-control bg-accent px-4 py-2 font-semibold text-accent-ink focus:not-sr-only focus:fixed focus:left-3 focus:top-3">
        Saltar al contenido
      </a>
      <div className="lg:grid lg:min-h-dvh lg:grid-cols-[var(--sidebar-w-compact)_1fr] xl:grid-cols-[var(--sidebar-w)_1fr]">
        <Sidebar path={path} />
        <div className="min-w-0">
          <TopBar groupView={groupView} inGroup={inGroup} onAssistant={() => toggle()} panelOpen={panel} />
          {/* Único «main» de la app: las páginas dentro de (app) usan contenedores, no otro <main>. */}
          <main
            id="contenido"
            tabIndex={-1}
            className={cx(
              "px-[max(20px,env(safe-area-inset-left))] pb-[calc(env(safe-area-inset-bottom)+120px)] md:px-8 lg:px-10 lg:pb-16 lg:pt-6 focus:outline-none",
              panel && "lg:pr-[min(440px,40vw)]",
            )}
          >
            <div className="app-content">{children}</div>
          </main>
        </div>
      </div>
      <div className="lg:hidden" data-print="hide">
        {bottomNav}
      </div>
      {panel && path !== "/asistente" && <AssistantPanel onClose={() => setPanel(false)} />}
    </AssistantPanelCtx.Provider>
  );
}

function Sidebar({ path }: { path: string }) {
  return (
    <aside
      aria-label="Navegación"
      data-print="hide"
      className="sticky top-0 hidden h-dvh flex-col border-r border-line bg-surface lg:flex"
    >
      <div className="flex h-[var(--topbar-h)] items-center px-4 xl:px-5">
        <Link href="/hoy" aria-label="eat4fun beta, ir al resumen" className="hidden xl:inline-flex">
          <Logo size={26} />
        </Link>
        <Link href="/hoy" aria-label="eat4fun, ir al resumen" className="mx-auto grid size-10 place-items-center rounded-control bg-ink text-[15px] font-bold text-accent xl:hidden">
          e4
        </Link>
      </div>
      <div className="px-3 xl:px-4">
        <Link
          href="/registro"
          className="flex h-11 items-center justify-center gap-2 rounded-control bg-accent text-[14px] font-semibold text-accent-ink transition-transform duration-[var(--dur-fast)] active:scale-[0.98]"
          aria-label="Registrar comida"
        >
          <Plus className="size-5 stroke-[2.6]" />
          <span className="hidden xl:inline">Registrar comida</span>
        </Link>
      </div>
      <nav aria-label="Secciones" className="no-scrollbar mt-4 flex-1 overflow-y-auto px-3 pb-4 xl:px-4">
        {DESKTOP_NAV.map((g) => (
          <div key={g.title} className="mb-4">
            <p className="mb-1 hidden px-3 text-micro font-semibold uppercase tracking-[0.08em] text-ink-3 xl:block">{g.title}</p>
            <ul className="space-y-0.5">
              {g.items.map((it) => {
                const active = isActive(path, it);
                return (
                  <li key={it.href}>
                    <Link
                      href={it.href}
                      aria-current={active ? "page" : undefined}
                      title={it.label}
                      className={cx(
                        "flex h-11 items-center gap-3 rounded-control px-3 text-[14px] font-medium transition-colors duration-[var(--dur-fast)]",
                        active ? "bg-ink text-bg" : "text-ink-2 hover:bg-surface-2 hover:text-ink",
                      )}
                    >
                      <it.icon className={cx("size-5 shrink-0", active && "text-accent")} aria-hidden />
                      <span className="sr-only xl:not-sr-only">{it.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
      <div className="border-t border-line p-3 xl:px-4">
        <Link
          href="/ajustes"
          aria-current={path.startsWith("/ajustes") ? "page" : undefined}
          title="Ajustes"
          className={cx("flex h-11 items-center gap-3 rounded-control px-3 text-[14px] font-medium", path.startsWith("/ajustes") ? "bg-ink text-bg" : "text-ink-2 hover:bg-surface-2")}
        >
          <Settings className="size-5 shrink-0" aria-hidden />
          <span className="sr-only xl:not-sr-only">Ajustes</span>
        </Link>
      </div>
    </aside>
  );
}

function TopBar({ groupView, inGroup, onAssistant, panelOpen }: { groupView: boolean; inGroup: boolean; onAssistant: () => void; panelOpen: boolean }) {
  return (
    <header
      data-print="hide"
      className="sticky top-0 z-30 hidden h-[var(--topbar-h)] items-center gap-4 border-b border-line bg-bg/85 px-10 backdrop-blur-xl lg:flex"
    >
      <nav aria-label="Vista" className="inline-flex rounded-full border border-line bg-surface p-1 text-[13px] font-semibold">
        <Link href="/hoy" aria-current={!groupView ? "page" : undefined} className={cx("rounded-full px-4 py-1.5", !groupView ? "bg-ink text-bg" : "text-ink-2 hover:text-ink")}>
          Personal
        </Link>
        <Link
          href="/juntos"
          aria-current={groupView ? "page" : undefined}
          className={cx("rounded-full px-4 py-1.5", groupView ? "bg-ink text-bg" : "text-ink-2 hover:text-ink")}
          title={inGroup ? "Tu grupo" : "Aún no tienes grupo: crea uno o únete con una invitación"}
        >
          {inGroup ? "Grupo" : "Grupo (crear)"}
        </Link>
      </nav>
      <div className="flex-1" />
      <button
        type="button"
        onClick={onAssistant}
        aria-expanded={panelOpen}
        aria-controls="panel-asistente"
        className={cx("inline-flex h-10 items-center gap-2 rounded-full border px-4 text-[13px] font-semibold", panelOpen ? "border-ink bg-ink text-bg" : "border-line bg-surface text-ink hover:bg-surface-2")}
      >
        <Sparkles className="size-4" aria-hidden /> Asistente
      </button>
      <Link href="/plan/semana" className="inline-flex h-10 items-center gap-2 rounded-full border border-line bg-surface px-4 text-[13px] font-semibold hover:bg-surface-2">
        <CalendarDays className="size-4" aria-hidden /> Semana
      </Link>
      <Link href="/ajustes" aria-label="Perfil y ajustes" className="grid size-10 place-items-center rounded-full bg-surface-2 text-ink hover:bg-line">
        <Settings className="size-4" aria-hidden />
      </Link>
    </header>
  );
}

/** Asistente en panel lateral (escritorio): conversa sin salir de la pantalla actual. Misma conversación que /asistente. */
function AssistantPanel({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLInputElement>("input")?.focus();
  }, []);
  return (
    <aside
      id="panel-asistente"
      ref={ref}
      role="complementary"
      aria-label="Asistente"
      data-print="hide"
      className="fixed inset-y-0 right-0 z-[70] flex w-full flex-col border-l border-line bg-bg shadow-pop sm:w-[min(440px,100vw)] lg:w-[min(440px,40vw)]"
    >
      <div className="flex h-[var(--topbar-h)] shrink-0 items-center justify-between border-b border-line px-5">
        <p className="flex items-center gap-2 text-[15px] font-semibold">
          <Sparkles className="size-4 text-accent-strong" aria-hidden /> Asistente
        </p>
        <button type="button" onClick={onClose} aria-label="Cerrar asistente" className="grid size-10 place-items-center rounded-full hover:bg-surface-2">
          <X className="size-5" />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-5">
        <Suspense>
          <AssistantChat panel />
        </Suspense>
      </div>
    </aside>
  );
}
