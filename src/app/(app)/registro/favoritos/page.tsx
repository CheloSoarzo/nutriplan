"use client";
// Lo de siempre (fase C1): comidas habituales, alimentos favoritos y copiar las comidas de ayer. Nada se guarda en
// el diario desde aquí: cada opción abre la confirmación (fecha, momento y cantidades) con clave idempotente.
import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Copy, Heart, Loader2, Star, Trash2 } from "lucide-react";
import { Card, PageHeader, SectionTitle } from "@/components/ui";
import { listFavorites, removeFavorite, removeFavoriteFood, useDaySummary, type FavoriteView } from "@/components/diary-client";
import { useToday } from "@/components/use-today";
import { addDays } from "@/core/dates";
import { SLOT_LABEL, type Slot } from "@/core/meal-log";
import { formatNumber } from "@/core/nutrition";

export default function Page() {
  return (
    <Suspense>
      <Favoritos />
    </Suspense>
  );
}

function Favoritos() {
  const params = useSearchParams();
  const today = useToday();
  const date = params.get("fecha") ?? today;
  const momento = params.get("momento");
  const extra = `&fecha=${date}${momento ? `&momento=${momento}` : ""}`;
  const [favs, setFavs] = useState<FavoriteView[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const yesterday = addDays(date, -1);
  const { day } = useDaySummary(yesterday);

  const load = async () => {
    const r = await listFavorites();
    if (r.ok) setFavs(r.data.favorites);
    else setError(r.error);
  };
  useEffect(() => {
    void load();
  }, []);

  const meals = (favs ?? []).filter((f) => f.kind === "comida");
  const foods = (favs ?? []).filter((f) => f.kind === "alimento");

  return (
    <main>
      <PageHeader title="Lo de siempre" subtitle="Repite con pocos toques; siempre confirmas antes de guardar" back="/registro" />
      {error && <p className="text-[13px] text-danger" role="alert">{error}</p>}

      <SectionTitle>Comidas habituales</SectionTitle>
      {!favs ? (
        <p className="flex items-center gap-2 text-[13px] text-ink-3" role="status">
          <Loader2 className="size-4 animate-spin" /> Cargando…
        </p>
      ) : meals.length === 0 ? (
        <Card className="text-[13px] text-ink-3">
          Todavía no tienes comidas habituales. Después de guardar una comida, toca «Guardar como comida habitual» (por ejemplo, «dos huevos, una
          marraqueta y café»).
        </Card>
      ) : (
        <Card className="divide-y divide-line p-0" data-testid="comidas-habituales">
          {meals.map((f) => (
            <div key={f.id} className="flex items-center gap-2 px-4 py-3">
              <Heart className="size-4 shrink-0 text-accent-strong" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-semibold">{f.name}</p>
                <p className="text-[12px] text-ink-3">
                  {f.items?.length ?? 0} alimento{(f.items?.length ?? 0) === 1 ? "" : "s"}
                  {f.slot ? ` · ${SLOT_LABEL[f.slot as Slot]}` : ""}
                </p>
              </div>
              <Link href={`/registro/resultado?favorito=${f.id}${extra}`} className="inline-flex h-11 items-center rounded-xl bg-accent px-3 text-[13px] font-semibold text-accent-ink">
                Registrar
              </Link>
              <button
                aria-label={`Eliminar ${f.name}`}
                onClick={async () => {
                  const r = await removeFavorite(f.id);
                  if (r.ok) setFavs((l) => l!.filter((x) => x.id !== f.id));
                  else setError(r.error);
                }}
                className="grid size-11 place-items-center text-ink-3"
              >
                <Trash2 className="size-4" />
              </button>
            </div>
          ))}
        </Card>
      )}

      <SectionTitle>Comidas de ayer</SectionTitle>
      {!day ? (
        <p className="flex items-center gap-2 text-[13px] text-ink-3" role="status">
          <Loader2 className="size-4 animate-spin" /> Cargando…
        </p>
      ) : day.meals.length === 0 ? (
        <Card className="text-[13px] text-ink-3">No registraste comidas ayer.</Card>
      ) : (
        <Card className="divide-y divide-line p-0" data-testid="comidas-ayer">
          {day.meals.map((m) => (
            <div key={m.id} className="flex items-center gap-2 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-semibold">{SLOT_LABEL[m.slot]}</p>
                <p className="truncate text-[12px] text-ink-3">
                  {m.items.map((i) => i.name).join(", ")} · {formatNumber(Math.round(m.totals.kcal))} kcal
                </p>
              </div>
              <Link href={`/registro/resultado?copiar=${m.id}${extra}`} className="inline-flex h-11 items-center gap-1 rounded-xl border border-line px-3 text-[13px] font-semibold">
                <Copy className="size-4" /> Repetir
              </Link>
            </div>
          ))}
        </Card>
      )}

      <SectionTitle>Alimentos favoritos</SectionTitle>
      {favs && foods.length === 0 ? (
        <Card className="text-[13px] text-ink-3">Marca un alimento con la estrella al registrar y aparecerá primero en el buscador.</Card>
      ) : (
        <div className="flex flex-wrap gap-2" data-testid="alimentos-favoritos">
          {foods.map((f) => (
            <span key={f.id} className="inline-flex min-h-10 items-center gap-1 rounded-full border border-line bg-surface pl-3 text-[13px] font-medium">
              <Star className="size-3.5 fill-current text-accent-strong" />
              {f.name}
              <button
                aria-label={`Quitar ${f.name} de favoritos`}
                onClick={async () => {
                  const r = await removeFavoriteFood(f.foodRef!);
                  if (r.ok) setFavs((l) => l!.filter((x) => x.id !== f.id));
                }}
                className="grid size-10 place-items-center text-ink-3"
              >
                <Trash2 className="size-3.5" />
              </button>
            </span>
          ))}
        </div>
      )}
    </main>
  );
}
