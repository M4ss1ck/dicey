// Physical dice types in the order the 3D engine parses notation sets. Keeping
// this order deterministic is what aligns the forced `@` tokens and per-die
// colors with the tray dice the engine spawns.
export const PHYSICAL_TYPE_ORDER = ["d4", "d6", "d8", "d10", "d12", "d20", "d100"];

// Maps a logical d100 value (1-100) onto its percentile pair faces.
// - tensFace is 0 for 00, otherwise 10..90.
// - unitsFace is 0..9; the units d10 shows 0 for face 0.
// - tensToken is the forced-result token the engine normalizes onto the 00 face
//   (100 represents 00); unitsToken is 10 for the d10's 0 face, else 1..9.
export function percentilePair(value) {
  if (!Number.isInteger(value) || value < 1 || value > 100) {
    throw new RangeError(`percentilePair: value must be an integer 1-100, got ${value}`);
  }
  const tensFace = value === 100 ? 0 : Math.floor(value / 10) * 10;
  const unitsFace = value % 10;
  return {
    tensFace,
    unitsFace,
    tensToken: tensFace === 0 ? 100 : tensFace,
    unitsToken: unitsFace === 0 ? 10 : unitsFace,
  };
}

// Builds the engine's dice notation for a logical roll, forcing every physical
// die face to the already-decided RNG value.
export function buildRollNotation(dice) {
  const groups = new Map(PHYSICAL_TYPE_ORDER.map((type) => [type, []]));

  dice.forEach((die, logicalIndex) => {
    const { sides, value, style = "normal" } = die;
    if (sides === 100) {
      const pair = percentilePair(value);
      groups.get("d100").push({
        type: "d100",
        token: pair.tensToken,
        style,
        logicalIndex,
        role: "tens",
      });
      groups.get("d10").push({
        type: "d10",
        token: pair.unitsToken,
        style,
        logicalIndex,
        role: "units",
      });
      return;
    }

    const type = `d${sides}`;
    if (!groups.has(type)) groups.set(type, []);
    groups.get(type).push({ type, token: value, style, logicalIndex, role: "die" });
  });

  const entries = [];
  const parts = [];
  for (const [type, list] of groups) {
    if (!list.length) continue;
    entries.push(...list);
    parts.push(`${list.length}${type}`);
  }

  const tokens = entries.map((entry) => entry.token);
  const notation = tokens.length
    ? `${parts.join("+")}@${tokens.join(",")}`
    : "";

  return { notation, entries };
}

// Label-set index for a d4 that physically landed on `natural` but was forced
// to show `forced`. Matches the rotation the engine applies on a face swap.
export function d4LabelShift(natural, forced) {
  return (forced - natural + 4) % 4;
}

// One color entry per physical die, in the same order as `entries` and the
// engine's spawned diceList: null keeps the theme, max/min use inline colors.
export function colorsForEntries(entries, palette) {
  return entries.map((entry) => {
    if (entry.style === "max") return palette.max;
    if (entry.style === "min") return palette.min;
    return null;
  });
}

// Flattens the engine's result sets into one face per physical die, in engine
// spawn order.
export function flattenEngineFaces(engineResult) {
  const faces = [];
  for (const set of engineResult?.sets ?? []) {
    for (const roll of set.rolls ?? []) {
      faces.push({
        type: roll.type,
        value: Number(roll.value),
        label: roll.label,
        reason: roll.reason,
      });
    }
  }
  return faces;
}

// Verifies the engine really landed on the RNG-decided face for every physical
// die; a mismatch must never be shown as if it were the roll's Value.
export function assertEngineFaces(entries, engineResult) {
  const faces = flattenEngineFaces(engineResult);
  if (faces.length !== entries.length) {
    throw new Error(
      `3D dice face count mismatch: expected ${entries.length}, got ${faces.length}`,
    );
  }
  entries.forEach((entry, index) => {
    if (faces[index].value !== entry.token) {
      throw new Error(
        `3D die face mismatch for ${entry.type}: expected ${entry.token}, got ${faces[index].value}`,
      );
    }
  });
  return faces;
}
