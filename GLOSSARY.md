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
The selection of dice for the next Roll: 0–12 dice for each of d4, d6, d8, d10, d12, d20, and d100.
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
The canonical text for a Pool and Modifier, ordered from d4 to d100 and ending with the signed Modifier when nonzero (for example, `2d20 + 1d6 + 3`).
_Avoid_: Notation, expression

**Modifier**:
An integer from −99 to +99 added once to the sum of the dice in a Roll.
_Avoid_: Bonus, constant

**Value**:
The number produced for one Pool die in a Roll, from 1 to its number of sides (1–100 for d100).
_Avoid_: Result, outcome

**Breakdown**:
The text that lists each die Value in a Roll and the Modifier, together with any Verdict, alongside the Total.
_Avoid_: Summary, details

**Total**:
The sum of all die Values in a Roll plus the Modifier.
_Avoid_: Score, sum

**Verdict**:
The special label on a Roll of exactly one d20: Natural 20 when its Value is 20, Natural 1 when its Value is 1.
_Avoid_: Crit, critical

**Natural 20**:
The Verdict for a lone d20 showing 20.

**Natural 1**:
The Verdict for a lone d20 showing 1.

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
