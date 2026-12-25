# Dicey

A dice roller with exact fair rolls, realistic 3D dice and shake to cast.

Based on the original single-file Dice app, extended with:

- Fair rejection-sampled crypto RNG: every Value is decided before any 3D motion; the 3D dice are forced to land on those Values.
- Realistic physics dice for d4, d6, d8, d10, d12, d20 and d100, rendered with `@iagows/3d-dice-ts` (Three.js + Cannon-ES).
- A d100 is one Pool die valued 1-100, shown as a percentile pair (tens die 00-90 + units die 0-9, 00 + 0 = 100).
- Typed Formula in D&D notation, with exact Odds (min, average, max and chance of success) as you type. The `?` button explains it with examples you can tap. See [Notation](#notation).
- Shake to cast: DeviceMotion sensor shake (with an in-app "Enable shake to cast" prompt on iOS/touch browsers that require permission) and a Pointer shake fallback (rapid back-and-forth drag across the Tray) on desktop.
- Collision sounds with a persistent mute button, plus a short haptic tap on cast where supported.
- Polished resin look: rounded edges, engraved numbers, studio softbox reflections and soft shadows, rendered at up to 2x pixel density.
- Theme-aware 3D dice: colors resolve from the original CSS tokens and follow light/dark changes.
- Max dice use the accent color; 1s use danger-colored numbers and edges. These colors fade in only once the dice settle, so they never give the result away mid-roll.
- The camera zooms out on small screens and for large pools, so every die stays visible; phones in landscape get the controls beside the tray.
- Reduced motion shows the settled 3D dice without a tumble; no WebGL falls back to the original 2D SVG dice.
- Full behavior parity: Pool picker (0-12 per type; click/tap adds one, Shift-click, right-click or touch long-press removes one), modifier ±99, Formula, Breakdown, Total, Natural 20/Natural 1 Verdict on a lone counting d20, 30-entry History, keyboard shortcuts, live-region announcements.
- While dice tumble, Pool, modifier, Clear, Roll and cast inputs are locked; results, Total, Verdict and History appear when the roll settles.
- State lives under the fresh `dicey.v1` localStorage key (`formula`, `mod`, `history`, `muted`). Older saves with a `pool` are converted.
- Each settled roll dispatches a `dicey:settled` CustomEvent on `document` with `{ formula, total, verdict, success, dice, mode, engineResult }` for observability and tests.

## Notation

| Write | Meaning |
|---|---|
| `2d6 + 1d8 - 1d4 + 3` | Add or subtract dice and numbers. `d%` is `d100`. |
| `adv`, `dis`, `d20 adv` | Advantage and disadvantage: `2d20kh1` and `2d20kl1` |
| `4d6kh3`, `kl`, `dh`, `dl` | Keep or drop the highest or lowest dice |
| `2d6ro<3` | Reroll matching dice once. Also `ro1`, `<=`, `>`, `>=`. |
| `2d6r1` | Reroll until the die no longer matches |
| `1d20min10` | Count anything lower as 10 |
| `3d6!` | The highest face adds another die, up to 5 times per die |
| `1d20 + 5 >= 15` | Compare the total with a target. Also `<=`, `>`, `<`. |

`<3` means strictly less than 3. Rules on one group always apply in this order: reroll, `min`, explode, keep. An exploding die is kept or dropped together with its extra dice.

Limits: 12 dice of each type, a modifier of ±99, and at most 96 dice in the tray counting every possible reroll and explosion.

## Run

```bash
npm install
npm run dev       # local dev server
npm run build     # static production build in dist/
npm run preview   # serve dist/
npm test          # Vitest unit suite
npm run test:e2e  # Playwright browser suite (builds + previews automatically)
```

`npm install` copies the runtime textures and sounds from `@iagows/3d-dice-ts` into `public/dice-box/` (generated, git-ignored); `dev` and `build` also run `scripts/sync-dice-assets.mjs` so a clean checkout always has the assets.

The build uses a relative Vite base, so `dist/` works from any subpath.

## Architecture

- `src/domain/` contains pure, unit-tested logic: RNG, Formula parsing and edits (`formula.js`), rolling and scoring (`roll.js`), exact Odds (`odds.js`), help content, percentile/notation mapping, storage, shake detector, pointer-shake detector and palette mapping.
- `src/dice3d.js` is the only module that imports `@iagows/3d-dice-ts`. The app talks to the 3D tray through `rollDice()` plus small lifecycle methods (`init`, `setMuted`, `setTheme`, `destroy`), so swapping the engine later means rewriting that adapter (and the pure notation helpers if the next engine's notation differs).
- `src/diceLook.js` holds the look of the 3D dice: resin material, studio reflections and edge rounding. Tune `RESIN`, `SOFTBOXES` and `EDGE_ROUNDING` there; the spotlight and shadow constants are at the top of `src/dice3d.js`.
- `src/dice2d.js` holds the original SVG dice for picker icons and the no-WebGL fallback.
- `src/theme.js` resolves CSS tokens (including `light-dark()` and host `--maibuk-*` overrides) into the 3D color palette.
- `src/main.js` wires the DOM, roll flow, shake triggers, theme observer and fallback lifecycle.

Design vocabulary and decisions live in `GLOSSARY.md` and `docs/adr/`.
