import { describe, expect, it } from "vitest";
import {
  EMPTY_FORMULA,
  addDie,
  clearDice,
  countDice,
  formatFormula,
  parseFormula,
  removeDie,
  stepModifier,
} from "../../src/domain/formula.js";
import { NOTATION_HELP } from "../../src/domain/notationHelp.js";
import { formatModVal, formatModifierSuffix } from "../../src/domain/rules.js";

const canonical = (text) => {
  const { formula, error } = parseFormula(text);
  return error ?? formatFormula(formula);
};

describe("parseFormula", () => {
  it.each([
    ["2d6+1d8", "2d6 + 1d8"],
    ["D20", "1d20"],
    ["d%", "1d100"],
    ["  2 d6  + 3 ", "2d6 + 3"],
    ["5 + 1d6 - 2", "1d6 + 3"],
    ["1d20 − 1d4", "1d20 − 1d4"],
    ["-1d4 + 10", "−1d4 + 10"],
    ["adv+5", "2d20kh1 + 5"],
    ["dis", "2d20kl1"],
    ["Advantage", "2d20kh1"],
    ["d20 disadvantage - 1", "2d20kl1 − 1"],
    ["1d20r1 adv", "2d20r1kh1"],
    ["2d20k", "2d20kh1"],
    ["4d6 kh3", "4d6kh3"],
    ["4d6dl1", "4d6dl1"],
    ["2d6ro<3", "2d6ro<3"],
    ["2d6r1", "2d6r1"],
    ["2d6r=1", "2d6r1"],
    ["2d6r≤2", "2d6r<=2"],
    ["1d20min10 + 7", "1d20min10 + 7"],
    ["4d6kh3!min2r1", "4d6r1min2!kh3"],
    ["4d6kh3r1min2", "4d6r1min2kh3"],
    ["1d20r1>=15", "1d20r1 >= 15"],
    ["1d20+5≥15", "1d20 + 5 >= 15"],
    ["1d20 < 9", "1d20 < 9"],
  ])("reads %s as %s", (text, expected) => {
    expect(canonical(text)).toBe(expected);
    // What we show must read back as the same Formula.
    expect(parseFormula(expected).formula).toEqual(parseFormula(text).formula);
  });

  it("treats blank text as an empty formula", () => {
    expect(parseFormula("  ")).toEqual({ formula: EMPTY_FORMULA, error: null });
  });

  it.each([
    ["2d", /Add the die size/],
    ["1d7", /There is no d7/],
    ["0d6", /at least one die/],
    ["13d6", /at most 12/],
    ["7d6 + 6d6kh1", /too many d6/],
    ["1d20 5", /Add \+ or − before "5"/],
    ["1d20 +", /after \+/],
    ["1d20 -", /after −/],
    ["1d20 + 5 adv", /right after the d20/],
    ["2d20 adv", /single d20/],
    ["d6 adv", /single d20/],
    ["4d6kh5", /Can't keep 5 of 4 dice/],
    ["4d6kh0", /Can't keep 0/],
    ["1d6dl1", /Can't drop 1 of 1 die/],
    ["4d6kh3dl1", /only one keep/],
    ["2d6r", /Say which faces/],
    ["2d6r7", /never happens/],
    ["2d6r<7", /forever/],
    ["2d6r1ro2", /only one reroll/],
    ["1d20min1", /2 to 20/],
    ["1d20min", /2 to 20/],
    ["1d6!!", /One !/],
    ["12d6!r1", /The tray fits 96/],
    ["1d20 >=", /number to compare/],
    ["1d20 >= 15 + 2", /Can't read "\+"/],
    ["5", /at least one die/],
    ["1d20 + 100", /between −99 and \+99/],
    ["2d6[fire]", /Can't read "\["/],
    ["hello", /Can't read "hello"/],
  ])("explains what is wrong with %s", (text, message) => {
    const { formula, error } = parseFormula(text);
    expect(formula).toBeNull();
    expect(error).toMatch(message);
  });

  it("allows a full plain pool", () => {
    const text = "12d4 + 12d6 + 12d8 + 12d10 + 12d12 + 12d20 + 12d100";
    expect(canonical(text)).toBe(text);
  });

  it("reads every example in the help panel", () => {
    const examples = NOTATION_HELP.flatMap(({ rows }) => rows.map((r) => r[2]));
    expect(examples.length).toBeGreaterThan(8);
    for (const example of examples) {
      expect(parseFormula(example).error, example).toBeNull();
    }
  });
});

describe("button edits", () => {
  const edit = (text, fn, ...args) =>
    formatFormula(fn(parseFormula(text).formula, ...args));

  it("adds plain dice in order and stops at 12 per type", () => {
    expect(edit("1d20", addDie, 6)).toBe("1d6 + 1d20");
    expect(edit("1d6 + 3", addDie, 6)).toBe("2d6 + 3");
    expect(edit("12d6", addDie, 6)).toBe("12d6");
    expect(edit("12d6kh3", addDie, 6)).toBe("12d6kh3");
    expect(edit("", addDie, 8)).toBe("1d8");
  });

  it("adds next to typed dice without touching them", () => {
    expect(edit("adv + 5 >= 15", addDie, 4)).toBe("2d20kh1 + 1d4 + 5 >= 15");
    expect(edit("adv", addDie, 20)).toBe("2d20kh1 + 1d20");
    expect(edit("1d20 - 1d4", addDie, 4)).toBe("1d4 + 1d20 − 1d4");
  });

  it("does not add dice the tray cannot fit", () => {
    expect(edit("12d6! + 12d8", addDie, 100)).toBe("12d6! + 12d8 + 1d100");
    expect(edit("12d6! + 12d8 + 6d100", addDie, 4)).toBe(
      "12d6! + 12d8 + 6d100",
    );
  });

  it("removes a plain die first, then a whole typed group", () => {
    expect(edit("2d6", removeDie, 6)).toBe("1d6");
    expect(edit("adv + 1d20", removeDie, 20)).toBe("2d20kh1");
    expect(edit("1d6 + adv", removeDie, 20)).toBe("1d6");
    expect(edit("1d6", removeDie, 20)).toBe("1d6");
  });

  it("steps and clamps the modifier", () => {
    expect(edit("1d6 - 1", stepModifier, 1)).toBe("1d6");
    expect(edit("1d6 + 99", stepModifier, 1)).toBe("1d6 + 99");
    expect(edit("1d6 - 99", stepModifier, -1)).toBe("1d6 − 99");
  });

  it("clears dice and target but keeps the modifier", () => {
    const cleared = clearDice(parseFormula("adv + 5 >= 15").formula);
    expect(cleared).toEqual({ terms: [], mod: 5, target: null });
    expect(formatFormula(cleared)).toBe("");
  });

  it("counts dice across groups", () => {
    const { formula } = parseFormula("adv + 1d20 - 1d4");
    expect(countDice(formula, 20)).toBe(3);
    expect(countDice(formula, 4)).toBe(1);
    expect(countDice(formula, 6)).toBe(0);
  });
});

it("formats modifier suffixes and display values", () => {
  expect(formatModifierSuffix(0)).toBe("");
  expect(formatModifierSuffix(2)).toBe(" + 2");
  expect(formatModifierSuffix(-2)).toBe(" − 2");
  expect(formatModVal(0)).toBe("+0");
  expect(formatModVal(7)).toBe("+7");
  expect(formatModVal(-7)).toBe("−7");
});
