/* eslint-disable @next/next/no-img-element */
// Logo oficial de eat4fun (public/brand, fondo transparente). Versión clara y oscura según el tema.
// `size` es la altura en píxeles; el ancho sale de la proporción del logo (≈3,9:1).
// Fase E (rendimiento): se muestra una copia del mismo logo reducida a 480 px de ancho (nítida hasta 3× en los tamaños
// usados, ≤ 34 px de alto). Antes cada página descargaba los dos originales de 1200 px (≈330 KB) aunque uno esté oculto.
/** Identificación de la etapa: eat4fun está en beta (pedido de Chelo, 14/12/2026). */
export function BetaBadge({ decorative = false }: { decorative?: boolean }) {
  return (
    <span aria-hidden={decorative || undefined} className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-bold uppercase tracking-[0.08em] text-accent-ink" data-testid="beta" title="Versión beta: puede tener errores">
      Beta
    </span>
  );
}

export function Logo({ size = 28, beta = true }: { size?: number; beta?: boolean }) {
  const w = Math.round(size * 3.92);
  const style = { height: size, width: "auto" } as const;
  return (
    <span className="inline-flex items-center gap-2">
      <img src="/brand/eat4fun-logo-light-480.png" alt={beta ? "eat4fun beta" : "eat4fun"} height={size} width={w} style={style} className="dark:hidden" />
      <img src="/brand/eat4fun-logo-480.png" alt={beta ? "eat4fun beta" : "eat4fun"} height={size} width={w} style={style} className="hidden dark:block" />
      {beta && <BetaBadge decorative />}
    </span>
  );
}
