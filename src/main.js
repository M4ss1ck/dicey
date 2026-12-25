import "./style.css";
import {
  addDie,
  clearDice,
  countDice,
  formatFormula,
  parseFormula,
  removeDie,
  stepModifier,
} from "./domain/formula.js";
import { NOTATION_HELP } from "./domain/notationHelp.js";
import { formatOdds, formulaOdds } from "./domain/odds.js";
import { HISTORY_LIMIT, SIDES, formatModVal } from "./domain/rules.js";
import { rollFormula } from "./domain/roll.js";
import { palettesEqual } from "./domain/palette.js";
import { createPointerShakeDetector } from "./domain/pointerShake.js";
import { createShakeDetector } from "./domain/shake.js";
import {
  createSafeStorage,
  loadState,
  saveState,
} from "./domain/storage.js";
import { createDice3DStage } from "./dice3d.js";
import { diceSvgMarkup, renderDice2D } from "./dice2d.js";
import { readPalette } from "./theme.js";

const $ = (id) => document.getElementById(id);

const trayEl = $("tray");
const tray3dEl = $("dice3d");
const tray2dEl = $("tray2d");
const emptyEl = $("empty");
const enableShakeEl = $("enableShake");
const pickerEl = $("picker");
const formulaEl = $("formula");
const oddsEl = $("odds");
const helpBtnEl = $("helpBtn");
const helpEl = $("help");
const modDownEl = $("modDown");
const modUpEl = $("modUp");
const modValEl = $("modVal");
const clearEl = $("clear");
const rollEl = $("roll");
const soundEl = $("soundBtn");
const histBtnEl = $("histBtn");
const historyEl = $("history");
const breakdownEl = $("breakdown");
const totalEl = $("total");
const announceEl = $("announce");

const storage = createSafeStorage();
const saved = loadState(storage);
const state = {
  // The last valid Formula. While the typed text has an error, the buttons keep
  // working from this one.
  formula: saved.formula,
  formulaError: null,
  history: saved.history,
  muted: saved.muted,
  rolling: false,
};

const reduceQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
const prefersReducedMotion = () =>
  reduceQuery.matches || document.documentElement.dataset.motion === "reduce";

let palette = readPalette();
let stage3d = null;
let stage3dPromise = null;
let engineMode = "pending";
let lastResult = null;

function persist() {
  saveState(storage, {
    formula: state.formula,
    history: state.history,
    muted: state.muted,
  });
}

function setRollingFlag(value) {
  state.rolling = value;
  document.documentElement.dataset.rolling = value ? "true" : "false";
}

// ----- Picker + formula --------------------------------------------------------

const LONG_PRESS_MS = 500;
const LONG_PRESS_MOVE_PX = 12;

function buildPicker() {
  for (const sides of SIDES) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "pick";
    button.dataset.n = String(sides);
    button.innerHTML = diceSvgMarkup(sides) + `<span>d${sides}</span>`;

    let press = null;
    let lastPointerType = "mouse";
    let gestureRemoved = false;
    let suppressClick = false;

    const cancelPress = () => {
      if (press?.timer) clearTimeout(press.timer);
      if (press) press.timer = 0;
    };

    const removeOnGesture = () => {
      gestureRemoved = true;
      suppressClick = true;
      editFormula(removeDie, sides);
    };

    button.addEventListener("pointerdown", (event) => {
      if (state.rolling) return;
      if (event.pointerType === "mouse" && event.button !== 0) return;
      lastPointerType = event.pointerType;
      gestureRemoved = false;
      suppressClick = false;
      cancelPress();
      const record = {
        pointerId: event.pointerId,
        pointerType: event.pointerType,
        x: event.clientX,
        y: event.clientY,
        timer: 0,
      };
      if (event.pointerType !== "mouse") {
        record.timer = setTimeout(() => {
          if (press !== record || state.rolling || gestureRemoved) return;
          record.timer = 0;
          removeOnGesture();
        }, LONG_PRESS_MS);
      }
      press = record;
    });

    button.addEventListener("pointermove", (event) => {
      if (!press || press.pointerId !== event.pointerId) return;
      if (press.pointerType === "mouse") return;
      if (
        Math.hypot(event.clientX - press.x, event.clientY - press.y) >
        LONG_PRESS_MOVE_PX
      ) {
        cancelPress();
        press = null;
      }
    });

    const endPress = (event) => {
      if (press && press.pointerId === event.pointerId) cancelPress();
    };
    button.addEventListener("pointerup", endPress);
    button.addEventListener("pointercancel", endPress);
    button.addEventListener("pointerleave", endPress);

    button.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      if (state.rolling) return;
      if (lastPointerType !== "mouse") {
        // Touch long-press can surface a context menu in some browsers; let it
        // stand in for the long-press timer without removing twice.
        cancelPress();
        if (!gestureRemoved) removeOnGesture();
        return;
      }
      editFormula(removeDie, sides);
    });

    button.addEventListener("click", (event) => {
      if (suppressClick) {
        suppressClick = false;
        event.preventDefault();
        return;
      }
      editFormula(event.shiftKey ? removeDie : addDie, sides);
    });

    pickerEl.append(button);
  }
}

const canRoll = () =>
  !state.rolling && !state.formulaError && state.formula.terms.length > 0;

function setFormula(formula) {
  if (state.rolling) return;
  state.formula = formula;
  state.formulaError = null;
  showFormulaText();
  renderFormula();
  persist();
}

function editFormula(edit, ...args) {
  setFormula(edit(state.formula, ...args));
}

function showFormulaText() {
  formulaEl.value = formatFormula(state.formula);
}

function readFormulaText() {
  const { formula, error } = parseFormula(formulaEl.value);
  state.formulaError = error;
  if (formula) {
    state.formula = formula;
    persist();
  }
  renderFormula();
}

// Typing, rolling and settling all re-render, but only a new Formula has new
// odds.
let shownOdds = { formula: null, text: "" };
function oddsText(formula) {
  if (shownOdds.formula !== formula) {
    const text = formula.terms.length
      ? formatOdds(formulaOdds(formula))
      : "No dice yet";
    shownOdds = { formula, text };
  }
  return shownOdds.text;
}

function renderFormula() {
  const { formula, formulaError, rolling } = state;
  for (const button of pickerEl.children) {
    const sides = Number(button.dataset.n);
    const count = countDice(formula, sides);
    if (count) button.dataset.count = String(count);
    else delete button.dataset.count;
    button.setAttribute(
      "aria-label",
      `Add d${sides}${count ? `, ${count} in pool` : ""}. Shift-click, right-click or long-press removes one.`,
    );
    button.disabled = rolling;
  }
  formulaEl.readOnly = rolling;
  // Half-typed text is not a mistake yet, so it only turns red once left.
  const invalid =
    Boolean(formulaError) && document.activeElement !== formulaEl;
  formulaEl.setAttribute("aria-invalid", String(invalid));
  oddsEl.classList.toggle("bad", invalid);
  oddsEl.textContent = formulaError ?? oddsText(formula);
  modValEl.textContent = formatModVal(formula.mod);
  modDownEl.disabled = rolling;
  modUpEl.disabled = rolling;
  clearEl.disabled = rolling;
  rollEl.disabled = !canRoll();
  for (const example of helpEl.querySelectorAll(".example")) {
    example.disabled = rolling;
  }
}

formulaEl.addEventListener("input", readFormulaText);
formulaEl.addEventListener("blur", () => {
  if (!state.formulaError) showFormulaText();
  renderFormula();
});
formulaEl.addEventListener("keydown", (event) => {
  if (event.isComposing) return;
  if (event.key === "Enter") {
    event.preventDefault();
    if (state.formulaError) {
      formulaEl.setAttribute("aria-invalid", "true");
      oddsEl.classList.add("bad");
      announceEl.textContent = state.formulaError;
    } else if (canRoll()) {
      // Also closes the on-screen keyboard, which would cover the dice.
      formulaEl.blur();
      requestRoll();
    }
  } else if (event.key === "Escape" && !state.rolling) {
    setFormula(state.formula);
    formulaEl.blur();
  }
});

// ----- Notation help --------------------------------------------------------

function buildHelp() {
  const element = (tag, text, className = "") => {
    const el = document.createElement(tag);
    el.textContent = text;
    el.className = className;
    return el;
  };
  for (const { title, rows } of NOTATION_HELP) {
    const list = document.createElement("dl");
    for (const [syntax, description, example] of rows) {
      const button = element("button", example, "example");
      button.type = "button";
      button.setAttribute("aria-label", `Use ${example}`);
      button.addEventListener("click", () => {
        setFormula(parseFormula(example).formula);
      });
      const exampleEl = document.createElement("dd");
      exampleEl.append(button);
      const row = document.createElement("div");
      row.append(element("dt", syntax), element("dd", description), exampleEl);
      list.append(row);
    }
    helpEl.append(element("h2", title), list);
  }
}

function toggleHelp(open) {
  if (open) closeHistory();
  helpEl.classList.toggle("open", open);
  helpBtnEl.setAttribute("aria-expanded", String(open));
}

helpBtnEl.addEventListener("click", () => {
  const open = !helpEl.classList.contains("open");
  toggleHelp(open);
  // The panel comes earlier in the page, so Tab would never reach it.
  if (open) helpEl.focus();
});
helpEl.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  toggleHelp(false);
  helpBtnEl.focus();
});

// ----- History --------------------------------------------------------------

const timeFmt = new Intl.DateTimeFormat(undefined, {
  hour: "numeric",
  minute: "2-digit",
});

function renderHistory() {
  historyEl.replaceChildren();
  const heading = document.createElement("h2");
  heading.textContent = "Recent rolls";
  historyEl.append(heading);
  if (!state.history.length) {
    const empty = document.createElement("p");
    empty.textContent = "Nothing rolled yet.";
    historyEl.append(empty);
    return;
  }
  const list = document.createElement("ol");
  for (const entry of state.history) {
    const item = document.createElement("li");
    const label = document.createElement("span");
    const total = document.createElement("b");
    label.textContent = `${entry.f} · ${timeFmt.format(entry.t)}`;
    total.textContent = String(entry.r);
    item.append(label, total);
    list.append(item);
  }
  historyEl.append(list);
}

function closeHistory() {
  historyEl.classList.remove("open");
  histBtnEl.setAttribute("aria-expanded", "false");
}

histBtnEl.addEventListener("click", () => {
  const open = !historyEl.classList.contains("open");
  if (open) {
    toggleHelp(false);
    renderHistory();
  }
  historyEl.classList.toggle("open", open);
  histBtnEl.setAttribute("aria-expanded", String(open));
});

// ----- Sound ----------------------------------------------------------------

function updateSoundButton() {
  soundEl.dataset.muted = String(state.muted);
  soundEl.setAttribute("aria-pressed", String(state.muted));
  soundEl.setAttribute("aria-label", state.muted ? "Unmute sounds" : "Mute sounds");
}

soundEl.addEventListener("click", async () => {
  state.muted = !state.muted;
  updateSoundButton();
  persist();
  try {
    await stage3d?.setMuted(state.muted);
  } catch (error) {
    console.warn("Could not change the sound setting.", error);
  }
});

// ----- 3D stage lifecycle ---------------------------------------------------

function setEngineMode(mode) {
  engineMode = mode;
  document.documentElement.dataset.engine = mode;
}

function show3DChrome() {
  tray3dEl.hidden = false;
  tray2dEl.hidden = true;
  soundEl.hidden = false;
}

function switchTo2D() {
  if (engineMode === "2d") return;
  setEngineMode("2d");
  tray3dEl.hidden = true;
  tray2dEl.hidden = false;
  soundEl.hidden = true;
  const stage = stage3d;
  stage3d = null;
  stage3dPromise = Promise.resolve(false);
  try {
    stage?.destroy();
  } catch {}
  if (lastResult && !state.rolling) {
    emptyEl.hidden = true;
    renderDice2D({
      container: tray2dEl,
      dice: lastResult.dice,
      reducedMotion: true,
    });
  }
}

function init3D() {
  if (stage3dPromise) return stage3dPromise;
  const paletteAtInit = palette;
  try {
    stage3d = createDice3DStage({
      container: tray3dEl,
      getPalette: () => palette,
      muted: state.muted,
      onContextLost: () => {
        switchTo2D();
      },
    });
  } catch (error) {
    console.warn("3D dice unavailable; using 2D fallback.", error);
    switchTo2D();
    return Promise.resolve(false);
  }
  stage3dPromise = stage3d
    .init()
    .then(async () => {
      if (engineMode === "2d") return false;
      // Engine init captured paletteAtInit. Catch up on any theme change that
      // landed during init, looping until the latest palette is applied.
      let appliedPalette = paletteAtInit;
      while (engineMode !== "2d" && !palettesEqual(appliedPalette, palette)) {
        const target = palette;
        await stage3d?.setTheme(target).catch((error) => {
          console.warn("Theme update failed.", error);
        });
        appliedPalette = target;
      }
      if (engineMode === "2d") return false;
      setEngineMode("3d");
      show3DChrome();
      return true;
    })
    .catch((error) => {
      console.warn("3D dice unavailable; using 2D fallback.", error);
      switchTo2D();
      return false;
    });
  return stage3dPromise;
}

async function ensure3D() {
  if (engineMode === "2d") return false;
  if (engineMode === "3d" && stage3d) return true;
  if (!stage3dPromise) init3D();
  try {
    return await stage3dPromise;
  } catch {
    return false;
  }
}

// ----- Theme sync -----------------------------------------------------------

function syncTheme() {
  const next = readPalette();
  if (palettesEqual(next, palette)) return;
  palette = next;
  if (stage3d && engineMode === "3d") {
    stage3d.setTheme(next).catch((error) => {
      console.warn("Theme update failed.", error);
    });
  }
}

let themeFrame = 0;
function scheduleThemeSync() {
  if (themeFrame) return;
  themeFrame = requestAnimationFrame(() => {
    themeFrame = 0;
    syncTheme();
  });
}

const colorSchemeQuery = window.matchMedia("(prefers-color-scheme: dark)");
colorSchemeQuery.addEventListener?.("change", scheduleThemeSync);
const themeObserver = new MutationObserver(scheduleThemeSync);
themeObserver.observe(document.documentElement, {
  attributes: true,
  attributeFilter: ["style", "class", "data-theme", "data-motion"],
});
if (document.body) {
  themeObserver.observe(document.body, {
    attributes: true,
    attributeFilter: ["style", "class", "data-theme"],
  });
}

// ----- Shake to cast --------------------------------------------------------

function vibrateOnCast() {
  try {
    navigator.vibrate?.(10);
  } catch {}
}

function setupSensorShake() {
  const MotionEvent = window.DeviceMotionEvent;
  if (typeof MotionEvent === "undefined") return;
  const detector = createShakeDetector();
  let listening = false;

  const onMotion = (event) => {
    if (!canRoll()) return;
    if (detector.push(event, performance.now())) requestRoll();
  };

  const start = () => {
    if (listening) return;
    listening = true;
    window.addEventListener("devicemotion", onMotion, { passive: true });
  };

  if (typeof MotionEvent.requestPermission === "function") {
    // Chromium exposes requestPermission on desktop too; only touch devices
    // need the explicit permission control (desktop uses Pointer shake).
    const likelyTouch =
      window.matchMedia("(pointer: coarse)").matches ||
      navigator.maxTouchPoints > 0;
    if (!likelyTouch) return;
    enableShakeEl.hidden = false;
    enableShakeEl.addEventListener("click", async () => {
      try {
        const permission = await MotionEvent.requestPermission();
        if (permission === "granted") {
          start();
          enableShakeEl.hidden = true;
          announceEl.textContent = "Shake to cast enabled.";
        } else {
          enableShakeEl.hidden = true;
          announceEl.textContent = "Motion access denied. Use the Roll button.";
        }
      } catch (error) {
        console.warn("Motion permission request failed.", error);
        announceEl.textContent = "Shake could not be enabled. Tap again.";
      }
    });
  } else {
    start();
  }
}

function setupPointerShake() {
  const detector = createPointerShakeDetector();
  let activePointerId = null;

  trayEl.addEventListener("pointerdown", (event) => {
    if (!canRoll()) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (
      event.target instanceof Element &&
      event.target.closest("button, a, input, textarea, select")
    ) {
      return;
    }
    if (activePointerId !== null) return;
    activePointerId = event.pointerId;
    detector.down(event.clientX, event.clientY, performance.now());
    try {
      trayEl.setPointerCapture(event.pointerId);
    } catch {}
  });

  trayEl.addEventListener("pointermove", (event) => {
    if (event.pointerId !== activePointerId) return;
    if (detector.move(event.clientX, event.clientY, performance.now())) {
      requestRoll();
    }
  });

  const finish = (event) => {
    if (event.pointerId !== activePointerId) return;
    activePointerId = null;
    detector.up();
    try {
      if (trayEl.hasPointerCapture(event.pointerId)) {
        trayEl.releasePointerCapture(event.pointerId);
      }
    } catch {}
  };
  trayEl.addEventListener("pointerup", finish);
  trayEl.addEventListener("pointercancel", finish);
}

// ----- Roll flow ------------------------------------------------------------

function showRollingUI(formula) {
  breakdownEl.replaceChildren(
    document.createTextNode(`Rolling ${formula}…`),
  );
  totalEl.textContent = "…";
  totalEl.classList.remove("pop");
  announceEl.textContent = `Rolling ${formula}`;
}

function verdictLabels({ verdict, success }) {
  const labels = [];
  if (verdict) labels.push({ ...verdict, kind: "verdict" });
  if (success !== null) {
    labels.push({
      label: success ? "Success" : "Failure",
      tone: success ? "good" : "bad",
      kind: "outcome",
    });
  }
  return labels;
}

function revealResult(result) {
  lastResult = result;
  emptyEl.hidden = true;

  const labels = verdictLabels(result);
  breakdownEl.replaceChildren();
  if (labels.length) {
    const line = document.createElement("div");
    line.className = "verdicts";
    labels.forEach(({ label, tone, kind }, i) => {
      const span = document.createElement("span");
      span.className = kind + (tone === "bad" ? " bad" : "");
      span.textContent = label;
      line.append(...(i ? [" · "] : []), span);
    });
    breakdownEl.append(line);
  }
  for (const { text, out } of result.breakdown) {
    if (!out) {
      breakdownEl.append(text);
      continue;
    }
    const struck = document.createElement("s");
    struck.title = out === "rerolled" ? "Rerolled" : "Dropped";
    struck.textContent = text;
    breakdownEl.append(struck);
  }

  totalEl.textContent = String(result.total);
  totalEl.classList.remove("pop");
  void totalEl.offsetWidth;
  if (!prefersReducedMotion()) totalEl.classList.add("pop");

  announceEl.textContent = [
    `${result.formula}: ${result.total}`,
    ...labels.map(({ label }) => label),
  ].join(", ");
}

async function requestRoll() {
  if (!canRoll()) return;

  const result = rollFormula(state.formula);
  showFormulaText();
  setRollingFlag(true);
  closeHistory();
  toggleHelp(false);
  emptyEl.hidden = true;
  showRollingUI(result.formula);
  renderFormula();
  vibrateOnCast();

  let settled = false;
  let engineResult = null;
  try {
    const canUse3D = await ensure3D();
    if (canUse3D && stage3d) {
      try {
        const presented = await stage3d.rollDice({
          dice: result.dice,
          reducedMotion: prefersReducedMotion(),
          palette,
        });
        engineResult = presented?.engineResult ?? null;
        settled = true;
      } catch (error) {
        console.warn("3D roll failed; using 2D fallback.", error);
        switchTo2D();
      }
    }
    if (!settled) {
      tray2dEl.hidden = false;
      await renderDice2D({
        container: tray2dEl,
        dice: result.dice,
        reducedMotion: prefersReducedMotion(),
      });
    }
  } finally {
    revealResult(result);
    state.history.unshift({
      f: result.formula,
      r: result.total,
      t: Date.now(),
    });
    state.history = state.history.slice(0, HISTORY_LIMIT);
    persist();
    if (historyEl.classList.contains("open")) renderHistory();
    setRollingFlag(false);
    renderFormula();
    document.dispatchEvent(
      new CustomEvent("dicey:settled", {
        detail: {
          formula: result.formula,
          total: result.total,
          verdict: result.verdict,
          success: result.success,
          dice: result.dice,
          mode: engineMode,
          engineResult,
        },
      }),
    );
  }
}

// ----- Wiring ---------------------------------------------------------------

clearEl.addEventListener("click", () => editFormula(clearDice));
modUpEl.addEventListener("click", () => editFormula(stepModifier, 1));
modDownEl.addEventListener("click", () => editFormula(stepModifier, -1));
rollEl.addEventListener("click", () => requestRoll());

document.addEventListener("keydown", (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const target = event.target;
  const inEditable =
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    (target instanceof HTMLElement && target.isContentEditable);
  if (inEditable) return;

  // R is the global roll shortcut; Space stays native on focused buttons
  // (except Roll itself) so picker/modifier/history buttons keep working.
  if (event.key.toLowerCase() === "r") {
    event.preventDefault();
    requestRoll();
    return;
  }
  const onButton =
    target instanceof HTMLButtonElement && target.id !== "roll";
  if (event.key === " " && !onButton) {
    event.preventDefault();
    requestRoll();
    return;
  }
  if (state.rolling) return;
  if (event.key === "+" || event.key === "=") {
    editFormula(stepModifier, 1);
  } else if (event.key === "-") {
    editFormula(stepModifier, -1);
  } else if (event.key === "Backspace" || event.key === "Delete") {
    editFormula(clearDice);
  }
});

buildPicker();
buildHelp();
showFormulaText();
updateSoundButton();
renderFormula();
setEngineMode("pending");
document.documentElement.dataset.rolling = "false";
setupSensorShake();
setupPointerShake();
init3D();
