// World units per die: footprint for packing, and the shortest tray side that
// still lets a thrown die tumble without filling the camera.
export const DIE_FOOTPRINT = 180;
export const MIN_WORLD_SIDE = 560;
const MAX_FILL = 0.4;

// How far to zoom out (1 = one world unit per CSS pixel) so `count` dice have
// room to land flat in a tray of `width` x `height` pixels.
export function trayZoom(count, width, height) {
  if (!(width > 0 && height > 0)) return 1;
  const diceArea = count * DIE_FOOTPRINT ** 2;
  return Math.max(
    1,
    MIN_WORLD_SIDE / Math.min(width, height),
    Math.sqrt(diceArea / (width * height * MAX_FILL)),
  );
}

// Zoom that keeps an existing world (dice and walls) visible in a tray that
// has changed size.
export function coverZoom(world, width, height) {
  return Math.max(world.width / width, world.height / height);
}

// Camera zoom (at most 1) that brings every point inside the view, given
// coordinates projected at zoom 1, where the view spans -1..1 on both axes.
const VIEW_LIMIT = 0.97;
export function zoomToFit(projectedPoints) {
  let extent = VIEW_LIMIT;
  for (const { x, y } of projectedPoints) {
    extent = Math.max(extent, Math.abs(x), Math.abs(y));
  }
  return VIEW_LIMIT / extent;
}
