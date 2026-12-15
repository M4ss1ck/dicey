import {
  DEFAULT_POOL,
  HISTORY_LIMIT,
  MAX_PER_TYPE,
  SIDES,
  clampModifier,
} from "./rules.js";

export const STORAGE_KEY = "dicey.v1";

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, String(value));
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

// localStorage can throw on access (private mode, blocked storage). Probe it
// once and fall back to an in-memory store for this session, like the original.
export function createSafeStorage(getBackend = () => globalThis.localStorage) {
  try {
    const backend = getBackend();
    backend.setItem(`${STORAGE_KEY}.probe`, "1");
    backend.removeItem(`${STORAGE_KEY}.probe`);
    return backend;
  } catch {
    return memoryStorage();
  }
}

export function defaultState() {
  return {
    pool: new Map(DEFAULT_POOL),
    mod: 0,
    history: [],
    muted: false,
  };
}

function sanitizePool(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const pool = new Map();
  for (const [key, value] of Object.entries(raw)) {
    const sides = Number(key);
    if (!SIDES.includes(sides)) continue;
    if (!Number.isInteger(value)) continue;
    const count = Math.min(MAX_PER_TYPE, Math.max(0, value));
    if (count > 0) pool.set(sides, count);
  }
  return pool;
}

function sanitizeHistory(raw) {
  if (!Array.isArray(raw)) return [];
  const history = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    if (typeof entry.f !== "string" || !entry.f) continue;
    if (typeof entry.r !== "number" || !Number.isFinite(entry.r)) continue;
    if (typeof entry.t !== "number" || !Number.isFinite(entry.t)) continue;
    history.push({ f: entry.f, r: entry.r, t: entry.t });
    if (history.length >= HISTORY_LIMIT) break;
  }
  return history;
}

export function parseState(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return defaultState();
  }
  const pool = sanitizePool(raw.pool);
  const mod =
    typeof raw.mod === "number" && Number.isFinite(raw.mod)
      ? clampModifier(raw.mod)
      : 0;
  return {
    pool: pool ?? new Map(DEFAULT_POOL),
    mod,
    history: sanitizeHistory(raw.history),
    muted: raw.muted === true,
  };
}

export function loadState(storage) {
  let parsed;
  try {
    const raw = storage.getItem(STORAGE_KEY);
    parsed = raw ? JSON.parse(raw) : null;
  } catch {
    parsed = null;
  }
  return parseState(parsed);
}

export function serializeState(state) {
  return JSON.stringify({
    pool: Object.fromEntries(state.pool),
    mod: state.mod,
    history: state.history,
    muted: state.muted,
  });
}

export function saveState(storage, state) {
  try {
    storage.setItem(STORAGE_KEY, serializeState(state));
    return true;
  } catch {
    return false;
  }
}
