/* eslint-disable @next/next/no-img-element */
// Logo oficial de eat4fun (public/brand, fondo transparente). Versión clara y oscura según el tema.
// `size` es la altura en píxeles; el ancho sale de la proporción del logo (≈3,9:1).
export function Logo({ size = 28 }: { size?: number }) {
  const w = Math.round(size * 3.92);
  const style = { height: size, width: "auto" } as const;
  return (
    <span className="inline-flex">
      <img src="/brand/eat4fun-logo-light.png" alt="eat4fun" height={size} width={w} style={style} className="dark:hidden" />
      <img src="/brand/eat4fun-logo.png" alt="eat4fun" height={size} width={w} style={style} className="hidden dark:block" />
    </span>
  );
}
