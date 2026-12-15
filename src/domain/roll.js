import { diceForPool, formatFormula, formatModifierSuffix } from "./rules.js";
import { randomInt } from "./rng.js";

export function isMaxDie(sides, value) {
  return value === sides && sides > 2;
}

export function isMinDie(value) {
  return value === 1;
}

export function dieStyle(sides, value) {
  if (isMinDie(value)) return "min";
  if (isMaxDie(sides, value)) return "max";
  return "normal";
}

export function verdictFor(dice) {
  if (dice.length !== 1 || dice[0].sides !== 20) return null;
  if (dice[0].value === 20) return { label: "Natural 20", tone: "good" };
  if (dice[0].value === 1) return { label: "Natural 1", tone: "bad" };
  return null;
}

export function formatBreakdown(dice, mod, formula) {
  if (dice.length > 1 || mod) {
    return dice.map((die) => die.value).join(" + ") + formatModifierSuffix(mod);
  }
  return formula;
}

export function buildRollResult(dice, mod, pool) {
  const formula = formatFormula(pool, mod);
  const scored = dice.map(({ sides, value }) => ({
    sides,
    value,
    style: dieStyle(sides, value),
  }));
  const total = scored.reduce((sum, die) => sum + die.value, 0) + mod;
  return {
    formula,
    dice: scored,
    total,
    breakdown: formatBreakdown(scored, mod, formula),
    verdict: verdictFor(scored),
  };
}

export function rollPool(pool, mod, getRandomValues) {
  const dice = diceForPool(pool).map(({ sides }) => ({
    sides,
    value: randomInt(sides, getRandomValues),
  }));
  return buildRollResult(dice, mod, pool);
}
