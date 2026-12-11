"use client";

import { useState } from "react";

export function PayButton({ label }: { label: string }) {
  const [state, setState] = useState<"idle" | "busy" | "error">("idle");
  return (
    <div className="mt-6">
      <button
        disabled={state === "busy"}
        onClick={async () => {
          setState("busy");
          const r = await fetch("/api/pagos/checkout", { method: "POST" });
          const j = r.ok ? await r.json() : null;
          if (j?.url) window.location.href = j.url;
          else setState("error");
        }}
        className="h-12 w-full rounded-full bg-accent text-[15px] font-semibold text-[#0d0f0e] disabled:opacity-60"
      >
        {state === "busy" ? "Abriendo Mercado Pago…" : label}
      </button>
      {state === "error" && (
        <p className="mt-2 text-[13px] text-danger" role="alert">
          No pude abrir Mercado Pago. Intenta de nuevo en un rato.
        </p>
      )}
    </div>
  );
}
