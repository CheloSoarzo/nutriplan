"use client";

import { useRef, useState } from "react";
import {
  BookmarkCheck,
  Camera,
  Check,
  Info,
  Mic,
  MicOff,
  ShieldCheck,
} from "lucide-react";
import { resizePhoto } from "@/lib/photo-resize";
import { useDictation } from "@/lib/use-dictation";
import { useAssistant, type ChatMsg } from "./assistant-provider";
import { cx } from "./ui";

/** Botones para confirmar lo que propuso el asistente. Nada se cambia sin este toque. */
export function AssistantActions({
  msg,
  index,
}: {
  msg: ChatMsg;
  index: number;
}) {
  const { apply } = useAssistant();
  const actions = msg.reply?.actions ?? [];
  if (!actions.length) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {actions.map((a, j) => {
        // Registrar abre la confirmación editable; nunca se marca «Listo» desde aquí (lo confirma el servidor).
        const done = a.kind !== "logMeal" && a.kind !== "open" && msg.applied?.includes(j);
        return (
          <button
            key={a.label}
            disabled={done}
            onClick={() => apply(index, j)}
            className={cx(
              "inline-flex min-h-11 items-center gap-2 rounded-2xl px-4 text-left text-[14px] font-semibold",
              done ? "bg-surface-2 text-ink-3" : "bg-accent text-accent-ink",
            )}
          >
            {done ? (
              <>
                <Check className="size-4" /> Listo
              </>
            ) : (
              a.label
            )}
          </button>
        );
      })}
    </div>
  );
}

/** Origen de la respuesta, aviso si fue de respaldo y lo que quedó en la memoria. */
export function AssistantNotice({ msg }: { msg: ChatMsg }) {
  const r = msg.reply;
  if (!r) return null;
  const origin =
    r.mode === "respaldo"
      ? "Respaldo sin IA"
      : r.mode === "sistema"
        ? "Respuesta del sistema"
        : r.structured
          ? "IA · cifras del motor"
          : "IA";
  return (
    <div className="mt-1.5 space-y-1 text-[12px] text-ink-3">
      <p className="flex items-center gap-1.5" data-mode={r.mode}>
        <ShieldCheck className="size-3.5 shrink-0" /> {origin}
      </p>
      {r.notice && (
        <p className="flex items-start gap-1.5">
          <Info className="mt-0.5 size-3.5 shrink-0" /> {r.notice}
        </p>
      )}
      {r.remembered?.length > 0 && (
        <p className="flex items-start gap-1.5">
          <BookmarkCheck className="mt-0.5 size-3.5 shrink-0" /> Lo recordaré:{" "}
          {r.remembered.map((m) => m.text).join(", ")}. Puedes verlo o borrarlo
          en Perfil.
        </p>
      )}
    </div>
  );
}

export function TypingDots() {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-3xl border border-line bg-surface px-4 py-3"
      aria-label="El asistente está escribiendo"
    >
      {[0, 1, 2].map((d) => (
        <i
          key={d}
          className="size-1.5 animate-bounce rounded-full bg-ink-3"
          style={{ animationDelay: `${d * 120}ms` }}
        />
      ))}
    </span>
  );
}

/** Botones de foto y dictado del asistente. La foto se achica en el teléfono; el dictado usa la voz del dispositivo. */
export function ComposerExtras({
  disabled,
  onPhoto,
  onDictate,
}: {
  disabled?: boolean;
  onPhoto: (dataUrl: string) => void;
  onDictate: (text: string) => void;
}) {
  const file = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  const { supported, listening, toggle } = useDictation(onDictate);
  const btn =
    "grid size-11 shrink-0 place-items-center rounded-full text-ink-2 disabled:opacity-40";
  return (
    <>
      {supported && (
        <button
          type="button"
          onClick={toggle}
          disabled={disabled}
          aria-label={listening ? "Detener dictado" : "Dictar por voz"}
          aria-pressed={listening}
          className={cx(btn, listening && "bg-accent text-accent-ink")}
        >
          {listening ? (
            <MicOff className="size-5" />
          ) : (
            <Mic className="size-5" />
          )}
        </button>
      )}
      <button
        type="button"
        onClick={() => file.current?.click()}
        disabled={disabled || reading}
        aria-label="Enviar foto de comida"
        className={btn}
      >
        <Camera className="size-5" />
      </button>
      <input
        ref={file}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        data-testid="assistant-photo"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          setReading(true);
          try {
            onPhoto(await resizePhoto(f));
          } catch {
            // Archivo que no es imagen: se ignora.
          } finally {
            setReading(false);
          }
        }}
      />
    </>
  );
}
