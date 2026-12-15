import { describe, expect, it } from "vitest";
import { buildPalette, palettesEqual } from "../../src/domain/palette.js";

const tokens = {
  bg: "rgb(255, 255, 255)",
  fg: "rgb(28, 25, 23)",
  line: "rgb(214, 211, 209)",
  accent: "rgb(59, 130, 246)",
  onAccent: "rgb(0, 0, 0)",
  danger: "rgb(239, 68, 68)",
};

describe("buildPalette", () => {
  it("maps theme tokens to base, max and min colorsets", () => {
    expect(buildPalette(tokens)).toEqual({
      base: {
        background: tokens.bg,
        foreground: tokens.fg,
        outline: tokens.line,
        edge: tokens.line,
        texture: "none",
      },
      max: {
        background: tokens.accent,
        foreground: tokens.onAccent,
        outline: tokens.onAccent,
        edge: tokens.accent,
        texture: "none",
      },
      min: {
        background: tokens.bg,
        foreground: tokens.danger,
        outline: tokens.danger,
        edge: tokens.danger,
        texture: "none",
      },
    });
  });

  it("compares palettes structurally", () => {
    const palette = buildPalette(tokens);
    expect(palettesEqual(palette, buildPalette(tokens))).toBe(true);
    expect(
      palettesEqual(palette, buildPalette({ ...tokens, accent: "rgb(1, 2, 3)" })),
    ).toBe(false);
    expect(palettesEqual(palette, palette)).toBe(true);
  });
});
