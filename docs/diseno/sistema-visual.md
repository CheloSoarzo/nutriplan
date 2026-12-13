# Sistema visual de eat4fun (fase D, 0.9.1)

Una sola fuente de verdad: **`src/app/globals.css`** (variables CSS y `@theme` de Tailwind 4). Para gráficos SVG,
PDF y manifest, **`src/design/tokens.ts`** repite los colores; `src/design/tokens.test.ts` comprueba que ambos
coincidan y que los textos cumplan contraste AA (≥ 4,5:1).

## Marca

- **Logo oficial sin cambios** (`public/brand/eat4fun-logo-light.png` para fondo claro y `eat4fun-logo.png` para
  oscuro, `components/logo.tsx`). No se crearon variantes.
- Eslogan: «Come. Disfruta. Evoluciona.»
- Propuesta: «Tu vida no tiene que adaptarse a una dieta. Tu alimentación se adapta a tu vida.»
- Idioma: español de Chile, tuteo, fechas dd-mm-aaaa o «13 dic», hora de 24 h, miles con punto ($12.990), decimales
  con coma (81,2 kg).

## Color

| Token | Claro | Oscuro | Uso |
| --- | --- | --- | --- |
| `bg` | #f5f5f2 | #0a0b0a | Fondo de página |
| `surface` / `surface-2` | #ffffff / #eeeee9 | #141614 / #1c1f1c | Tarjetas / controles |
| `line` | #e2e2dc | #262a26 | Bordes |
| `ink` / `ink-2` / `ink-3` | #0d0f0e / #474c48 / #575c55 | #f2f4f1 / #bfc5c0 / #9ba29c | Texto principal / secundario / terciario |
| `accent` | #c4f235 (verde lima) | #c4f235 | Acción principal (texto encima: `accent-ink` negro) |
| `accent-strong` | #3f6b0a | #c4f235 | Texto verde legible sobre fondo |
| `danger` / `ok` / `warn` | #b91c1c / #166534 / #92400e | #f87171 / #4ade80 / #fbbf24 | Estados |
| `protein` / `carbs` / `fat` | azul / ámbar / rosado | versiones claras | Solo macronutrientes |

Negro y blanco puros (`bg-black text-white`) solo en bloques de marca del sitio público (lima sobre negro = 16,1:1).
El progreso usa colores neutros: **nunca rojo para «castigar»** una cifra.

## Tipografía

Inter (licencia OFL, archivo local `src/app/fonts/inter-latin-wght.woff2`; los PDF usan Inter OTF de
`assets/fonts`). Escala: `text-display` 40, `text-title` 28, `text-heading` 20, `text-body` 15, `text-caption` 13,
`text-micro` 11 (px). Cifras con `tabular`.

## Forma, sombra y movimiento

Radios: `rounded-control` 16 px (botones, campos), `rounded-card` 24 px, `rounded-sheet` 28 px (hojas inferiores),
chips redondos. Sombras `shadow-card` y `shadow-pop`. Duraciones 120/200/320 ms con `--ease-brand`; con «reducir
movimiento» del sistema todas las animaciones se anulan.

## Disposición por dispositivo

| Ancho | Navegación | Contenido |
| --- | --- | --- |
| < 768 px (teléfono) | Barra inferior + botón de registro | Una columna, márgenes 20 px con zonas seguras |
| 768–1023 px (tablet) | Barra inferior más ancha | Grillas de 2 columnas donde ayuda |
| ≥ 1024 px (computador) | Barra lateral (76 px compacta hasta 1279, 248 px desde 1280) + barra superior de 64 px | `--content-narrow` 760 px o `--content-wide` 1280 px (`data-layout="wide"`) |

En computador no hay barra inferior; el asistente se abre como panel lateral (Escape lo cierra). Objetivos táctiles
de al menos 44 px (`--touch`).

## Componentes base (`src/components/ui.tsx`)

Card, Button, LinkButton, PageHeader, Chip, Segmented (con `aria-current`), Ring, EmptyState, StatTile, ProgressBar
(`role="progressbar"`), Skeleton. Íconos: lucide-react, trazo uniforme, `aria-hidden` cuando son decorativos.

## Accesibilidad

WCAG 2.2 AA como piso: contraste comprobado por prueba, foco visible, enlace «Saltar al contenido», un solo `main`
por página, estados con `aria-pressed`/`aria-checked`/`aria-current`, gráficos con tabla de datos alternativa.
Detalle en `docs/fase-d-calidad.md`.
