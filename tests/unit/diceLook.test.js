import { DiceFactory } from "@iagows/3d-dice-ts";
import { MeshPhongMaterial, SRGBColorSpace, Texture, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { polishGeometry, toResin } from "../../src/diceLook.js";

const SHAPES = { d4: 4, d6: 6, d8: 8, d10: 10, d12: 12, d20: 20 };
const build = (shape) =>
  new DiceFactory({}).geometryBuilder.createGeometry(shape, 100);
const vector = (attribute, i) => new Vector3().fromBufferAttribute(attribute, i);
const keyOf = (v) => v.toArray().map((n) => n.toFixed(2)).join();

// The engine reads a die by comparing "up" with the first normal of each
// numbered triangle (DiceFactory getFaceValue).
function readFace(geometry, up) {
  let best = { angle: Infinity };
  for (const { start, materialIndex } of geometry.groups) {
    if (materialIndex === 0) continue;
    const angle = vector(geometry.attributes.normal, start).angleTo(up);
    if (angle < best.angle) best = { angle, materialIndex };
  }
  return best.materialIndex;
}

describe.each(Object.entries(SHAPES))("polishGeometry %s", (shape, sides) => {
  const flat = build(shape);
  const polished = polishGeometry(build(shape));
  const numbered = flat.groups.filter((g) => g.materialIndex !== 0);

  it("reads the same face as the engine's own geometry", () => {
    expect(new Set(numbered.map((g) => g.materialIndex)).size).toBe(sides);
    for (const { start, materialIndex } of numbered) {
      const up = vector(flat.attributes.normal, start);
      expect(readFace(polished, up)).toBe(materialIndex);
    }
  });

  it("keeps every numbered face in its own plane so dice rest flat", () => {
    for (const { start, count } of numbered) {
      const normal = vector(flat.attributes.normal, start);
      const height = vector(flat.attributes.position, start).dot(normal);
      for (let i = start; i < start + count; i++) {
        // d10 kites are very slightly bent in the engine's data.
        const drift = vector(polished.attributes.position, i).dot(normal) - height;
        expect(Math.abs(drift)).toBeLessThan(0.1);
      }
    }
  });

  it("shades across edges without a seam", () => {
    const { position, normal } = polished.attributes;
    const seen = new Map();
    for (let i = 0; i < position.count; i++) {
      const key = keyOf(vector(position, i));
      const own = vector(normal, i);
      expect(own.length()).toBeCloseTo(1, 4);
      if (seen.has(key)) expect(own.angleTo(seen.get(key))).toBeLessThan(0.01);
      seen.set(key, own);
    }
  });
});

describe("toResin", () => {
  it("keeps the artwork, reads it as sRGB and hides dice behind others", () => {
    const map = new Texture();
    const bumpMap = new Texture();
    const resin = toResin(
      new MeshPhongMaterial({ map, bumpMap, transparent: true, depthTest: false }),
      8,
    );
    expect(resin.map).toBe(map);
    expect(resin.bumpMap).toBe(bumpMap);
    expect(map.colorSpace).toBe(SRGBColorSpace);
    expect(map.anisotropy).toBe(8);
    expect(resin.depthTest).toBe(true);
    expect(resin.transparent).toBe(false);
  });
});
