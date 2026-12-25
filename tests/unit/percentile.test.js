import { describe, expect, it } from "vitest";
import {
  assertEngineFaces,
  buildRollNotation,
  colorsForEntries,
  d4LabelShift,
  flattenEngineFaces,
  percentilePair,
} from "../../src/domain/percentile.js";

const palette = {
  base: { background: "base" },
  max: { background: "max" },
  min: { background: "min" },
};

describe("percentilePair", () => {
  it("maps values to tens and units faces with engine tokens", () => {
    expect(percentilePair(37)).toEqual({
      tensFace: 30,
      unitsFace: 7,
      tensToken: 30,
      unitsToken: 7,
    });
    expect(percentilePair(7)).toEqual({
      tensFace: 0,
      unitsFace: 7,
      tensToken: 100,
      unitsToken: 7,
    });
    expect(percentilePair(10)).toEqual({
      tensFace: 10,
      unitsFace: 0,
      tensToken: 10,
      unitsToken: 10,
    });
    expect(percentilePair(100)).toEqual({
      tensFace: 0,
      unitsFace: 0,
      tensToken: 100,
      unitsToken: 10,
    });
  });

  it("covers every value 1-100 uniquely and reconstructs the value", () => {
    const seen = new Set();
    for (let value = 1; value <= 100; value++) {
      const pair = percentilePair(value);
      const key = `${pair.tensFace}:${pair.unitsFace}`;
      expect(seen.has(key)).toBe(false);
      seen.add(key);
      const combined = pair.tensFace + pair.unitsFace;
      expect(combined === 0 ? 100 : combined).toBe(value);
    }
    expect(seen.size).toBe(100);
  });

  it("throws on out-of-range or non-integer values", () => {
    expect(() => percentilePair(0)).toThrow(RangeError);
    expect(() => percentilePair(101)).toThrow(RangeError);
    expect(() => percentilePair(3.5)).toThrow(RangeError);
  });
});

describe("buildRollNotation", () => {
  it("builds forced notation for standard dice", () => {
    const { notation, entries } = buildRollNotation([
      { sides: 20, value: 20, style: "max" },
      { sides: 6, value: 3 },
    ]);
    expect(notation).toBe("1d6+1d20@3,20");
    expect(entries.map((e) => [e.type, e.token, e.style, e.role])).toEqual([
      ["d6", 3, "normal", "die"],
      ["d20", 20, "max", "die"],
    ]);
  });

  it("emits percentile pairs in engine type order with aligned tokens", () => {
    expect(buildRollNotation([{ sides: 100, value: 37 }])).toEqual({
      notation: "1d10+1d100@7,30",
      entries: [
        {
          type: "d10",
          token: 7,
          style: "normal",
          logicalIndex: 0,
          role: "units",
        },
        {
          type: "d100",
          token: 30,
          style: "normal",
          logicalIndex: 0,
          role: "tens",
        },
      ],
    });
    expect(buildRollNotation([{ sides: 100, value: 100 }]).notation).toBe(
      "1d10+1d100@10,100",
    );
    expect(buildRollNotation([{ sides: 100, value: 7 }]).notation).toBe(
      "1d10+1d100@7,100",
    );
    expect(buildRollNotation([{ sides: 100, value: 70 }]).notation).toBe(
      "1d10+1d100@10,70",
    );
  });

  it("keeps regular d10 dice and percentile units aligned by type order", () => {
    const { notation, entries } = buildRollNotation([
      { sides: 10, value: 5, style: "min" },
      { sides: 100, value: 37, style: "max" },
    ]);
    expect(notation).toBe("2d10+1d100@5,7,30");
    expect(entries.map((e) => [e.type, e.token, e.style, e.logicalIndex])).toEqual([
      ["d10", 5, "min", 0],
      ["d10", 7, "max", 1],
      ["d100", 30, "max", 1],
    ]);
  });

  it("returns an empty notation for an empty roll", () => {
    expect(buildRollNotation([])).toEqual({ notation: "", entries: [] });
  });
});

describe("colorsForEntries", () => {
  it("maps max/min styles and leaves normal dice on the theme", () => {
    const { entries } = buildRollNotation([
      { sides: 6, value: 6, style: "max" },
      { sides: 8, value: 3, style: "normal" },
      { sides: 12, value: 1, style: "min" },
    ]);
    expect(colorsForEntries(entries, palette)).toEqual([
      palette.max,
      null,
      palette.min,
    ]);
  });
});

describe("d4LabelShift", () => {
  it("is zero when the d4 already landed on the forced face", () => {
    for (const face of [1, 2, 3, 4]) expect(d4LabelShift(face, face)).toBe(0);
  });

  it("wraps around when the forced face is lower than the natural one", () => {
    expect(d4LabelShift(1, 4)).toBe(3);
    expect(d4LabelShift(4, 1)).toBe(1);
    expect(d4LabelShift(3, 2)).toBe(3);
  });
});

describe("assertEngineFaces", () => {
  const engineResult = {
    notation: "1d10+1d20+1d100@7,20,30",
    sets: [
      { type: "d10", rolls: [{ type: "d10", value: 7, label: "7" }] },
      { type: "d20", rolls: [{ type: "d20", value: 20, label: "20" }] },
      { type: "d100", rolls: [{ type: "d100", value: 30, label: "30" }] },
    ],
  };

  it("flattens sets and rolls in spawn order", () => {
    expect(flattenEngineFaces(engineResult)).toEqual([
      { type: "d10", value: 7, label: "7", reason: undefined },
      { type: "d20", value: 20, label: "20", reason: undefined },
      { type: "d100", value: 30, label: "30", reason: undefined },
    ]);
    expect(flattenEngineFaces(null)).toEqual([]);
  });

  it("accepts faces that match the forced tokens", () => {
    const { entries } = buildRollNotation([
      { sides: 100, value: 37 },
      { sides: 20, value: 20 },
      { sides: 10, value: 7 },
    ]);
    // Entries order: d10 (regular 7), d10 (units 7), d20 (20), d100 (30).
    expect(entries.map((e) => e.token)).toEqual([7, 7, 20, 30]);
    const matching = {
      sets: [
        {
          type: "d10",
          rolls: [
            { type: "d10", value: 7, label: "7" },
            { type: "d10", value: 7, label: "7" },
          ],
        },
        { type: "d20", rolls: [{ type: "d20", value: 20, label: "20" }] },
        { type: "d100", rolls: [{ type: "d100", value: 30, label: "30" }] },
      ],
    };
    expect(assertEngineFaces(entries, matching)).toHaveLength(4);
  });

  it("throws on a face mismatch or wrong count", () => {
    const { entries } = buildRollNotation([{ sides: 20, value: 20 }]);
    expect(() =>
      assertEngineFaces(entries, {
        sets: [{ type: "d20", rolls: [{ type: "d20", value: 19, label: "19" }] }],
      }),
    ).toThrow(/face mismatch/);
    expect(() => assertEngineFaces(entries, { sets: [] })).toThrow(
      /face count mismatch/,
    );
  });
});
