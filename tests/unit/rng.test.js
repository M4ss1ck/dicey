import { describe, expect, it } from "vitest";
import { randomInt } from "../../src/domain/rng.js";

function sequence(values) {
  let index = 0;
  return (buffer) => {
    buffer[0] = values[Math.min(index++, values.length - 1)];
  };
}

describe("randomInt", () => {
  it("maps uint32 values onto [1, n] with modulo", () => {
    expect(randomInt(6, sequence([0]))).toBe(1);
    expect(randomInt(6, sequence([5]))).toBe(6);
    expect(randomInt(20, sequence([19]))).toBe(20);
    expect(randomInt(100, sequence([99]))).toBe(100);
  });

  it("rejects values at or above the unbiased limit and retries", () => {
    // n = 6: limit = floor(2^32 / 6) * 6 = 4294967292
    expect(randomInt(6, sequence([4294967292, 0]))).toBe(1);
    // n = 10: limit = 4294967290
    expect(randomInt(10, sequence([4294967290, 9]))).toBe(10);
    // n = 4: limit = 2^32, so the maximum uint32 is accepted
    expect(randomInt(4, sequence([4294967295]))).toBe(4);
  });

  it("throws for invalid n", () => {
    expect(() => randomInt(0)).toThrow(RangeError);
    expect(() => randomInt(-2)).toThrow(RangeError);
    expect(() => randomInt(2.5)).toThrow(RangeError);
    expect(() => randomInt(2 ** 32 + 1)).toThrow(RangeError);
  });

  it("produces every face in a roughly even distribution with real crypto", () => {
    for (const n of [4, 6, 8, 10, 12, 20, 100]) {
      const samples = n * 200;
      const counts = new Array(n).fill(0);
      for (let i = 0; i < samples; i++) counts[randomInt(n) - 1]++;
      expect(Math.min(...counts)).toBeGreaterThan(200 * 0.7);
      expect(Math.max(...counts)).toBeLessThan(200 * 1.3);
    }
  });
});
