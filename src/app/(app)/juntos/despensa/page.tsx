"use client";

// Despensa compartida (fase C4). Separada de la despensa personal: cada alimento es de una u otra. Nada se
// descuenta solo: alguien confirma cuánto se usó; nunca queda en negativo ni se descuenta dos veces. Se guarda
// quién hizo cada movimiento.
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Card, PageHeader, SectionTitle } from "@/components/ui";
import { Choice, ErrorNote, Saved } from "@/components/real-life";
import { getPantry, type PantryView } from "@/components/real-life-client";
import { addHhPantry, getHhPantry, HOUSEHOLD_CHANGED, moveHhPantry, shareHhPantry, type HhPantry } from "@/components/household-client";
import type { PantryRow } from "@/server/kitchen-data";

const REASON: Record<string, string> = { consumo: "usó", preparacion: "cocinó con", compra: "agregó", ajuste: "ajustó", descarte: "descartó" };
const unitText = (u: string) => (u === "unidad" ? "unid." : u);

export default function DespensaGrupo() {
  const [data, setData] = useState<HhPantry | null>(null);
  const [mine, setMine] = useState<PantryView[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [qty, setQty] = useState("");
  const [unit, setUnit] = useState<"g" | "ml" | "unidad">("g");
  const [used, setUsed] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    const [g, p] = await Promise.all([getHhPantry(), getPantry()]);
    if (g.ok) setData(g);
    else setError(g.error);
    if (p.ok) setMine(p.items.filter((i) => i.status === "disponible"));
  }, []);
  useEffect(() => {
    void load();
    window.addEventListener(HOUSEHOLD_CHANGED, load);
    return () => window.removeEventListener(HOUSEHOLD_CHANGED, load);
  }, [load]);

  const act = async (r: Promise<{ ok: boolean; error?: string; status?: number }>, ok?: string) => {
    setError(null);
    setMsg(null);
    const x = await r;
    if (!x.ok) {
      setError(x.status === 409 ? "Otra persona cambió este alimento. Revisa la cantidad actual." : (x as { error: string }).error);
      void load();
    } else if (ok) setMsg(ok);
  };

  if (!data) return <main><PageHeader title="Despensa compartida" back="/juntos" />{error ? <ErrorNote>{error}</ErrorNote> : <p className="text-[14px] text-ink-3">Cargando…</p>}</main>;
  const available = data.items.filter((i) => i.status === "disponible");
  const names = new Map(data.items.map((i) => [i.id, i.name]));

  return (
    <main>
      <PageHeader title="Despensa compartida" back="/juntos" />
      {!data.canEdit && <p className="rounded-2xl bg-surface-2 p-3 text-[13px]">Puedes verla, pero no tienes permiso para editarla.</p>}
      {error && <ErrorNote>{error}</ErrorNote>}
      {msg && <Saved>{msg}</Saved>}

      <Link href="/vida-real/en-casa?grupo=1" data-testid="cocinar-grupo" className="mt-2 flex h-11 items-center justify-center rounded-xl bg-accent text-[14px] font-semibold text-accent-ink">
        ¿Qué podemos cocinar con lo que tenemos?
      </Link>
      <SectionTitle>Lo que hay ({available.length})</SectionTitle>
      {available.length === 0 && <p className="rounded-2xl bg-surface-2 p-3 text-[14px] text-ink-2">La despensa del grupo está vacía.</p>}
      <div className="space-y-1.5">
        {available.map((p: PantryRow) => (
          <Card key={p.id} className="px-3 py-2" data-testid="item-despensa-grupo">
            <div className="flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-semibold">{p.name}</p>
                <p className="text-[12px] text-ink-3">
                  {p.quantity != null ? `${p.quantity} ${unitText(p.unit)}` : "Cantidad sin indicar"}
                  {p.expiresOn ? ` · vence ${p.expiresOn}` : ""}
                  {p.location ? ` · ${p.location}` : ""}
                </p>
              </div>
            </div>
            {data.canEdit && (
              <div className="mt-1 flex flex-wrap items-center gap-1">
                {p.quantity != null && (
                  <>
                    <input inputMode="decimal" aria-label={`Cantidad usada de ${p.name}`} value={used[p.id] ?? ""} onChange={(e) => setUsed({ ...used, [p.id]: e.target.value })} placeholder={`Usé (${unitText(p.unit)})`} className="h-11 w-28 rounded-xl border border-line bg-surface px-3 text-[14px]" />
                    <button
                      data-testid="despensa-grupo-usar"
                      disabled={!used[p.id]}
                      onClick={() => {
                        const amount = Number((used[p.id] ?? "").replace(",", "."));
                        setUsed({ ...used, [p.id]: "" });
                        void act(moveHhPantry(p.id, { reason: "consumo", amount, version: p.version }), "Movimiento guardado.");
                      }}
                      className="h-11 rounded-xl bg-surface-2 px-3 text-[13px] font-semibold disabled:opacity-40"
                    >
                      Confirmar
                    </button>
                  </>
                )}
                <button onClick={() => void act(moveHhPantry(p.id, { reason: "descarte", version: p.version }), "Descartado.")} className="h-11 rounded-xl bg-surface-2 px-3 text-[13px] font-semibold">
                  Descartar
                </button>
                <button onClick={() => void act(shareHhPantry(p.id, "personal"), "Pasó a tu despensa personal.")} className="h-11 rounded-xl px-2 text-[13px] font-semibold text-ink-2">
                  A mi despensa
                </button>
              </div>
            )}
          </Card>
        ))}
      </div>

      {data.canEdit && (
        <>
          <SectionTitle>Agregar</SectionTitle>
          <Card className="space-y-2 py-3">
            <input data-testid="despensa-grupo-nombre" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="Alimento" className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-[15px]" />
            <div className="flex gap-1">
              <input inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} placeholder="Cantidad" className="h-11 min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 text-[15px]" />
              {(["g", "ml", "unidad"] as const).map((u) => (
                <Choice key={u} on={unit === u} onClick={() => setUnit(u)}>
                  {unitText(u)}
                </Choice>
              ))}
            </div>
            <button
              data-testid="despensa-grupo-agregar"
              disabled={!name.trim()}
              onClick={() => {
                const q = qty ? Number(qty.replace(",", ".")) : null;
                setName("");
                setQty("");
                void act(addHhPantry({ name: name.trim(), quantity: q, unit }), "Agregado a la despensa del grupo.");
              }}
              className="h-11 w-full rounded-xl bg-accent text-[14px] font-semibold text-accent-ink disabled:opacity-40"
            >
              Agregar a la despensa del grupo
            </button>
          </Card>
          {mine.length > 0 && (
            <>
              <SectionTitle>Compartir desde mi despensa</SectionTitle>
              <div className="space-y-1">
                {mine.slice(0, 20).map((p) => (
                  <div key={p.id} className="flex items-center gap-2 rounded-xl bg-surface-2 px-3 text-[14px]">
                    <span className="min-w-0 flex-1 truncate">{p.name}</span>
                    <button onClick={() => void act(shareHhPantry(p.id, "grupo"), `${p.name} ahora es del grupo.`)} className="h-11 font-semibold text-accent-strong" data-testid="compartir-despensa">
                      Compartir
                    </button>
                  </div>
                ))}
              </div>
            </>
          )}
        </>
      )}

      {data.movements.length > 0 && (
        <>
          <SectionTitle>Movimientos</SectionTitle>
          <ul className="space-y-1 text-[13px] text-ink-2" data-testid="movimientos-despensa">
            {data.movements.slice(0, 20).map((m, i) => (
              <li key={i}>
                {m.by ?? "Alguien"} {REASON[m.reason] ?? m.reason} {names.get(m.itemId) ?? "un alimento"}
                {m.delta ? ` (${m.delta > 0 ? "+" : ""}${m.delta})` : ""} · {new Date(m.at).toLocaleString("es-CL", { dateStyle: "short", timeStyle: "short", hourCycle: "h23" })}
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="mt-3 px-1 text-[12px] text-ink-3">Tu despensa personal sigue siendo solo tuya. Lo que compartes aquí lo ven y usan las personas con permiso del grupo.</p>
    </main>
  );
}
