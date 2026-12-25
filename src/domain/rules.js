export const SIDES = [4, 6, 8, 10, 12, 20, 100];
export const MAX_PER_TYPE = 12;
export const MOD_MIN = -99;
export const MOD_MAX = 99;
export const HISTORY_LIMIT = 30;

// Extra dice one exploding die can add.
export const MAX_EXPLOSIONS = 5;
// Rejected faces an "always reroll" die shows before it is drawn directly from
// the allowed faces. The odds are the same; only the number of dice is bounded.
export const MAX_SHOWN_REROLLS = 2;
// Tray dice of a full plain Pool: 12 of each type, with two per d100.
export const MAX_TRAY_DICE = MAX_PER_TYPE * (SIDES.length + 1);

export function clampModifier(value) {
  if (!Number.isFinite(value)) return 0;
  return Math.min(MOD_MAX, Math.max(MOD_MIN, Math.trunc(value)));
}

export function formatModifierSuffix(mod) {
  if (!mod) return "";
  return ` ${mod > 0 ? "+" : "−"} ${Math.abs(mod)}`;
}

export function formatModVal(mod) {
  return (mod >= 0 ? "+" : "−") + Math.abs(mod);
}
