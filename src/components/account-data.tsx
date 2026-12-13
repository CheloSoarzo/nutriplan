"use client";

import { useState } from "react";
import { ChevronRight, Download, Trash2 } from "lucide-react";
import { clearUserData } from "@/lib/clear-user-data";
import { cx } from "@/components/ui";

/**
 * Descargar los datos y eliminar la cuenta (P0-7). Disponible en Perfil y también en /cuenta, para que una
 * cuenta pausada o con la prueba vencida pueda ejercer sus derechos igual.
 */
export function AccountData({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ok = text.trim().toUpperCase() === "ELIMINAR";

  const remove = async () => {
    setError(null);
    setBusy(true);
    const r = await fetch("/api/account", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confirm: "ELIMINAR" }),
    }).catch(() => null);
    if (!r?.ok) {
      setBusy(false);
      return setError("No pudimos eliminar la cuenta. Inténtalo de nuevo o escríbenos a eat4funchile@gmail.com.");
    }
    // Solo después de que el servidor confirmó el borrado.
    await clearUserData();
    window.location.href = "/?cuenta=eliminada";
  };

  return (
    <div className={cx("divide-y divide-line", className)}>
      <a href="/api/account/export" download className="flex items-center gap-3 px-4 py-3">
        <Download className="size-[18px] text-ink-2" />
        <span className="flex-1">
          <span className="block text-[15px]">Descargar mis datos</span>
          <span className="block text-[12px] text-ink-3">Todo lo de tu cuenta en un archivo JSON</span>
        </span>
        <ChevronRight className="size-4 text-ink-3" />
      </a>
      <button onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center gap-3 px-4 py-3 text-left">
        <Trash2 className="size-[18px] text-danger" />
        <span className="flex-1">
          <span className="block text-[15px] text-danger">Eliminar mi cuenta</span>
          <span className="block text-[12px] text-ink-3">Borra tu cuenta y tus datos. No se puede deshacer.</span>
        </span>
        <ChevronRight className="size-4 text-ink-3" />
      </button>
      {open && (
        <div className="space-y-2 px-4 py-3">
          <p className="text-[13px] leading-snug text-ink-2">
            Se borran tu perfil, entrenamientos, medidas, memoria, conversaciones y autorizaciones, y se cierran tus sesiones. Los pagos quedan
            registrados sin tu nombre por obligaciones tributarias. Las copias de respaldo se eliminan al rotar (hasta 14 días). Si quieres,
            descarga tus datos antes. Escribe ELIMINAR para confirmar.
          </p>
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            aria-label="Escribe ELIMINAR para confirmar"
            autoComplete="off"
            className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-[15px]"
          />
          {error && (
            <p role="alert" className="text-[13px] text-danger">
              {error}
            </p>
          )}
          <button
            onClick={remove}
            disabled={!ok || busy}
            className="h-11 w-full rounded-xl bg-red-600 text-[14px] font-semibold text-white disabled:opacity-40"
          >
            {busy ? "Eliminando…" : "Eliminar definitivamente"}
          </button>
        </div>
      )}
    </div>
  );
}
