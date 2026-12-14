// Tokens de marca para TypeScript (gráficos SVG, PDF, manifest). La fuente de la interfaz es src/app/globals.css:
// si cambias un color aquí, cámbialo allá (src/design/tokens.test.ts verifica que coincidan).
export const BRAND = {
  name: "eat4fun",
  slogan: "Come. Disfruta. Evoluciona.",
  promise: "Tu vida no tiene que adaptarse a una dieta. Tu alimentación se adapta a tu vida.",
  closing: "Una cuenta. Una suscripción. Todos tus dispositivos.",
} as const;

export const COLORS = {
  light: { bg: "#f5f5f2", surface: "#ffffff", surface2: "#eeeee9", line: "#e2e2dc", ink: "#0d0f0e", ink2: "#474c48", ink3: "#575c55", accent: "#c4f235", accentInk: "#0d0f0e", accentStrong: "#3f6b0a", protein: "#3b82f6", carbs: "#f59e0b", fat: "#f43f5e", danger: "#b91c1c", ok: "#166534", warn: "#92400e" },
  dark: { bg: "#0a0b0a", surface: "#141614", surface2: "#1c1f1c", line: "#262a26", ink: "#f2f4f1", ink2: "#bfc5c0", ink3: "#9ba29c", accent: "#c4f235", accentInk: "#0d0f0e", accentStrong: "#c4f235", protein: "#60a5fa", carbs: "#fbbf24", fat: "#fb7185", danger: "#f87171", ok: "#4ade80", warn: "#fbbf24" },
} as const;

export const RADII = { control: 16, card: 24, sheet: 28 } as const;
export const BREAKPOINTS = { tablet: 768, desktop: 1024, wide: 1280 } as const;

/** Contraste WCAG 2.x entre dos colores #rrggbb. */
export function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
