"use client";

// Hora en formato 24 h siempre (corrección C2): <input type="time"> muestra AM/PM según el idioma del teléfono.
// Dos selectores accesibles (hora 00–23 y minutos de 5 en 5) que entregan «HH:MM».
const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
const MINUTES = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, "0"));

export function TimeInput24({
  value,
  onChange,
  label,
  className = "",
  testId,
  allowEmpty = false,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
  className?: string;
  testId?: string;
  /** Permite «sin hora» (valor ""): por ejemplo, horarios habituales que la persona no completó. */
  allowEmpty?: boolean;
}) {
  const empty = !/^\d{2}:\d{2}$/.test(value);
  const [h, m] = empty ? (allowEmpty ? ["", ""] : ["12", "00"]) : value.split(":");
  const mm = m === "" ? "" : MINUTES.includes(m) ? m : String((Math.round(Number(m) / 5) * 5) % 60).padStart(2, "0");
  const sel = "h-11 rounded-xl border border-line bg-surface px-2 text-[15px] tabular text-ink";
  return (
    <span role="group" aria-label={label} data-testid={testId} className={`inline-flex items-center gap-1 ${className}`}>
      <select aria-label={`${label}: hora`} value={h} onChange={(e) => onChange(e.target.value ? `${e.target.value}:${mm || "00"}` : "")} className={sel}>
        {allowEmpty && <option value="">--</option>}
        {HOURS.map((x) => (
          <option key={x} value={x}>
            {x}
          </option>
        ))}
      </select>
      <span aria-hidden>:</span>
      <select aria-label={`${label}: minutos`} value={mm} disabled={h === ""} onChange={(e) => onChange(`${h}:${e.target.value}`)} className={sel}>
        {h === "" && <option value="">--</option>}
        {MINUTES.map((x) => (
          <option key={x} value={x}>
            {x}
          </option>
        ))}
      </select>
    </span>
  );
}
