import { describe, expect, it } from "vitest";
import { createShakeDetector, shakeMagnitude } from "../../src/domain/shake.js";

const accel = (x, y = 0, z = 0) => ({ acceleration: { x, y, z } });
const gravity = (x, y = 0, z = 0) => ({
  acceleration: null,
  accelerationIncludingGravity: { x, y, z },
});

describe("shakeMagnitude", () => {
  it("prefers gravity-removed acceleration", () => {
    expect(
      shakeMagnitude({
        acceleration: { x: 3, y: 4, z: 0 },
        accelerationIncludingGravity: { x: 100, y: 0, z: 0 },
      }),
    ).toBeCloseTo(5);
  });

  it("falls back to distance from 1g when acceleration is missing", () => {
    expect(shakeMagnitude(gravity(0, 0, 19.81))).toBeCloseTo(10, 5);
    expect(shakeMagnitude(gravity(0, 0, 9.81))).toBeCloseTo(0, 5);
  });

  it("returns null for invalid samples", () => {
    expect(shakeMagnitude(null)).toBeNull();
    expect(shakeMagnitude({ acceleration: { x: null, y: 0, z: 0 } })).toBeNull();
  });
});

describe("createShakeDetector", () => {
  it("fires after two strong jolts inside the window", () => {
    const detector = createShakeDetector();
    expect(detector.push(accel(15), 0)).toBe(false);
    expect(detector.push(accel(15), 100)).toBe(true);
  });

  it("ignores gentle motion and jolts closer than the peak gap", () => {
    const detector = createShakeDetector();
    expect(detector.push(accel(5), 0)).toBe(false);
    expect(detector.push(accel(15), 100)).toBe(false);
    expect(detector.push(accel(15), 110)).toBe(false);
    expect(detector.push(accel(15), 160)).toBe(true);
  });

  it("requires the jolts to fit inside the window", () => {
    const detector = createShakeDetector();
    expect(detector.push(accel(15), 0)).toBe(false);
    expect(detector.push(accel(15), 700)).toBe(false);
    expect(detector.push(accel(15), 900)).toBe(true);
  });

  it("enforces a cooldown between triggers and resets peaks", () => {
    const detector = createShakeDetector();
    expect(detector.push(accel(15), 0)).toBe(false);
    expect(detector.push(accel(15), 100)).toBe(true);
    expect(detector.push(accel(15), 200)).toBe(false);
    expect(detector.push(accel(15), 300)).toBe(false);
    expect(detector.push(accel(15), 1200)).toBe(false);
    expect(detector.push(accel(15), 1300)).toBe(true);

    detector.reset();
    expect(detector.push(accel(15), 2400)).toBe(false);
    expect(detector.push(accel(15), 2500)).toBe(true);
  });
});
