import {
  EMPTY_FORMULA,
  formatFormula,
  parseFormula,
  plainTerm,
} from "./formula.js";
import { HISTORY_LIMIT, MAX_PER_TYPE, SIDES, clampModifier } from "./rules.js";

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
    formula: { ...EMPTY_FORMULA, terms: [plainTerm(20)] },
    history: [],
    muted: false,
  };
}

// Saves from before the typed Formula hold a die count per type instead.
function termsFromPool(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  return SIDES.flatMap((sides) => {
    const count = raw[sides];
    if (!Number.isInteger(count) || count < 1) return [];
    return [plainTerm(sides, Math.min(MAX_PER_TYPE, count))];
  });
}

function restoreFormula(raw) {
  const mod = typeof raw.mod === "number" ? clampModifier(raw.mod) : 0;
  if (typeof raw.formula === "string") {
    const { formula } = parseFormula(raw.formula);
    // The text of a Formula without dice is empty, so its Modifier is separate.
    if (formula) return formula.terms.length ? formula : { ...formula, mod };
  }
  const terms = termsFromPool(raw.pool) ?? defaultState().formula.terms;
  return { ...EMPTY_FORMULA, terms, mod };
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
  return {
    formula: restoreFormula(raw),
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
    formula: formatFormula(state.formula),
    mod: state.formula.mod,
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
