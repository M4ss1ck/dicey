// Turns resolved CSS theme tokens into the three inline colorsets the 3D engine
// uses: the base theme, max dice (accent) and min/1 dice (danger numbers/edges).
export function buildPalette(tokens) {
  const { bg, fg, line, accent, onAccent, danger } = tokens;
  return {
    base: {
      background: bg,
      foreground: fg,
      // Distinct from the die body so the engine draws its 6/9 dot marker.
      outline: line,
      // One solid piece of resin; only min dice paint their edges.
      edge: bg,
      texture: "none",
    },
    max: {
      background: accent,
      foreground: onAccent,
      outline: onAccent,
      edge: accent,
      texture: "none",
    },
    min: {
      background: bg,
      foreground: danger,
      outline: danger,
      edge: danger,
      texture: "none",
    },
  };
}

export function palettesEqual(a, b) {
  if (a === b) return true;
  return JSON.stringify(a) === JSON.stringify(b);
}
