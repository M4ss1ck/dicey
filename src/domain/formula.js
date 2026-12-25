// The typed Formula: text to structure and back, plus the edits the die and
// modifier buttons make to it.
//
// Formula: { terms, mod, target }
//   term:   { sign, count, sides, reroll, min, explode, keep }
//   reroll: { once, op, value } | null    keep: { mode, n } | null
//   target: { op, value } | null

import {
  MAX_EXPLOSIONS,
  MAX_PER_TYPE,
  MAX_SHOWN_REROLLS,
  MAX_TRAY_DICE,
  MOD_MAX,
  SIDES,
  clampModifier,
  formatModifierSuffix,
} from "./rules.js";

export const EMPTY_FORMULA = { terms: [], mod: 0, target: null };

const DICE_NAMES = `${SIDES.slice(0, -1)
  .map((sides) => `d${sides}`)
  .join(", ")} or d${SIDES.at(-1)}`;

const COMPARE = {
  ">=": (a, b) => a >= b,
  "<=": (a, b) => a <= b,
  ">": (a, b) => a > b,
  "<": (a, b) => a < b,
  "=": (a, b) => a === b,
};

export function compare(value, { op, value: other }) {
  return COMPARE[op](value, other);
}

export function plainTerm(sides, count = 1) {
  return {
    sign: 1,
    count,
    sides,
    reroll: null,
    min: null,
    explode: false,
    keep: null,
  };
}

function isPlain(term) {
  return (
    term.sign === 1 && !term.reroll && !term.min && !term.explode && !term.keep
  );
}

// How many dice of a term count, and whether those are the highest or lowest.
export function keepRule({ keep, count }) {
  if (!keep) return { n: count, highest: true };
  const n = keep.mode[0] === "k" ? keep.n : count - keep.n;
  return { n, highest: keep.mode === "kh" || keep.mode === "dl" };
}

export function allowedFaces({ sides, reroll }) {
  const faces = Array.from({ length: sides }, (_, i) => i + 1);
  return reroll ? faces.filter((face) => !compare(face, reroll)) : faces;
}

export function maxTrayDice(terms) {
  return terms.reduce((sum, { count, sides, reroll, explode }) => {
    const rejected = !reroll ? 0 : reroll.once ? 1 : MAX_SHOWN_REROLLS;
    const chain = explode ? 1 + MAX_EXPLOSIONS : 1;
    return sum + count * chain * (1 + rejected) * (sides === 100 ? 2 : 1);
  }, 0);
}

export function countDice(formula, sides) {
  return formula.terms
    .filter((term) => term.sides === sides)
    .reduce((sum, term) => sum + term.count, 0);
}

function limitError({ terms }) {
  for (const sides of SIDES) {
    if (countDice({ terms }, sides) > MAX_PER_TYPE) {
      return `Use at most ${MAX_PER_TYPE} dice of each type (too many d${sides}).`;
    }
  }
  const most = maxTrayDice(terms);
  if (most > MAX_TRAY_DICE) {
    return `Rerolls and explosions could throw ${most} dice. The tray fits ${MAX_TRAY_DICE}, so use fewer.`;
  }
  return null;
}

// ----- Parsing --------------------------------------------------------------

class FormulaError extends Error {}

function fail(message) {
  throw new FormulaError(message);
}

function createReader(text) {
  let rest = text
    .toLowerCase()
    .replace(/[−–—]/g, "-")
    .replace(/≥/g, ">=")
    .replace(/≤/g, "<=")
    .trim();
  return {
    done: () => rest === "",
    // Consumes a match at the current position, plus the spaces after it.
    take(pattern) {
      const match = pattern.exec(rest);
      if (!match) return null;
      rest = rest.slice(match[0].length).trimStart();
      return match;
    },
    peek: () => /^(?:[a-z0-9%]+|\S)/.exec(rest)?.[0] ?? "",
  };
}

function applyAdvantage(term, word) {
  if (term.sides !== 20 || term.count !== 1 || term.keep) {
    fail(`Put ${word} after a single d20, like d20 ${word}.`);
  }
  term.count = 2;
  term.keep = { mode: word === "adv" ? "kh" : "kl", n: 1 };
}

function parseReroll(reader, term, once) {
  const name = once ? "ro" : "r";
  if (term.reroll) fail("Use only one reroll rule per dice group.");
  const match = reader.take(/^(>=|<=|>|<|=)?\s*(\d+)/);
  if (!match) fail(`Say which faces to reroll, like ${name}1 or ${name}<3.`);
  term.reroll = { once, op: match[1] ?? "=", value: Number(match[2]) };
  const allowed = allowedFaces(term).length;
  if (allowed === term.sides) {
    fail(`That reroll never happens on a d${term.sides}.`);
  }
  if (!once && allowed === 0) {
    fail(`That rerolls every face of a d${term.sides} forever.`);
  }
}

function parseKeep(term, mode, digits) {
  if (term.keep) fail("Use only one keep or drop rule per dice group.");
  const n = digits ? Number(digits) : 1;
  const keeps = mode[0] === "k";
  const most = keeps ? term.count : term.count - 1;
  if (n < 1 || n > most) {
    fail(
      `Can't ${keeps ? "keep" : "drop"} ${n} of ${term.count} ${term.count === 1 ? "die" : "dice"}.`,
    );
  }
  term.keep = { mode, n };
}

function parseModifiers(reader, term) {
  for (;;) {
    let match;
    if ((match = reader.take(/^(adv|dis)(?:antage|advantage)?(?![a-z])/))) {
      applyAdvantage(term, match[1]);
    } else if ((match = reader.take(/^(kh|kl|dh|dl|k)(?![a-z])(\d*)/))) {
      parseKeep(term, match[1] === "k" ? "kh" : match[1], match[2]);
    } else if ((match = reader.take(/^(ro|r)(?![a-z])/))) {
      parseReroll(reader, term, match[1] === "ro");
    } else if (reader.take(/^min(?![a-z])/)) {
      if (term.min) fail("Use only one min per dice group.");
      const value = Number(reader.take(/^\d+/)?.[0] ?? 0);
      if (value < 2 || value > term.sides) {
        fail(`After min, use a number from 2 to ${term.sides}.`);
      }
      term.min = value;
    } else if (reader.take(/^!/)) {
      if (term.explode) fail("One ! is enough.");
      term.explode = true;
    } else {
      return term;
    }
  }
}

function parseDice(reader, sign) {
  const word = reader.take(/^(adv|dis)(?:antage|advantage)?(?![a-z])/);
  if (word) {
    const term = { ...plainTerm(20), sign };
    applyAdvantage(term, word[1]);
    return parseModifiers(reader, term);
  }

  const match = reader.take(/^(\d*)\s*d(?![a-z])\s*(\d+|%)?/);
  if (!match) return null;
  const count = match[1] === "" ? 1 : Number(match[1]);
  const sides = match[2] === "%" ? 100 : Number(match[2]);
  if (!match[2]) fail(`Add the die size: ${DICE_NAMES}.`);
  if (!SIDES.includes(sides)) fail(`There is no d${sides}. Use ${DICE_NAMES}.`);
  if (count < 1) fail("Roll at least one die.");
  // Checked early so later messages never talk about 9999 dice.
  if (count > MAX_PER_TYPE) {
    fail(`Use at most ${MAX_PER_TYPE} dice of each type (too many d${sides}).`);
  }
  return parseModifiers(reader, { ...plainTerm(sides, count), sign });
}

function parseText(text) {
  const reader = createReader(text);
  const formula = { terms: [], mod: 0, target: null };
  if (reader.done()) return formula;

  let sign = reader.take(/^[+-]/)?.[0];
  do {
    const term = parseDice(reader, sign === "-" ? -1 : 1);
    if (term) {
      formula.terms.push(term);
    } else {
      const number = reader.take(/^\d+/);
      if (!number) {
        const next = reader.peek();
        fail(
          next
            ? `Can't read "${next}" here.`
            : `Add dice or a number after ${sign === "-" ? "−" : "+"}.`,
        );
      }
      formula.mod += (sign === "-" ? -1 : 1) * Number(number[0]);
    }
    sign = reader.take(/^[+-]/)?.[0];
  } while (sign);

  const op = reader.take(/^(>=|<=|>|<)/)?.[0];
  if (op) {
    const value = reader.take(/^\d+/)?.[0];
    if (!value) fail(`Add the number to compare with, like ${op} 15.`);
    if (value.length > 4) fail("Use a target of 9999 or less.");
    formula.target = { op, value: Number(value) };
  }

  if (!reader.done()) {
    const next = reader.peek();
    const word = /^(adv|dis)/.exec(next)?.[0];
    if (word) fail(`Put ${word} right after the d20, like d20 ${word} + 5.`);
    fail(
      !op && /^(\d|d\d)/.test(next)
        ? `Add + or − before "${next}".`
        : `Can't read "${next}" here.`,
    );
  }
  if (!formula.terms.length) fail("Add at least one die, like 1d20.");
  if (Math.abs(formula.mod) > MOD_MAX) {
    fail(`Keep the modifier between −${MOD_MAX} and +${MOD_MAX}.`);
  }
  const error = limitError(formula);
  if (error) fail(error);
  return formula;
}

// Blank text is a valid, empty Formula. Otherwise the result is either a
// Formula that can be rolled or a message for the user.
export function parseFormula(text) {
  try {
    return { formula: parseText(text), error: null };
  } catch (error) {
    if (!(error instanceof FormulaError)) throw error;
    return { formula: null, error: error.message };
  }
}

// ----- Formatting -----------------------------------------------------------

function formatTerm({ count, sides, reroll, min, explode, keep }) {
  let text = `${count}d${sides}`;
  if (reroll) {
    text += reroll.once ? "ro" : "r";
    text += (reroll.op === "=" ? "" : reroll.op) + reroll.value;
  }
  if (min) text += `min${min}`;
  if (explode) text += "!";
  if (keep) text += keep.mode + keep.n;
  return text;
}

export function formatFormula({ terms, mod, target }) {
  if (!terms.length) return "";
  const dice = terms
    .map((term, i) => {
      const minus = term.sign < 0;
      const joint = i ? (minus ? " − " : " + ") : minus ? "−" : "";
      return joint + formatTerm(term);
    })
    .join("");
  const check = target ? ` ${target.op} ${target.value}` : "";
  return dice + formatModifierSuffix(mod) + check;
}

// ----- Button edits ---------------------------------------------------------

// Adds one plain die. Plain dice stay ordered from d4 to d100; anything typed
// keeps its place. Returns the same Formula when a limit is reached.
export function addDie(formula, sides) {
  const terms = [...formula.terms];
  const own = terms.findIndex((term) => isPlain(term) && term.sides === sides);
  if (own >= 0) {
    terms[own] = { ...terms[own], count: terms[own].count + 1 };
  } else {
    const next = terms.findIndex((term) => isPlain(term) && term.sides > sides);
    terms.splice(next < 0 ? terms.length : next, 0, plainTerm(sides));
  }
  const edited = { ...formula, terms };
  return limitError(edited) ? formula : edited;
}

// Removes one plain die, or else the last group of that die: taking one die out
// of 2d20kh1 would silently turn an advantage roll into something else.
export function removeDie(formula, sides) {
  const terms = [...formula.terms];
  const own = terms.findIndex((term) => isPlain(term) && term.sides === sides);
  if (own >= 0 && terms[own].count > 1) {
    terms[own] = { ...terms[own], count: terms[own].count - 1 };
  } else {
    const index =
      own >= 0 ? own : terms.findLastIndex((term) => term.sides === sides);
    if (index < 0) return formula;
    terms.splice(index, 1);
  }
  return { ...formula, terms, target: terms.length ? formula.target : null };
}

export function stepModifier(formula, delta) {
  return { ...formula, mod: clampModifier(formula.mod + delta) };
}

export function clearDice(formula) {
  return { ...EMPTY_FORMULA, mod: formula.mod };
}
