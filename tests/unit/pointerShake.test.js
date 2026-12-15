import { describe, expect, it } from "vitest";
import { createPointerShakeDetector } from "../../src/domain/pointerShake.js";

describe("createPointerShakeDetector", () => {
  it("fires on a rapid back-and-forth horizontal drag", () => {
    const detector = createPointerShakeDetector();
    detector.down(0, 0, 0);
    expect(detector.move(30, 0, 50)).toBe(false);
    expect(detector.move(0, 0, 120)).toBe(false);
    expect(detector.move(30, 0, 200)).toBe(true);
  });

  it("works on a vertical drag and diagonal legs", () => {
    const detector = createPointerShakeDetector();
    detector.down(0, 0, 0);
    expect(detector.move(0, -30, 50)).toBe(false);
    expect(detector.move(0, 0, 120)).toBe(false);
    expect(detector.move(0, -30, 200)).toBe(true);
  });

  it("does not fire for gentle wiggles or slow drags", () => {
    const small = createPointerShakeDetector();
    small.down(0, 0, 0);
    expect(small.move(10, 0, 20)).toBe(false);
    expect(small.move(0, 0, 40)).toBe(false);
    expect(small.move(10, 0, 60)).toBe(false);
    expect(small.move(0, 0, 80)).toBe(false);

    const slow = createPointerShakeDetector();
    slow.down(0, 0, 0);
    expect(slow.move(30, 0, 300)).toBe(false);
    expect(slow.move(0, 0, 600)).toBe(false);
    // Past the 650ms window: the gesture resets instead of firing.
    expect(slow.move(30, 0, 1000)).toBe(false);
    expect(slow.move(0, 0, 1100)).toBe(false);
    expect(slow.move(30, 0, 1200)).toBe(false);
  });

  it("ignores one-direction drags and fires at most once per gesture", () => {
    const detector = createPointerShakeDetector();
    detector.down(0, 0, 0);
    expect(detector.move(30, 0, 20)).toBe(false);
    expect(detector.move(60, 0, 40)).toBe(false);
    expect(detector.move(90, 0, 60)).toBe(false);
    expect(detector.move(0, 0, 100)).toBe(false);
    expect(detector.move(30, 0, 150)).toBe(true);
    expect(detector.move(0, 0, 180)).toBe(false);
    expect(detector.move(30, 0, 220)).toBe(false);
  });

  it("ignores moves outside a pointer gesture", () => {
    const detector = createPointerShakeDetector();
    expect(detector.move(30, 0, 0)).toBe(false);
    expect(detector.move(0, 0, 50)).toBe(false);
    expect(detector.move(30, 0, 100)).toBe(false);
    detector.down(0, 0, 200);
    detector.up();
    expect(detector.move(30, 0, 250)).toBe(false);
    expect(detector.move(0, 0, 300)).toBe(false);
  });
});
