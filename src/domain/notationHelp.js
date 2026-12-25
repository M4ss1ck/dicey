// Content of the notation help panel. A unit test parses every example.
export const NOTATION_HELP = [
  {
    title: "Basics",
    rows: [
      ["2d6", "Two six-sided dice. Sizes: d4, d6, d8, d10, d12, d20, d100 (or d%).", "2d6 + 1d8"],
      ["+ −", "Add or subtract dice and numbers.", "1d20 - 1d4 + 5"],
      [">= <= > <", "Compare the total with a target, such as an AC or DC. Also shows your chance.", "1d20 + 5 >= 15"],
    ],
  },
  {
    title: "Advantage and keeping dice",
    rows: [
      ["adv, dis", "Roll two d20s and keep the higher (adv) or lower (dis).", "adv + 5"],
      ["kh, kl", "Keep the highest or lowest dice.", "4d6kh3"],
      ["dh, dl", "Drop the highest or lowest dice.", "4d6dl1"],
    ],
  },
  {
    title: "Changing dice",
    rows: [
      ["ro", "Reroll matching dice once and keep the new roll.", "2d6ro<3 + 4"],
      ["r", "Reroll matching dice until they no longer match.", "2d6r1"],
      ["min", "Count anything lower as this number.", "1d20min10 + 7"],
      ["!", "Exploding: a highest face adds another die, up to 5 times per die.", "3d6!"],
    ],
  },
];
