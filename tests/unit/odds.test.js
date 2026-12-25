import { describe, expect, it, vi } from "vitest";
import { parseFormula } from "../../src/domain/formula.js";
import { formatOdds, formulaOdds } from "../../src/domain/odds.js";
import { rollFormula } from "../../src/domain/roll.js";

let path = [];
let depth = 0;
vi.mock("../../src/domain/rng.js", () => ({
  randomInt: (n) => {
    path[depth] ??= { n, value: 1 };
    return path[depth++].value;
  },
}));

// Walks every possible sequence of die results through the real roller.
function enumerate(formula) {
  const result = { min: Infinity, max: -Infinity, average: 0, chance: 0 };
  let sum = 0;
  path = [];
  do {
    depth = 0;
    const { total, success } = rollFormula(formula);
    const p = path.reduce((product, { n }) => product / n, 1);
    sum += p;
    result.min = Math.min(result.min, total);
    result.max = Math.max(result.max, total);
    result.average += p * total;
    if (success) result.chance += p;
    while (path.length && path.at(-1).value === path.at(-1).n) path.pop();
    if (path.length) path.at(-1).value++;
  } while (path.length);
  expect(sum).toBeCloseTo(1, 9);
  return result;
}

const odds = (text) => formulaOdds(parseFormula(text).formula);

describe("formulaOdds", () => {
  it.each([
    "2d6 + 3 >= 10",
    "adv + 5 >= 15",
    "dis - 1d4 >= 8",
    "4d6kh3 >= 13",
    "4d6dl1 >= 13",
    "3d6dh1 < 5",
    "4d4kl2 <= 3",
    "2d6ro<3 > 7",
    "2d6r1 >= 9",
    "1d6r<5 >= 6",
    "1d20min10 + 7 >= 18",
    "1d4! >= 5",
    "2d4!kh1 >= 6",
    "1d4!r1 >= 6",
    "2d4!ro1min2dl1 >= 5",
    "1d4min4! >= 6",
    "2d4kh1 - 1d6! + 2 >= 1",
  ])("matches every possible roll of %s", (text) => {
    const { formula } = parseFormula(text);
    const actual = formulaOdds(formula);
    const expected = enumerate(formula);
    expect(actual.min).toBe(expected.min);
    expect(actual.max).toBe(expected.max);
    expect(actual.average).toBeCloseTo(expected.average, 9);
    expect(actual.chance).toBeCloseTo(expected.chance, 9);
  });

  it("has no chance without a target", () => {
    expect(odds("1d20").chance).toBeNull();
  });

  it("stays exact when success is certain or impossible", () => {
    expect(odds("12d6 >= 12").chance).toBe(1);
    expect(odds("12d6 > 72").chance).toBe(0);
  });

  it("handles the largest formulas", () => {
    const { min, max, average } = odds(
      "12d4 + 12d6 + 12d8 + 12d10 + 12d12 + 12d20 + 12d100",
    );
    expect([min, max]).toEqual([84, 1920]);
    expect(average).toBeCloseTo(1002, 6);
    expect(odds("8d100!kh4").max).toBe(2400);
  });
});

describe("formatOdds", () => {
  it.each([
    ["1d20 + 5", "min 6 · avg 15.5 · max 25"],
    ["adv", "min 1 · avg 13.8 · max 20"],
    ["1d4 - 5", "min −4 · avg −2.5 · max −1"],
    ["1d20 + 5 >= 15", "min 6 · avg 15.5 · max 25 · 55% success"],
    ["2d6 >= 7", "min 2 · avg 7 · max 12 · 58.3% success"],
    ["8d6 >= 48", "min 8 · avg 28 · max 48 · <0.1% success"],
    ["8d6 > 8", "min 8 · avg 28 · max 48 · >99.9% success"],
    ["1d20 > 20", "min 1 · avg 10.5 · max 20 · 0% success"],
  ])("describes %s", (text, expected) => {
    expect(formatOdds(odds(text))).toBe(expected);
  });
});
