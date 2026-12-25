// Exact odds of a Formula, computed from the same rules roll.js follows.
// A distribution is { low, p }: p[i] is the chance of the value low + i.

import { allowedFaces, compare, keepRule } from "./formula.js";
import { MAX_EXPLOSIONS } from "./rules.js";

// Chance of each face (index 1..sides) once rerolls are done.
function faceOdds(term) {
  const { sides, reroll } = term;
  const odds = new Float64Array(sides + 1).fill(1 / sides, 1);
  if (!reroll) return odds;
  const allowed = allowedFaces(term);
  if (!reroll.once) {
    odds.fill(0);
    for (const face of allowed) odds[face] = 1 / allowed.length;
    return odds;
  }
  const again = (sides - allowed.length) / sides;
  odds.fill(again / sides, 1);
  for (const face of allowed) odds[face] += 1 / sides;
  return odds;
}

// Values of one die including its explosions, indexed by value.
function chainOdds(term) {
  const { sides, min, explode } = term;
  const faces = faceOdds(term);
  const single = new Float64Array(sides + 1);
  for (let face = 1; face <= sides; face++) {
    single[Math.max(face, min ?? 1)] += faces[face];
  }
  if (!explode) return single;

  let odds = single;
  for (let i = 0; i < MAX_EXPLOSIONS; i++) {
    const next = new Float64Array(odds.length + sides);
    next.set(single);
    next[sides] -= faces[sides];
    odds.forEach((p, value) => {
      next[value + sides] += p * faces[sides];
    });
    odds = next;
  }
  return odds;
}

function choose(n, k) {
  let result = 1;
  for (let i = 1; i <= k; i++) result = (result * (n - k + i)) / i;
  return result;
}

// Sum of the n highest (or lowest) of `count` dice. Values are placed best
// first, so each die is known to count or not when it is placed.
function keptSumOdds(odds, count, n, highest) {
  const sums = Array.from(
    { length: count + 1 },
    () => new Float64Array(n * (odds.length - 1) + 1),
  );
  sums[0][0] = 1;
  const values = [...odds.keys()].filter((value) => odds[value] > 0);
  if (highest) values.reverse();
  for (const value of values) {
    for (let placed = count; placed > 0; placed--) {
      for (let before = placed - 1; before >= 0; before--) {
        const added = placed - before;
        const weight = choose(count - before, added) * odds[value] ** added;
        const gain = value * (Math.min(placed, n) - Math.min(before, n));
        const from = sums[before];
        const to = sums[placed];
        for (let sum = 0; sum + gain < to.length; sum++) {
          if (from[sum]) to[sum + gain] += from[sum] * weight;
        }
      }
    }
  }
  return sums[count];
}

function add(a, b) {
  const p = new Float64Array(a.p.length + b.p.length - 1);
  a.p.forEach((pa, i) => {
    if (pa) b.p.forEach((pb, j) => (p[i + j] += pa * pb));
  });
  return { low: a.low + b.low, p };
}

function termOdds(term) {
  const chain = chainOdds(term);
  let total;
  if (term.keep) {
    const { n, highest } = keepRule(term);
    total = { low: 0, p: keptSumOdds(chain, term.count, n, highest) };
  } else {
    const one = { low: 0, p: chain };
    total = one;
    for (let i = 1; i < term.count; i++) total = add(total, one);
  }
  if (term.sign > 0) return total;
  return { low: -(total.low + total.p.length - 1), p: total.p.toReversed() };
}

export function formulaOdds({ terms, mod, target }) {
  const { low, p } = terms
    .map(termOdds)
    .reduce(add, { low: mod, p: new Float64Array([1]) });
  let min = Infinity;
  let max = -Infinity;
  let average = 0;
  let success = 0;
  let canSucceed = false;
  let canFail = false;
  p.forEach((chance, i) => {
    if (!chance) return;
    const total = low + i;
    min = Math.min(min, total);
    max = Math.max(max, total);
    average += chance * total;
    if (!target) return;
    if (compare(total, target)) {
      canSucceed = true;
      success += chance;
    } else {
      canFail = true;
    }
  });
  // Exact 0 and 1, so rounding never makes a sure thing look uncertain.
  const chance = !target ? null : !canSucceed ? 0 : !canFail ? 1 : success;
  return { min, max, average, chance };
}

function formatChance(chance) {
  if (chance === 0 || chance === 1) return `${chance * 100}%`;
  if (chance < 0.001) return "<0.1%";
  if (chance > 0.999) return ">99.9%";
  return `${Number((chance * 100).toFixed(1))}%`;
}

export function formatOdds({ min, max, average, chance }) {
  // Adding a hair keeps float noise from rounding 13.25 down on some formulas.
  const mean = Math.round((average + 1e-9) * 10) / 10 || 0;
  const parts = [`min ${min}`, `avg ${mean}`, `max ${max}`];
  if (chance !== null) parts.push(`${formatChance(chance)} success`);
  return parts.join(" · ").replaceAll("-", "−");
}
