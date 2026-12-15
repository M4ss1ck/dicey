export const SIDES = [4, 6, 8, 10, 12, 20, 100];
export const MAX_PER_TYPE = 12;
export const MOD_MIN = -99;
export const MOD_MAX = 99;
export const HISTORY_LIMIT = 30;
export const DEFAULT_POOL = new Map([[20, 1]]);

export function clampModifier(value) {
  if (!Number.isFinite(value)) return 0;
  return Math.min(MOD_MAX, Math.max(MOD_MIN, Math.trunc(value)));
}

export function sortedPoolEntries(pool) {
  return [...pool.entries()]
    .filter(([sides, count]) => SIDES.includes(sides) && count > 0)
    .sort((a, b) => a[0] - b[0]);
}

export function formatModifierSuffix(mod) {
  if (!mod) return "";
  return ` ${mod > 0 ? "+" : "−"} ${Math.abs(mod)}`;
}

export function formatFormula(pool, mod) {
  const parts = sortedPoolEntries(pool).map(
    ([sides, count]) => `${count}d${sides}`,
  );
  if (!parts.length) return "";
  return parts.join(" + ") + formatModifierSuffix(mod);
}

export function formatModVal(mod) {
  return (mod >= 0 ? "+" : "−") + Math.abs(mod);
}

export function diceForPool(pool) {
  const dice = [];
  for (const [sides, count] of sortedPoolEntries(pool)) {
    for (let i = 0; i < count; i++) dice.push({ sides });
  }
  return dice;
}
