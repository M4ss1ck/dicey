import { describe, expect, it } from "vitest";
import { computeDiceSize } from "../../src/dice2d.js";

function gridFits(count, width, height, size) {
  const cols = Math.max(1, Math.floor((width + 8) / (size + 8)));
  return Math.ceil(count / cols) * (size + 8) - 8 <= height;
}

describe("computeDiceSize", () => {
  it("uses the largest size that fits and caps at 64px", () => {
    expect(computeDiceSize(1, 400, 500)).toBe(64);
    const size = computeDiceSize(6, 400, 500);
    expect(size).toBeLessThanOrEqual(64);
    expect(gridFits(6, 400, 500, size)).toBe(true);
  });

  it("shrinks below the original 22px minimum so a maximum 84-dice pool fits", () => {
    for (const [width, height] of [
      [400, 300],
      [360, 250],
      [250, 150],
    ]) {
      const size = computeDiceSize(84, width, height);
      expect(size).toBeGreaterThanOrEqual(12);
      expect(gridFits(84, width, height, size)).toBe(true);
    }
  });
});
