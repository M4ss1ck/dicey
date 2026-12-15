const EARTH_GRAVITY = 9.81;

function finite3(value) {
  return (
    value &&
    Number.isFinite(value.x) &&
    Number.isFinite(value.y) &&
    Number.isFinite(value.z)
  );
}

// Jolt magnitude in m/s². Prefers gravity-removed acceleration; falls back to
// the distance of accelerationIncludingGravity from 1g when unavailable.
export function shakeMagnitude(sample) {
  const acceleration = sample?.acceleration;
  if (finite3(acceleration)) {
    return Math.hypot(acceleration.x, acceleration.y, acceleration.z);
  }
  const gravity = sample?.accelerationIncludingGravity;
  if (finite3(gravity)) {
    return Math.abs(Math.hypot(gravity.x, gravity.y, gravity.z) - EARTH_GRAVITY);
  }
  return null;
}

// Stateful shake detector: requires several strong jolts inside a short window,
// spaced by a minimum gap, and enforces a cooldown between triggers.
export function createShakeDetector({
  threshold = 12,
  peaks = 2,
  windowMs = 600,
  peakGapMs = 50,
  cooldownMs = 1000,
} = {}) {
  let lastPeakAt = -Infinity;
  let peakTimes = [];
  let lastFiredAt = -Infinity;

  return {
    push(sample, now = Date.now()) {
      const magnitude = shakeMagnitude(sample);
      if (magnitude === null) return false;
      if (now - lastFiredAt < cooldownMs) return false;
      if (magnitude < threshold) return false;
      if (now - lastPeakAt < peakGapMs) return false;

      lastPeakAt = now;
      peakTimes = peakTimes.filter((time) => now - time <= windowMs);
      peakTimes.push(now);
      if (peakTimes.length >= peaks) {
        peakTimes = [];
        lastFiredAt = now;
        return true;
      }
      return false;
    },
    reset() {
      lastPeakAt = -Infinity;
      peakTimes = [];
    },
  };
}
