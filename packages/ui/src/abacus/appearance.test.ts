import { describe, expect, it } from "vitest";
import { DEFAULTS, MAX_BLUR, MIN_DIM, readAppearance } from "./appearance.js";

describe("readAppearance", () => {
  it("is the default for nothing, nonsense, and choices that are gone", () => {
    for (const raw of [
      null,
      "",
      "null",
      "[]",
      "{",
      '{"palette":"sepia","size":"huge","dim":"x"}',
    ]) {
      expect(readAppearance(raw)).toEqual(DEFAULTS);
    }
  });

  it("keeps what was chosen, within bounds", () => {
    const chosen = readAppearance(
      '{"palette":"tokyo","font":"system","size":"large","wallpaper":"7","dim":3,"blur":900}',
    );
    expect(chosen).toEqual({
      ...DEFAULTS,
      palette: "tokyo",
      font: "system",
      size: "large",
      wallpaper: "7",
      dim: MIN_DIM,
      blur: MAX_BLUR,
    });
  });
});
