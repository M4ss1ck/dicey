# Dicey

Dicey is a dice roller for tabletop-style pools: it chooses fair random values and presents them as realistic 3D dice that tumble and settle in a tray.

## Language

**Roll**:
The action of producing values for every die in the pool, and the record of those values, total, and verdict. Shake and pointer gestures trigger a Roll; they are not a separate action.
_Avoid_: Cast (except the fixed gesture phrase "Shake to cast"), throw

**Shake to cast**:
The gesture phrase for triggering a Roll by shaking a motion-capable device or, on pointer devices, by a Pointer shake.
_Avoid_: Shake roll, gesture roll

**Pointer shake**:
The pointer-device form of Shake to cast: a rapid back-and-forth drag across the Tray.
_Avoid_: Wiggle, swipe

**Pool**:
The dice the Formula asks for: 0–12 dice for each of d4, d6, d8, d10, d12, d20, and d100. Rerolls and explosions can add more dice to the Tray, but not to the Pool.
_Avoid_: Dice set, selection, basket

**Pool die**:
One die counted by the Pool. Each Pool die corresponds to one Tray die, except d100, which corresponds to a Percentile pair.
_Avoid_: Logical die

**Tray die**:
A single 3D die body that tumbles and settles in the Tray.
_Avoid_: Mesh, model

**Percentile pair**:
The two Tray dice that present one d100 (a Pool die valued 1–100): a tens die labelled 00–90 and a units die labelled 0–9, with 00 + 0 read as 100.
_Avoid_: Zocchihedron, d100 pair

**Formula**:
The text that decides the next Roll: dice groups, then the signed Modifier when nonzero, then the Target if any (for example, `2d20kh1 + 1d6 + 3 >= 15`). It can be typed or edited with the die and Modifier buttons, and is always shown back in this canonical form.
_Avoid_: Expression

**Notation**:
The D&D-style syntax a Formula is written in, such as `adv`, `4d6kh3`, `2d6ro<3`, `1d20min10` and `3d6!`.

**Target**:
The number a Total is compared with, such as an AC or DC. A Roll with a Target ends in Success or Failure.
_Avoid_: Goal, threshold

**Odds**:
The minimum, average and maximum Total of a Formula, plus the chance of Success when it has a Target.
_Avoid_: Stats, probability

**Modifier**:
An integer from −99 to +99 added once to the sum of the dice in a Roll.
_Avoid_: Bonus, constant

**Value**:
The number produced for one die in a Roll, from 1 to its number of sides (1–100 for d100). `min` can make a die count for more than its Value.
_Avoid_: Result, outcome

**Rerolled die**:
A die whose Value was replaced by another throw. It stays in the Tray, dimmed, and does not count.

**Dropped die**:
A die left out by a keep or drop rule, such as the lower d20 of an advantage Roll. It stays in the Tray, dimmed, and does not count.
_Avoid_: Discarded, ignored

**Breakdown**:
The text that lists each die Value in a Roll and the Modifier, together with any Verdict and Success or Failure, alongside the Total. Rerolled and Dropped dice are struck through.
_Avoid_: Summary, details

**Total**:
The sum of the dice that count in a Roll, with subtracted dice taken away, plus the Modifier.
_Avoid_: Score, sum

**Verdict**:
The special label on a Roll where exactly one die counts and it is a d20 (so also with advantage): Natural 20 when its Value is 20, Natural 1 when its Value is 1.
_Avoid_: Crit, critical

**Natural 20**:
The Verdict for a lone counting d20 showing 20.

**Natural 1**:
The Verdict for a lone counting d20 showing 1.

**Max die**:
A Pool die whose Value equals its highest face on a die with more than two sides.
_Avoid_: Critical die, max roll

**Min die**:
A Pool die whose Value is 1.
_Avoid_: Botch, fail

**History**:
The stored list of the most recent 30 Rolls, each with its Formula, Total, and time.
_Avoid_: Log, archive

**Tray**:
The stage area where Tray dice tumble and settle, and where their Values are read.
_Avoid_: Board, table, box
