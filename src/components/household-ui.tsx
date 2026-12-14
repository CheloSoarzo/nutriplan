"use client";

// Piezas de interfaz de «Comamos juntos» (fase C4).
import { useState } from "react";
import { cx } from "./ui";

export const CONSENT_TEXT =
  "Autorizo que eat4fun use, solo dentro del servidor, mis restricciones, alergias, preferencias y objetivos para calcular mis porciones en las comidas del grupo. Las demás personas no ven mi peso, mis objetivos, mi diario ni mi información de salud. Puedo revocarlo cuando quiera.";

export function ConsentBox({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex gap-3 rounded-xl bg-surface-2 p-3 text-[13px] text-ink-2">
      <input data-testid="grupo-consentimiento" type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-[var(--color-accent)]" />
      <span>
        {CONSENT_TEXT} <span className="text-ink-3">(Opcional: sin esto participas, pero no recibes porciones automáticas.)</span>
      </span>
    </label>
  );
}

/** Acción delicada en dos pasos, sin diálogos del navegador (que fallan en apps instaladas y no se leen bien). */
export function ConfirmButton({
  children,
  question,
  confirmLabel,
  onConfirm,
  className,
  disabled,
  testId,
  danger,
}: {
  children: React.ReactNode;
  question: string;
  confirmLabel: string;
  onConfirm: () => void;
  className?: string;
  disabled?: boolean;
  testId?: string;
  danger?: boolean;
}) {
  const [ask, setAsk] = useState(false);
  if (!ask)
    return (
      <button type="button" data-testid={testId} disabled={disabled} className={className} onClick={() => setAsk(true)}>
        {children}
      </button>
    );
  return (
    <div className="col-span-2 rounded-xl border border-line bg-surface-2 p-3 text-[13px]" role="group" aria-label={question}>
      <p>{question}</p>
      <div className="mt-2 flex gap-2">
        <button
          type="button"
          data-testid={testId ? `${testId}-si` : undefined}
          className={cx("h-11 flex-1 rounded-xl px-3 font-semibold", danger ? "bg-danger text-white" : "bg-accent text-accent-ink")}
          onClick={() => {
            setAsk(false);
            onConfirm();
          }}
        >
          {confirmLabel}
        </button>
        <button type="button" className="h-11 flex-1 rounded-xl border border-line bg-surface px-3 font-semibold" onClick={() => setAsk(false)}>
          Cancelar
        </button>
      </div>
    </div>
  );
}

export function Toggle({ on, title, sub, onClick, testId }: { on: boolean; title: string; sub: string; onClick: () => void; testId?: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} data-testid={testId} onClick={onClick} className="flex w-full items-start gap-3 rounded-xl px-1 py-2 text-left">
      <span className="min-w-0 flex-1">
        <span className="block text-[14px] font-semibold">{title}</span>
        <span className="block text-[12px] text-ink-3">{sub}</span>
      </span>
      <span className={cx("mt-0.5 inline-flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition", on ? "bg-accent" : "bg-surface-2 ring-1 ring-line")}>
        <span className={cx("size-6 rounded-full bg-white shadow transition", on && "translate-x-5")} />
      </span>
    </button>
  );
}
