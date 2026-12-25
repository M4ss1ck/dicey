// How the 3D dice look: polished resin lit by a small photo studio. Only the
// appearance lives here; dice3d.js decides when these are applied.

import {
  BackSide,
  BufferAttribute,
  Color,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  Vector2,
  Vector3,
} from "three";

// How far the face normals lean outwards at the corners. Perfectly flat faces
// reflect a single tone; this slight crown gives them a moving sheen, like dice
// that were tumble polished. It must stay well under half the angle between two
// faces (d20: 41 degrees), because the engine reads the rolled face from these
// normals.
const FACE_CROWN = 0.13;

// How far numbered faces pull back from their edges to make room for rounding.
const EDGE_ROUNDING = 0.035;

const RESIN = {
  roughness: 0.55,
  metalness: 0,
  ior: 1.5,
  clearcoat: 0.6,
  clearcoatRoughness: 0.12,
};
// The bump map holds the numbers, so this is how deep they look engraved.
const ENGRAVING_DEPTH = 1.5;

// The tray is seen from +z. Softboxes sit off to the sides so a face pointing
// at the camera never mirrors one and hides its number.
const SOFTBOXES = [
  { position: [-6, 6, 7], size: [6, 6], intensity: 6 }, // key, same side as the spotlight
  { position: [9, -1, 5], size: [2.5, 9], intensity: 4 }, // rim strip
  { position: [-2, -9, 4], size: [9, 2], intensity: 2 }, // low fill
];
const CEILING = 0.45;
const FLOOR = 0.28;

// Prefiltered reflections of the studio. Dispose the returned target.
export function createStudioEnvironment(renderer) {
  const studio = new Scene();

  const room = new SphereGeometry(20, 32, 16);
  const { position } = room.attributes;
  const shades = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    const height = (position.getZ(i) / 20 + 1) / 2;
    shades.fill(FLOOR + (CEILING - FLOOR) * height, i * 3, i * 3 + 3);
  }
  room.setAttribute("color", new BufferAttribute(shades, 3));
  studio.add(
    new Mesh(room, new MeshBasicMaterial({ vertexColors: true, side: BackSide })),
  );

  for (const { position: at, size, intensity } of SOFTBOXES) {
    const softbox = new Mesh(
      new PlaneGeometry(...size),
      new MeshBasicMaterial({
        color: new Color().setScalar(intensity),
        side: DoubleSide,
      }),
    );
    softbox.position.set(...at);
    softbox.lookAt(0, 0, 0);
    studio.add(softbox);
  }

  const generator = new PMREMGenerator(renderer);
  const target = generator.fromScene(studio, 0.02);
  generator.dispose();
  studio.traverse((object) => {
    object.geometry?.dispose();
    object.material?.dispose();
  });
  return target;
}

function useColorTexture(texture, anisotropy) {
  if (!texture || texture.colorSpace === SRGBColorSpace) return texture;
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = anisotropy;
  texture.needsUpdate = true;
  return texture;
}

// Swaps the engine's flat Phong material for resin with the same artwork.
export function toResin(source, anisotropy = 1) {
  const resin = new MeshPhysicalMaterial({
    ...RESIN,
    map: useColorTexture(source.map, anisotropy),
    bumpMap: source.bumpMap,
    bumpScale: ENGRAVING_DEPTH,
  });
  source.dispose();
  return resin;
}

// Turns the engine's thin flat chamfers into round edges. Every chamfer corner
// is also a corner of exactly one numbered face, so pulling the numbered faces in
// widens the chamfers, and sharing the face's normal blends the light smoothly
// from one face to the next. Faces stay in their own planes, so dice still rest
// flat on the physics shape, which is left alone.
export function polishGeometry(geometry) {
  const { position, normal, uv } = geometry.attributes;
  const keyOf = (i) =>
    [position.getX(i), position.getY(i), position.getZ(i)]
      .map((n) => n.toFixed(3))
      .join();

  // Consecutive triangles with one material are one face.
  const corners = new Map();
  let face = null;
  for (const { start, count, materialIndex } of geometry.groups) {
    if (materialIndex === 0) continue;
    if (face?.materialIndex !== materialIndex) {
      face = {
        materialIndex,
        normal: new Vector3().fromBufferAttribute(normal, start),
        center: new Vector3(),
        uvCenter: new Vector2(),
        size: 0,
      };
    }
    for (let i = start; i < start + count; i++) {
      const key = keyOf(i);
      if (corners.has(key)) continue;
      corners.set(key, face);
      face.center.add(new Vector3().fromBufferAttribute(position, i));
      face.uvCenter.add(new Vector2().fromBufferAttribute(uv, i));
      face.size++;
    }
  }
  for (const { center, uvCenter, size } of new Set(corners.values())) {
    center.divideScalar(size);
    uvCenter.divideScalar(size);
  }

  const point = new Vector3();
  const facing = new Vector3();
  const texel = new Vector2();
  const facesOfVertices = Array.from({ length: position.count }, (_, i) =>
    corners.get(keyOf(i)),
  );
  const numbered = new Set(
    geometry.groups
      .filter(({ materialIndex }) => materialIndex !== 0)
      .flatMap(({ start, count }) =>
        Array.from({ length: count }, (_, i) => start + i),
      ),
  );
  facesOfVertices.forEach((own, i) => {
    if (!own) return;
    point.fromBufferAttribute(position, i);
    facing.copy(point).sub(own.center).setLength(FACE_CROWN);
    facing.add(own.normal).normalize();
    normal.setXYZ(i, ...facing);
    point.lerp(own.center, EDGE_ROUNDING);
    position.setXYZ(i, ...point);
    // Crop the artwork instead of shrinking it, so numbers keep their size.
    if (numbered.has(i)) {
      texel.fromBufferAttribute(uv, i).lerp(own.uvCenter, EDGE_ROUNDING);
      uv.setXY(i, ...texel);
    }
  });
  return geometry;
}
