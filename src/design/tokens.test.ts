// Sistema visual (fase D): los tokens de TS coinciden con globals.css y los pares de texto cumplen WCAG 2.2 AA.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { COLORS, contrast } from "./tokens";

const css = readFileSync(path.join(process.cwd(), "src/app/globals.css"), "utf8");
const block = (sel: string) => css.slice(css.indexOf(`${sel} {`), css.indexOf("}", css.indexOf(`${sel} {`)));
const VARS: Record<string, string> = { bg: "bg", surface: "surface", surface2: "surface-2", line: "line", ink: "ink", ink2: "ink-2", ink3: "ink-3", accent: "accent", accentInk: "accent-ink", accentStrong: "accent-strong", danger: "danger", ok: "ok", warn: "warn" };

describe("tokens visuales", () => {
  for (const mode of ["light", "dark"] as const)
    it(`${mode}: los valores de TS son los de globals.css`, () => {
      const b = block(mode === "light" ? ":root" : ".dark");
      for (const [k, v] of Object.entries(VARS)) {
        const m = new RegExp(`--${v}:\\s*(#[0-9a-f]{6})`, "i").exec(b);
        expect(m?.[1].toLowerCase(), `${mode} ${v}`).toBe(COLORS[mode][k as keyof (typeof COLORS)["light"]]);
      }
    });
  for (const mode of ["light", "dark"] as const)
    it(`${mode}: el texto cumple contraste AA (4,5:1) sobre fondo y superficies`, () => {
      const c = COLORS[mode];
      for (const fg of [c.ink, c.ink2, c.ink3, c.accentStrong, c.danger, c.ok, c.warn])
        for (const bg of [c.bg, c.surface, c.surface2]) expect(contrast(fg, bg), `${fg} sobre ${bg}`).toBeGreaterThanOrEqual(4.5);
      // Texto sobre el lima de marca (botón primario).
      expect(contrast(c.accentInk, c.accent)).toBeGreaterThanOrEqual(4.5);
    });
});
