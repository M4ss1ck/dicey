# The typed Formula decides the Roll

Status: accepted

The Formula used to be a label derived from per-type counts, which cannot express advantage, rerolls or targets. It is now the single source of truth: typing replaces it, and the die and Modifier buttons edit it. While the text has an error, Roll is disabled and the buttons continue from the last valid Formula.

The parser and Odds are our own code. `@dice-roller/rpg-dice-roller` is the established library, but it depends on mathjs, does not compute exact odds, and still needs a mapping to physical Tray dice. The supported grammar is small enough to own.

Every die thrown is shown, so the number of dice must be bounded:

- A die explodes at most 5 times. Odds include this cap, so they match what the app rolls, not the endless textbook version.
- `r` shows at most 2 rejected dice, then draws directly from the allowed faces. That is the same distribution as rerolling forever.
- A Formula that could exceed the Tray dice of a full plain Pool (96) is rejected with an explanation.

Consequences: `odds.js` repeats the rules in `roll.js`, so a unit test walks every possible roll of sample Formulas and compares the two. Change them together.
