const UINT32_RANGE = 0x100000000;

function cryptoFill(buffer) {
  globalThis.crypto.getRandomValues(buffer);
}

// Fair integer in [1, n] via rejection sampling, preserving the original app's
// exact uniform distribution for every n (including non powers of two).
export function randomInt(n, getRandomValues = cryptoFill) {
  if (!Number.isInteger(n) || n < 1 || n > UINT32_RANGE) {
    throw new RangeError(`randomInt: n must be an integer in [1, 2^32], got ${n}`);
  }
  const limit = Math.floor(UINT32_RANGE / n) * n;
  const buffer = new Uint32Array(1);
  do {
    getRandomValues(buffer);
  } while (buffer[0] >= limit);
  return (buffer[0] % n) + 1;
}
