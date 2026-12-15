// Pointer-shake detector: a rapid back-and-forth drag across the tray along
// either axis. A trigger needs at least `reversals` direction changes, each on
// a leg of at least `legMin` pixels, all inside `windowMs`, and it fires at most
// once per gesture.
export function createPointerShakeDetector({
  legMin = 26,
  reversals = 2,
  windowMs = 650,
} = {}) {
  let active = false;
  let fired = false;
  let gestureStart = 0;
  let anchor = { x: 0, y: 0 };
  let direction = 0;
  let turns = [];

  function resetGesture(x, y, now) {
    gestureStart = now;
    anchor = { x, y };
    direction = 0;
    turns = [];
  }

  return {
    down(x, y, now = Date.now()) {
      active = true;
      fired = false;
      resetGesture(x, y, now);
    },

    move(x, y, now = Date.now()) {
      if (!active || fired) return false;

      // Slow drags or long pauses start a fresh window instead of accumulating.
      if (now - gestureStart > windowMs) {
        resetGesture(x, y, now);
        return false;
      }

      const dx = x - anchor.x;
      const dy = y - anchor.y;
      if (Math.hypot(dx, dy) < legMin) return false;

      const sign = Math.abs(dx) >= Math.abs(dy) ? Math.sign(dx) : Math.sign(dy);
      if (sign === 0) return false;

      if (direction === 0) {
        direction = sign;
      } else if (sign !== direction) {
        direction = sign;
        turns.push(now);
        if (turns.length >= reversals) {
          fired = true;
          return true;
        }
      }
      anchor = { x, y };
      return false;
    },

    up() {
      active = false;
      anchor = { x: 0, y: 0 };
      direction = 0;
      turns = [];
    },
  };
}
