// 2D SVG dice: picker icons and the WebGL-unavailable fallback take direct
// from the original app so both keep their exact look.

const SHAPES = {
  4: {
    body: '<polygon class="body" points="50,6 95,88 5,88"/>',
    facet: '<path class="facet" d="M50,6 L50,60 L5,88 M50,60 L95,88"/>',
    ty: 62,
    fs: 0.34,
  },
  6: {
    body: '<rect class="body" x="9" y="9" width="82" height="82" rx="14"/>',
    facet: "",
    ty: 50,
    fs: 0.46,
  },
  8: {
    body: '<polygon class="body" points="50,3 96,50 50,97 4,50"/>',
    facet: '<path class="facet" d="M4,50 L96,50"/>',
    ty: 50,
    fs: 0.38,
  },
  10: {
    body: '<polygon class="body" points="50,3 96,44 50,97 4,44"/>',
    facet: '<path class="facet" d="M4,44 L50,62 L96,44 M50,62 L50,97"/>',
    ty: 40,
    fs: 0.34,
  },
  12: {
    body: '<polygon class="body" points="50,3 96,37 78,94 22,94 4,37"/>',
    facet:
      '<polygon class="facet" points="50,24 74,42 65,70 35,70 26,42"/>',
    ty: 50,
    fs: 0.3,
  },
  20: {
    body: '<polygon class="body" points="50,3 92,27 92,73 50,97 8,73 8,27"/>',
    facet:
      '<polygon class="facet" points="50,22 78,68 22,68"/><path class="facet" d="M50,3 L50,22 M92,27 L78,68 M8,27 L22,68 M50,97 L78,68 M50,97 L22,68"/>',
    ty: 51,
    fs: 0.3,
  },
  100: {
    body: '<polygon class="body" points="50,3 96,44 50,97 4,44"/>',
    facet: '<path class="facet" d="M4,44 L50,62 L96,44 M50,62 L50,97"/>',
    ty: 40,
    fs: 0.28,
  },
};

export function diceSvgMarkup(sides, value) {
  const shape = SHAPES[sides];
  const label = value ?? "";
  const fs = Math.round(
    100 * shape.fs * (String(label).length > 2 ? 0.78 : 1),
  );
  return `<svg viewBox="0 0 100 100" aria-hidden="true">${shape.body}${shape.facet}${
    value != null ? `<text x="50" y="${shape.ty}" font-size="${fs}">${label}</text>` : ""
  }</svg>`;
}

// Largest die size (64px down to 12px) whose wrapped grid fits the tray, so
// even a maximum Pool stays visible in the 2D fallback.
export function computeDiceSize(count, W, H) {
  const GAP = 8;
  let size = 12;
  for (let sz = 64; sz >= 12; sz -= 2) {
    const cols = Math.max(1, Math.floor((W + GAP) / (sz + GAP)));
    if (Math.ceil(count / cols) * (sz + GAP) - GAP <= H) {
      size = sz;
      break;
    }
  }
  return size;
}

export function renderDice2D({ container, dice, reducedMotion = false }) {
  const W = container.clientWidth;
  const H = container.clientHeight;
  const GAP = 8;
  const size = computeDiceSize(dice.length, W, H);

  const elements = dice.map((die, i) => {
    const el = document.createElement("div");
    el.className = "die";
    el.style.setProperty("--ds", size + "px");
    el.innerHTML = diceSvgMarkup(die.sides, die.value);
    if (!reducedMotion) {
      el.classList.add("tumbling");
      el.style.setProperty("--delay", i * 45 + "ms");
    }
    return el;
  });
  container.replaceChildren(...elements);

  // Max/min colors wait for the tumble to end so they don't spoil the result.
  const revealColors = () => {
    dice.forEach((die, i) => {
      if (die.style === "max" || die.style === "min") {
        elements[i].classList.add(die.style);
      }
    });
  };

  if (reducedMotion || !dice.length) {
    revealColors();
    return Promise.resolve();
  }
  const settleMs = (dice.length - 1) * 45 + 550 + 60;
  return new Promise((resolve) => {
    setTimeout(() => {
      revealColors();
      resolve();
    }, settleMs);
  });
}
