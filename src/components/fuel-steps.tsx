import type { FuelStep } from "@/core/sport-fuel";
import { cx } from "./ui";

const WHEN_LABEL: Record<FuelStep["when"], string> = { "día previo": "Día previo", antes: "Antes", durante: "Durante", después: "Después" };

/** Estrategia de alimentación de una sesión o competencia. */
export function FuelSteps({ steps, className }: { steps: FuelStep[]; className?: string }) {
  return (
    <ol className={cx("space-y-2", className)}>
      {steps.map((s) => (
        <li key={s.when + s.title} className="grid grid-cols-[72px_1fr] gap-2 text-[13px]">
          <span className="pt-0.5 text-[11px] font-semibold uppercase tracking-wide text-ink-3">{WHEN_LABEL[s.when]}</span>
          <span>
            <span className="block font-semibold">{s.title}</span>
            <span className="text-ink-2">{s.detail}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}
