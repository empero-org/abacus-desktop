import { describe, expect, it } from "vitest";
import css from "./abacus.css?raw";
import { ABACUS, PALETTES, paletteCss, paletteFor, type PaletteSide } from "./palettes.js";

/** WCAG contrast of two `#rrggbb` colours. */
function contrast(a: string, b: string): number {
  const luminance = (color: string) => {
    const [r, g, b] = [1, 3, 5].map((at) => {
      const part = parseInt(color.slice(at, at + 2), 16) / 255;
      return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (high + 0.05) / (low + 0.05);
}

describe("palettes", () => {
  const sides = PALETTES.flatMap((palette): [string, PaletteSide][] => [
    [`${palette.label} dark`, palette.dark],
    [`${palette.label} light`, palette.light],
  ]);

  it.each(sides)("%s reads well on every surface", (_name, side) => {
    for (const surface of [side.background, side.sidebar, side.card, side.raised]) {
      for (const text of ["ink", "subtle", "subtlest", "accent"] as const) {
        expect(contrast(side[text], surface), `${text} on ${surface}`).toBeGreaterThan(4.5);
      }
    }
    expect(contrast(side.onAccent, side.accent)).toBeGreaterThan(4.5);
  });

  it("covers every colour abacus.css sets for a scheme, but the status ones", () => {
    const dark = css.slice(css.indexOf(".dark {"), css.indexOf("}", css.indexOf(".dark {")));
    const status = /^--color-(success|warning|destructive|diff)/;
    const set = [...dark.matchAll(/--color-[\w-]+(?=:)/g)]
      .map(([name]) => name)
      .filter((name) => !status.test(name));
    expect(set.length).toBeGreaterThan(30);
    const written = paletteCss(paletteFor("github"));
    for (const name of set) expect(written).toContain(`${name}:`);
  });

  it("leaves the default palette to the stylesheet", () => {
    expect(paletteCss(ABACUS)).toBe("");
    expect(paletteFor("gone")).toBe(ABACUS);
  });
});
