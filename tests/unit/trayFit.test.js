import { describe, expect, it } from "vitest";
import {
  DIE_FOOTPRINT,
  MIN_WORLD_SIDE,
  coverZoom,
  trayZoom,
  zoomToFit,
} from "../../src/domain/trayFit.js";

describe("trayZoom", () => {
  it("keeps the natural scale when a few dice fit a large tray", () => {
    expect(trayZoom(2, 1200, 600)).toBe(1);
  });

  it("zooms out for small trays and for large pools", () => {
    const zoom = trayZoom(1, 288, 110);
    expect(110 * zoom).toBeCloseTo(MIN_WORLD_SIDE);
    for (const [w, h] of [[288, 110], [343, 400], [1200, 600]]) {
      const z = trayZoom(96, w, h);
      expect(w * z * h * z).toBeGreaterThan(96 * DIE_FOOTPRINT ** 2 * 2);
    }
  });

  it("ignores a tray that has no size yet", () => {
    expect(trayZoom(4, 0, 0)).toBe(1);
  });
});

describe("coverZoom", () => {
  it("keeps the whole world visible after a rotation", () => {
    const world = { width: 400, height: 600 };
    const zoom = coverZoom(world, 600, 300);
    expect(600 * zoom).toBeGreaterThanOrEqual(400);
    expect(300 * zoom).toBeGreaterThanOrEqual(600);
  });
});

describe("zoomToFit", () => {
  it("backs off just enough for outlying points and never magnifies", () => {
    expect(zoomToFit([])).toBe(1);
    expect(zoomToFit([{ x: 0.2, y: -0.5 }])).toBe(1);
    const zoom = zoomToFit([{ x: 0.2, y: 0 }, { x: 0.5, y: -1.3 }]);
    expect(zoom * 1.3).toBeCloseTo(0.97);
  });
});
