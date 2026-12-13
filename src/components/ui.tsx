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
    <div {...rest} className={cx("rounded-3xl border border-line bg-surface", !p && !/(^|\s)px-/.test(c) && "px-4", !p && !/(^|\s)py-/.test(c) && "py-4", className)}>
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
    <header className="sticky top-0 z-20 -mx-5 mb-2 bg-bg/85 px-5 pb-3 pt-[max(env(safe-area-inset-top),14px)] backdrop-blur-xl">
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
          <h1 className="truncate text-[26px] font-semibold leading-tight tracking-tight">{title}</h1>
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
        "inline-flex h-12 items-center justify-center gap-2 rounded-2xl px-5 text-[15px] font-semibold transition active:scale-[0.98] disabled:opacity-40",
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
        "inline-flex h-12 items-center justify-center gap-2 rounded-2xl px-5 text-[15px] font-semibold transition active:scale-[0.98]",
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
        tone === "warn" && "bg-amber-500/15 text-amber-700 dark:text-amber-300",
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
      <svg width={size} height={size} className="-rotate-90">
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
