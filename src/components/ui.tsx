import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import type { Macros } from "@/core/nutrition";
import { formatNumber } from "@/core/nutrition";

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

export function Card({ children, className, ...rest }: { children: React.ReactNode; className?: string } & Omit<React.HTMLAttributes<HTMLDivElement>, "className" | "children"> & { "data-testid"?: string }) {
  // El padding por defecto solo se aplica si la tarjeta no define el suyo (p-0, px-3, py-3…).
  const c = className ?? "";
  const p = /(^|\s)p-/.test(c);
  return (
    <div {...rest} className={cx("rounded-card border border-line bg-surface", !p && !/(^|\s)px-/.test(c) && "px-4", !p && !/(^|\s)py-/.test(c) && "py-4", className)}>
      {children}
    </div>
  );
}

export function SectionTitle({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="mb-2 mt-6 flex items-center justify-between px-1">
      <h2 className="text-[13px] font-semibold uppercase tracking-[0.08em] text-ink-3">{children}</h2>
      {action}
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  back,
  right,
}: {
  title: string;
  subtitle?: string;
  back?: string;
  right?: React.ReactNode;
}) {
  return (
    // Móvil y tablet: encabezado fijo arriba. Escritorio: la barra superior de la app ya es fija; el título va en el flujo.
    <header className="sticky top-0 z-20 -mx-5 mb-2 bg-bg/85 px-5 pb-3 pt-[max(env(safe-area-inset-top),14px)] backdrop-blur-xl md:-mx-8 md:px-8 lg:static lg:mx-0 lg:mb-4 lg:bg-transparent lg:px-0 lg:pt-0 lg:backdrop-blur-none">
      <div className="flex items-center gap-2">
        {back && (
          <Link
            href={back}
            aria-label="Volver"
            className="-ml-3 grid size-11 place-items-center rounded-full text-ink-2 hover:bg-surface-2"
          >
            <ChevronLeft className="size-6" />
          </Link>
        )}
        <div className="min-w-0 flex-1">
          {subtitle && <p className="text-[13px] font-medium text-ink-3">{subtitle}</p>}
          <h1 className="truncate text-[26px] font-semibold leading-tight tracking-tight lg:text-title">{title}</h1>
        </div>
        {right}
      </div>
    </header>
  );
}

export function Button({
  children,
  variant = "primary",
  className,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "ghost" }) {
  return (
    <button
      {...rest}
      className={cx(
        "inline-flex h-12 items-center justify-center gap-2 rounded-control px-5 text-[15px] font-semibold transition duration-[var(--dur-fast)] ease-brand active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40",
        variant === "primary" && "bg-accent text-accent-ink",
        variant === "secondary" && "border border-line bg-surface text-ink",
        variant === "ghost" && "text-ink-2 hover:bg-surface-2",
        className,
      )}
    >
      {children}
    </button>
  );
}

export function LinkButton({
  href,
  children,
  variant = "primary",
  className,
}: {
  href: string;
  children: React.ReactNode;
  variant?: "primary" | "secondary";
  className?: string;
}) {
  return (
    <Link
      href={href}
      className={cx(
        "inline-flex h-12 items-center justify-center gap-2 rounded-control px-5 text-[15px] font-semibold transition duration-[var(--dur-fast)] ease-brand active:scale-[0.98]",
        variant === "primary" ? "bg-accent text-accent-ink" : "border border-line bg-surface text-ink",
        className,
      )}
    >
      {children}
    </Link>
  );
}

export function Chip({
  children,
  active,
  className,
  tone,
}: {
  children: React.ReactNode;
  active?: boolean;
  className?: string;
  tone?: "accent" | "muted" | "warn";
}) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-medium",
        active || tone === "accent" ? "bg-accent text-accent-ink" : "bg-surface-2 text-ink-2",
        tone === "warn" && "bg-warn-soft text-warn",
        className,
      )}
    >
      {children}
    </span>
  );
}

export function DemoBadge({ label = "Datos ficticios" }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-dashed border-line px-2 py-0.5 text-[11px] font-medium text-ink-3">
      {label}
    </span>
  );
}

const MACRO_META = [
  { key: "protein", label: "Proteína", color: "bg-protein" },
  { key: "carbs", label: "Carbohidratos", color: "bg-carbs" },
  { key: "fat", label: "Grasas", color: "bg-fat" },
] as const;

export function MacroBars({ value, target }: { value: Macros; target: Macros }) {
  return (
    <div className="grid grid-cols-3 gap-3">
      {MACRO_META.map((m) => {
        const pct = Math.min(100, (value[m.key] / target[m.key]) * 100);
        return (
          <div key={m.key}>
            <div className="flex items-baseline justify-between">
              <span className="text-[12px] text-ink-3">{m.label}</span>
            </div>
            <div className="tabular mt-0.5 text-[15px] font-semibold">
              {formatNumber(value[m.key])}
              <span className="text-[12px] font-normal text-ink-3"> / {formatNumber(target[m.key])} g</span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-2">
              <div className={cx("h-full rounded-full", m.color)} style={{ width: `${pct}%` }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function MacroInline({ m }: { m: Macros }) {
  return (
    <span className="tabular inline-flex items-center gap-2 text-[12px] text-ink-3">
      <span className="inline-flex items-center gap-1">
        <i className="size-1.5 rounded-full bg-protein" />P {formatNumber(m.protein)}
      </span>
      <span className="inline-flex items-center gap-1">
        <i className="size-1.5 rounded-full bg-carbs" />C {formatNumber(m.carbs)}
      </span>
      <span className="inline-flex items-center gap-1">
        <i className="size-1.5 rounded-full bg-fat" />G {formatNumber(m.fat)}
      </span>
    </span>
  );
}

export function Ring({ value, max, size = 148, stroke = 12, children }: { value: number; max: number; size?: number; stroke?: number; children?: React.ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.min(1, value / max);
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} className="fill-none stroke-surface-2" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct)}
          className="fill-none stroke-accent transition-[stroke-dashoffset] duration-700"
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  );
}

export function Segmented({ items, active }: { items: { href: string; label: string }[]; active: string }) {
  return (
    <div className="grid grid-flow-col rounded-2xl bg-surface-2 p-1">
      {items.map((i) => (
        <Link
          key={i.href}
          href={i.href}
          aria-current={active === i.href ? "page" : undefined}
          className={cx(
            "rounded-xl py-2 text-center text-[14px] font-semibold transition",
            active === i.href ? "bg-surface text-ink shadow-sm" : "text-ink-3",
          )}
        >
          {i.label}
        </Link>
      ))}
    </div>
  );
}

export function Toggle({ on }: { on: boolean }) {
  return (
    <span className={cx("relative inline-block h-7 w-12 shrink-0 rounded-full align-middle transition", on ? "bg-accent" : "bg-surface-2")}>
      <span className={cx("absolute top-0.5 size-6 rounded-full bg-white shadow transition-all", on ? "left-[22px]" : "left-0.5")} />
    </span>
  );
}

// ---------- Fase D: componentes del sistema visual ----------

/** Estado vacío útil: dice qué falta y ofrece la acción para empezar. Nunca muestra datos de ejemplo. */
export function EmptyState({ icon: Icon, title, text, action }: { icon?: React.ComponentType<{ className?: string }>; title: string; text?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-card border border-dashed border-line px-5 py-8 text-center">
      {Icon && (
        <span className="grid size-11 place-items-center rounded-full bg-surface-2 text-ink-2" aria-hidden>
          <Icon className="size-5" />
        </span>
      )}
      <p className="text-[15px] font-semibold">{title}</p>
      {text && <p className="max-w-sm text-caption text-ink-3">{text}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

/** Indicador numérico (panel de escritorio). `hint` explica de dónde sale el dato. */
export function StatTile({ label, value, unit, hint, className }: { label: string; value: React.ReactNode; unit?: string; hint?: string; className?: string }) {
  return (
    <div className={cx("rounded-card border border-line bg-surface px-4 py-4", className)}>
      <p className="text-caption text-ink-3">{label}</p>
      <p className="tabular mt-1 text-[24px] font-semibold leading-none tracking-tight">
        {value}
        {unit && <span className="ml-1 text-caption font-normal text-ink-3">{unit}</span>}
      </p>
      {hint && <p className="mt-1.5 text-micro text-ink-3">{hint}</p>}
    </div>
  );
}

/** Barra de avance con texto accesible (no depende solo del color). */
export function ProgressBar({ value, max, label, tone = "accent" }: { value: number; max: number; label: string; tone?: "accent" | "protein" | "carbs" | "fat" }) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  const color = { accent: "bg-accent", protein: "bg-protein", carbs: "bg-carbs", fat: "bg-fat" }[tone];
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={Math.round(max)} aria-valuenow={Math.round(value)} className="h-1.5 overflow-hidden rounded-full bg-surface-2">
      <div className={cx("h-full rounded-full transition-[width] duration-[var(--dur-slow)]", color)} style={{ width: `${pct}%` }} />
    </div>
  );
}

/** Marcador de carga (respeta «reducir movimiento» por la regla global). */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cx("animate-pulse rounded-control bg-surface-2", className)} />;
}
