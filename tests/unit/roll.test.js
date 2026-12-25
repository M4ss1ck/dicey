import { describe, expect, it } from "vitest";
import { parseFormula } from "../../src/domain/formula.js";
import {
  dieStyle,
  isMaxDie,
  isMinDie,
  rollFormula,
} from "../../src/domain/roll.js";

// Rolls the text with the given faces, in the order the dice are thrown.
function roll(text, faces) {
  let index = 0;
  const { formula, error } = parseFormula(text);
  if (error) throw new Error(error);
  const result = rollFormula(formula, (buffer) => {
    if (index >= faces.length) throw new Error("Rolled more dice than expected");
    buffer[0] = faces[index++] - 1;
  });
  expect(index, "dice rolled").toBe(faces.length);
  return result;
}

const shown = ({ breakdown }) =>
  breakdown.map(({ text, out }) => (out ? `[${text}]` : text)).join("");

describe("roll scoring", () => {
  it("classifies max and min dice", () => {
    expect(isMaxDie(20, 20)).toBe(true);
    expect(isMaxDie(4, 4)).toBe(true);
    expect(isMaxDie(2, 2)).toBe(false);
    expect(isMaxDie(20, 19)).toBe(false);
    expect(isMinDie(1)).toBe(true);
    expect(isMinDie(2)).toBe(false);
    expect(dieStyle(6, 3)).toBe("normal");
    expect(dieStyle(100, 100)).toBe("max");
    expect(dieStyle(100, 1)).toBe("min");
  });

  it("scores plain dice and a modifier", () => {
    expect(roll("2d6 - 2", [6, 3])).toEqual({
      formula: "2d6 − 2",
      dice: [
        { sides: 6, value: 6, style: "max" },
        { sides: 6, value: 3, style: "normal" },
      ],
      total: 7,
      breakdown: [{ text: "6" }, { text: " + 3" }, { text: " − 2" }],
      verdict: null,
      success: null,
    });
  });

  it("shows the formula as the breakdown of a lone die", () => {
    expect(shown(roll("1d20", [15]))).toBe("1d20");
    expect(shown(roll("1d20 + 3", [15]))).toBe("15 + 3");
  });

  it("keeps the right dice", () => {
    const adv = roll("adv + 5", [8, 15]);
    expect(adv.total).toBe(20);
    expect(shown(adv)).toBe("[8] 15 + 5");
    expect(adv.dice[0]).toMatchObject({ out: "dropped", style: "out" });
    expect(roll("dis", [8, 15]).total).toBe(8);
    expect(roll("4d6kh3", [1, 6, 1, 5]).total).toBe(12);
    expect(roll("4d6dl1", [2, 6, 1, 5]).total).toBe(13);
    expect(roll("4d6dh1", [2, 6, 1, 5]).total).toBe(8);
    expect(roll("4d6kl1", [2, 6, 1, 5]).total).toBe(1);
  });

  it("drops only one of two tied dice", () => {
    const { dice, total } = roll("adv", [12, 12]);
    expect(total).toBe(12);
    expect(dice.filter((die) => die.out)).toHaveLength(1);
  });

  it("subtracts dice", () => {
    const bane = roll("1d20 - 1d4 + 5", [10, 3]);
    expect(bane.total).toBe(12);
    expect(shown(bane)).toBe("10 − 3 + 5");
    expect(shown(roll("-1d4 + 10", [3]))).toBe("−3 + 10");
  });

  it("rerolls once, keeping even a bad second roll", () => {
    const result = roll("2d6ro<3", [1, 2, 5]);
    expect(result.total).toBe(7);
    expect(shown(result)).toBe("[1] 2 + 5");
    expect(result.dice[0].out).toBe("rerolled");
  });

  it("always ends on an allowed face when rerolling without limit", () => {
    // Two shown rerolls, then the 4th draw picks among faces 2 to 6.
    const result = roll("1d6r1", [1, 1, 1, 5]);
    expect(result.dice.map((die) => die.value)).toEqual([1, 1, 6]);
    expect(result.total).toBe(6);
  });

  it("raises low dice to the minimum", () => {
    const result = roll("1d20min10", [1]);
    expect(result.total).toBe(10);
    expect(shown(result)).toBe("1→10");
    expect(result.dice[0].style).toBe("normal");
    expect(result.verdict).toBeNull();
    expect(roll("1d20min10", [14]).total).toBe(14);
  });

  it("explodes on the highest face, up to 5 times", () => {
    expect(roll("1d6!", [6, 6, 2]).total).toBe(14);
    expect(roll("1d6!", [6, 6, 6, 6, 6, 6]).total).toBe(36);
  });

  it("keeps an exploding die together with its extra dice", () => {
    const result = roll("2d6!kh1", [5, 6, 3]);
    expect(result.total).toBe(9);
    expect(shown(result)).toBe("[5] 6 + 3");
  });

  it("checks the total against a target", () => {
    expect(roll("1d20 + 5 >= 15", [10]).success).toBe(true);
    expect(roll("1d20 + 5 >= 15", [9]).success).toBe(false);
    expect(roll("1d20 < 5", [5]).success).toBe(false);
  });
});

describe("verdict", () => {
  const verdict = (text, faces) => roll(text, faces).verdict?.label ?? null;

  it("judges the only d20 that counts", () => {
    expect(roll("1d20 + 3", [20]).verdict).toEqual({
      label: "Natural 20",
      tone: "good",
    });
    expect(roll("1d20", [1]).verdict).toEqual({ label: "Natural 1", tone: "bad" });
    expect(verdict("adv", [1, 20])).toBe("Natural 20");
    expect(verdict("adv", [1, 12])).toBeNull();
    expect(verdict("dis", [20, 1])).toBe("Natural 1");
    expect(verdict("1d20ro1", [1, 20])).toBe("Natural 20");
    expect(verdict("1d20!", [20, 4])).toBe("Natural 20");
  });

  it("stays silent for other dice", () => {
    expect(verdict("2d20", [20, 20])).toBeNull();
    expect(verdict("1d20 + 1d4", [20, 2])).toBeNull();
    expect(verdict("1d6", [1])).toBeNull();
    expect(verdict("10 - 1d20", [20])).toBeNull();
  });
});
