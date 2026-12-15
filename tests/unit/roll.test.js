import { describe, expect, it } from "vitest";
import {
  diceForPool,
  formatFormula,
  formatModVal,
  formatModifierSuffix,
} from "../../src/domain/rules.js";
import {
  buildRollResult,
  dieStyle,
  formatBreakdown,
  isMaxDie,
  isMinDie,
  rollPool,
  verdictFor,
} from "../../src/domain/roll.js";

function sequence(values) {
  let index = 0;
  return (buffer) => {
    buffer[0] = values[Math.min(index++, values.length - 1)];
  };
}

describe("rules", () => {
  it("formats the canonical formula sorted from d4 to d100", () => {
    const pool = new Map([
      [20, 2],
      [6, 1],
      [100, 1],
      [4, 1],
    ]);
    expect(formatFormula(pool, 0)).toBe("1d4 + 1d6 + 2d20 + 1d100");
    expect(formatFormula(pool, 3)).toBe("1d4 + 1d6 + 2d20 + 1d100 + 3");
    expect(formatFormula(pool, -4)).toBe("1d4 + 1d6 + 2d20 + 1d100 − 4");
    expect(formatFormula(new Map(), 5)).toBe("");
  });

  it("formats modifier suffixes and display values", () => {
    expect(formatModifierSuffix(0)).toBe("");
    expect(formatModifierSuffix(2)).toBe(" + 2");
    expect(formatModifierSuffix(-2)).toBe(" − 2");
    expect(formatModVal(0)).toBe("+0");
    expect(formatModVal(7)).toBe("+7");
    expect(formatModVal(-7)).toBe("−7");
  });

  it("expands a pool into sorted pool dice", () => {
    const dice = diceForPool(
      new Map([
        [20, 2],
        [6, 1],
        [8, 0],
      ]),
    );
    expect(dice).toEqual([{ sides: 6 }, { sides: 20 }, { sides: 20 }]);
  });
});

describe("roll scoring", () => {
  it("classifies max and min dice", () => {
    expect(isMaxDie(20, 20)).toBe(true);
    expect(isMaxDie(4, 4)).toBe(true);
    expect(isMaxDie(2, 2)).toBe(false);
    expect(isMaxDie(20, 19)).toBe(false);
    expect(isMinDie(1)).toBe(true);
    expect(isMinDie(2)).toBe(false);
    expect(dieStyle(20, 20)).toBe("max");
    expect(dieStyle(6, 1)).toBe("min");
    expect(dieStyle(6, 3)).toBe("normal");
    expect(dieStyle(100, 100)).toBe("max");
    expect(dieStyle(100, 1)).toBe("min");
  });

  it("returns verdicts only for a lone d20", () => {
    expect(verdictFor([{ sides: 20, value: 20 }])).toEqual({
      label: "Natural 20",
      tone: "good",
    });
    expect(verdictFor([{ sides: 20, value: 1 }])).toEqual({
      label: "Natural 1",
      tone: "bad",
    });
    expect(verdictFor([{ sides: 20, value: 10 }])).toBeNull();
    expect(
      verdictFor([
        { sides: 20, value: 20 },
        { sides: 20, value: 20 },
      ]),
    ).toBeNull();
    expect(verdictFor([{ sides: 6, value: 1 }])).toBeNull();
  });

  it("formats the breakdown like the original app", () => {
    const pool = new Map([[20, 1]]);
    expect(formatBreakdown([{ sides: 20, value: 15 }], 0, "1d20")).toBe("1d20");
    expect(formatBreakdown([{ sides: 20, value: 15 }], 3, "1d20 + 3")).toBe(
      "15 + 3",
    );
    expect(formatBreakdown([{ sides: 20, value: 15 }], -3, "1d20 − 3")).toBe(
      "15 − 3",
    );
    expect(
      formatBreakdown(
        [
          { sides: 6, value: 6 },
          { sides: 6, value: 3 },
        ],
        -2,
        "2d6 − 2",
      ),
    ).toBe("6 + 3 − 2");
    expect(pool.size).toBe(1);
  });

  it("scores a natural 20 with a modifier", () => {
    const result = buildRollResult([{ sides: 20, value: 20 }], 3, new Map([[20, 1]]));
    expect(result).toEqual({
      formula: "1d20 + 3",
      dice: [{ sides: 20, value: 20, style: "max" }],
      total: 23,
      breakdown: "20 + 3",
      verdict: { label: "Natural 20", tone: "good" },
    });
  });

  it("scores multiple dice and modifier", () => {
    const result = buildRollResult(
      [
        { sides: 6, value: 6 },
        { sides: 6, value: 3 },
      ],
      -2,
      new Map([[6, 2]]),
    );
    expect(result.formula).toBe("2d6 − 2");
    expect(result.breakdown).toBe("6 + 3 − 2");
    expect(result.total).toBe(7);
    expect(result.verdict).toBeNull();
    expect(result.dice.map((die) => die.style)).toEqual(["max", "normal"]);
  });

  it("rolls a pool using the injected RNG source", () => {
    const result = rollPool(new Map([[6, 2]]), -2, sequence([5, 2]));
    expect(result.dice.map((die) => die.value)).toEqual([6, 3]);
    expect(result.total).toBe(7);
    expect(result.breakdown).toBe("6 + 3 − 2");
  });

  it("rolls a lone d20 natural 1 with the injected RNG source", () => {
    const result = rollPool(new Map([[20, 1]]), 0, sequence([0]));
    expect(result.dice).toEqual([{ sides: 20, value: 1, style: "min" }]);
    expect(result.total).toBe(1);
    expect(result.breakdown).toBe("1d20");
    expect(result.verdict).toEqual({ label: "Natural 1", tone: "bad" });
  });
});
