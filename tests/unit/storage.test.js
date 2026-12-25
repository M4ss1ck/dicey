import { describe, expect, it } from "vitest";
import { formatFormula, parseFormula } from "../../src/domain/formula.js";
import {
  STORAGE_KEY,
  createSafeStorage,
  defaultState,
  loadState,
  parseState,
  saveState,
  serializeState,
} from "../../src/domain/storage.js";

function fakeStorage() {
  const map = new Map();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
    map,
  };
}

describe("createSafeStorage", () => {
  it("uses localStorage when available", () => {
    const backend = fakeStorage();
    const storage = createSafeStorage(() => backend);
    expect(storage).toBe(backend);
    expect(backend.map.has(`${STORAGE_KEY}.probe`)).toBe(false);
  });

  it("falls back to an in-memory store when access throws", () => {
    let count = 0;
    const storage = createSafeStorage(() => {
      count++;
      throw new Error("denied");
    });
    storage.setItem("a", "1");
    expect(storage.getItem("a")).toBe("1");
    expect(storage.getItem("missing")).toBeNull();
    expect(count).toBe(1);
  });
});

describe("parseState", () => {
  it("returns defaults when there is no saved object", () => {
    const state = defaultState();
    expect(formatFormula(state.formula)).toBe("1d20");
    expect(state.history).toEqual([]);
    expect(state.muted).toBe(false);
    expect(parseState(null)).toEqual(defaultState());
    expect(parseState("nope")).toEqual(defaultState());
  });

  it("migrates an old pool, sanitizing counts, sides, modifier, history and muted", () => {
    const state = parseState({
      pool: {
        4: 2,
        6: 99,
        8: -1,
        10: 0,
        12: 1.5,
        20: "3",
        100: 1,
        7: 2,
      },
      mod: 500,
      history: [
        { f: "1d20", r: 10, t: 1000, extra: true },
        { f: "", r: 1, t: 2 },
        { f: "1d6", r: "x", t: 2 },
        null,
      ],
      muted: true,
    });
    expect(formatFormula(state.formula)).toBe("2d4 + 12d6 + 1d100 + 99");
    expect(state.history).toEqual([{ f: "1d20", r: 10, t: 1000 }]);
    expect(state.muted).toBe(true);
  });

  it("keeps an explicitly empty pool and clamps the modifier low", () => {
    const state = parseState({ pool: {}, mod: -500, history: [] });
    expect(state.formula).toEqual({ terms: [], mod: -99, target: null });
  });

  it("restores a typed formula and ignores one it cannot read", () => {
    const typed = parseState({ formula: "2d20kh1 + 5 >= 15", mod: 5 });
    expect(formatFormula(typed.formula)).toBe("2d20kh1 + 5 >= 15");
    expect(parseState({ formula: "", mod: 4 }).formula).toEqual({
      terms: [],
      mod: 4,
      target: null,
    });
    expect(formatFormula(parseState({ formula: "1d7" }).formula)).toBe("1d20");
  });

  it("limits history to the most recent 30 entries", () => {
    const history = Array.from({ length: 45 }, (_, i) => ({
      f: `1d20`,
      r: i,
      t: i,
    }));
    const state = parseState({ history });
    expect(state.history).toHaveLength(30);
    expect(state.history[0].r).toBe(0);
    expect(state.history[29].r).toBe(29);
  });
});

describe("loadState / saveState", () => {
  it("round-trips state under dicey.v1", () => {
    const storage = fakeStorage();
    const original = {
      formula: parseFormula("2d6 + 1d100 - 3").formula,
      history: [{ f: "2d6 + 1d100 − 3", r: 10, t: 123 }],
      muted: true,
    };
    expect(saveState(storage, original)).toBe(true);
    expect(storage.map.has("maibuk.dice.v1")).toBe(false);
    const raw = JSON.parse(storage.map.get(STORAGE_KEY));
    expect(raw.formula).toBe("2d6 + 1d100 − 3");
    expect(loadState(storage)).toEqual(original);
  });

  it("survives corrupt JSON and storage failures", () => {
    const storage = fakeStorage();
    storage.setItem(STORAGE_KEY, "{not json");
    expect(loadState(storage)).toEqual(defaultState());

    const failing = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("quota");
      },
    };
    expect(loadState(failing)).toEqual(defaultState());
    expect(saveState(failing, defaultState())).toBe(false);
  });

  it("serializes with the expected shape", () => {
    const json = serializeState({
      formula: parseFormula("1d20 + 2").formula,
      history: [],
      muted: false,
    });
    expect(json).toBe('{"formula":"1d20 + 2","mod":2,"history":[],"muted":false}');
  });
});
