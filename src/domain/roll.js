import { allowedFaces, compare, formatFormula, keepRule } from "./formula.js";
import { randomInt } from "./rng.js";
import { MAX_EXPLOSIONS, MAX_SHOWN_REROLLS } from "./rules.js";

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

// Every die thrown is recorded as { sides, value, style }, where value is the
// face it shows. These are added only when they apply:
//   out: "rerolled" | "dropped"   it does not count toward the Total
//   counts: number                raised by min, so it counts for this instead
//   exploded: true                thrown because the die before it exploded
//   negative: true                subtracted from the Total
export function countedValue(die) {
  if (die.out) return 0;
  return (die.negative ? -1 : 1) * (die.counts ?? die.value);
}

// One die of a term, with the dice its rerolls and explosions add.
function rollChain(term, getRandomValues) {
  const { sides, reroll, min, explode } = term;
  const thrown = [];
  let value = 0;

  const throwOne = () => {
    let face = randomInt(sides, getRandomValues);
    if (!reroll) return face;
    const limit = reroll.once ? 1 : MAX_SHOWN_REROLLS;
    for (let i = 0; i < limit && compare(face, reroll); i++) {
      thrown.push({ sides, value: face, out: "rerolled" });
      face = randomInt(sides, getRandomValues);
    }
    if (!reroll.once && compare(face, reroll)) {
      // Drawing from the allowed faces has the same odds as rerolling forever.
      const allowed = allowedFaces(term);
      face = allowed[randomInt(allowed.length, getRandomValues) - 1];
    }
    return face;
  };

  for (let i = 0; i <= (explode ? MAX_EXPLOSIONS : 0); i++) {
    const face = throwOne();
    const die = { sides, value: face };
    if (min && face < min) die.counts = min;
    if (i) die.exploded = true;
    thrown.push(die);
    value += die.counts ?? face;
    if (face !== sides) break;
  }
  return { thrown, value };
}

function rollTerm(term, getRandomValues) {
  const chains = Array.from({ length: term.count }, () =>
    rollChain(term, getRandomValues),
  );
  const { n, highest } = keepRule(term);
  const ranked = [...chains].sort((a, b) =>
    highest ? b.value - a.value : a.value - b.value,
  );
  for (const { thrown } of ranked.slice(n)) {
    for (const die of thrown) die.out ??= "dropped";
  }
  return chains.flatMap(({ thrown }) =>
    term.sign < 0 ? thrown.map((die) => ({ ...die, negative: true })) : thrown,
  );
}

function styleFor(die) {
  if (die.out) return "out";
  return die.counts ? "normal" : dieStyle(die.sides, die.value);
}

export function verdictFor(dice) {
  const counted = dice.filter((die) => !die.out && !die.exploded);
  if (counted.length !== 1) return null;
  const [die] = counted;
  if (die.sides !== 20 || die.negative || die.counts) return null;
  if (die.value === 20) return { label: "Natural 20", tone: "good" };
  if (die.value === 1) return { label: "Natural 1", tone: "bad" };
  return null;
}

// The Breakdown as pieces of text; `out` marks dice that do not count.
export function breakdownParts(dice, mod, formula) {
  if (dice.length === 1 && !mod && !dice[0].counts) return [{ text: formula }];
  const parts = [];
  let counted = 0;
  const signed = (text, negative) => {
    const joint = counted++
      ? negative
        ? " − "
        : " + "
      : (parts.length ? " " : "") + (negative ? "−" : "");
    parts.push({ text: joint + text });
  };
  for (const die of dice) {
    if (die.out) {
      if (parts.length) parts.push({ text: " " });
      parts.push({ text: String(die.value), out: die.out });
      continue;
    }
    const raised = die.counts ? `→${die.counts}` : "";
    signed(`${die.value}${raised}`, die.negative);
  }
  if (mod) signed(String(Math.abs(mod)), mod < 0);
  return parts;
}

export function buildRollResult(rolledDice, formula) {
  const text = formatFormula(formula);
  const dice = rolledDice.map((die) => ({ ...die, style: styleFor(die) }));
  const total = dice.reduce((sum, die) => sum + countedValue(die), formula.mod);
  return {
    formula: text,
    dice,
    total,
    breakdown: breakdownParts(dice, formula.mod, text),
    verdict: verdictFor(dice),
    success: formula.target ? compare(total, formula.target) : null,
  };
}

export function rollFormula(formula, getRandomValues) {
  const dice = formula.terms.flatMap((term) => rollTerm(term, getRandomValues));
  return buildRollResult(dice, formula);
}
