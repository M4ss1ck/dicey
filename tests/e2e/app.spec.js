import { test, expect } from "@playwright/test";
import {
  blurActiveElement,
  collectErrors,
  countRevealPixels,
  disableMotionPermission,
  disableWebGL,
  dispatchMotion,
  installDeterministicRng,
  mockMotionPermission,
  rollAndWait,
  waitForEngine,
  waitForSettled,
} from "./helpers.js";

test("loads with fresh dicey.v1 state, ignoring old maibuk storage", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await page.addInitScript(() => {
    try {
      localStorage.setItem(
        "maibuk.dice.v1",
        JSON.stringify({
          pool: { 6: 12 },
          mod: 5,
          history: [{ f: "12d6 + 5", r: 50, t: Date.now() }],
        }),
      );
    } catch {}
  });
  await page.goto("/");

  await expect(page).toHaveTitle("Dicey");
  expect(await waitForEngine(page, "3d")).toBe("3d");
  await expect(page.locator("#formula")).toHaveText("1d20");
  await expect(page.locator('.pick[data-n="20"]')).toHaveAttribute(
    "data-count",
    "1",
  );
  await expect(page.locator(".pick")).toHaveCount(7);
  await expect(page.locator("#roll")).toBeEnabled();
  await expect(page.locator("#empty")).toBeVisible();
  await expect(page.locator("#enableShake")).toBeHidden();
  await expect(page.locator("#soundBtn")).toBeVisible();

  await page.click("#histBtn");
  await expect(page.locator("#history")).toContainText("Recent rolls");
  await expect(page.locator("#history")).toContainText("Nothing rolled yet.");
  await expect(page.locator("#histBtn")).toHaveAttribute(
    "aria-expanded",
    "true",
  );
  await page.click("#histBtn");
  await expect(page.locator("#histBtn")).toHaveAttribute(
    "aria-expanded",
    "false",
  );

  expect(errors).toEqual([]);
});

test("rolls with parity UI, ignores casts while tumbling and persists history", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await installDeterministicRng(page, [19, 0]);
  await page.goto("/");
  await waitForEngine(page, "3d");
  await page.evaluate(() => {
    window.__settled = [];
    document.addEventListener("dicey:settled", (event) => {
      window.__settled.push(event.detail);
    });
  });

  await page.click("#roll");
  await expect(page.locator("html")).toHaveAttribute("data-rolling", "true");
  await expect(page.locator("#total")).toHaveText("…");
  await expect(page.locator("#breakdown")).toContainText("Rolling 1d20");
  await expect(page.locator("#roll")).toBeDisabled();
  await expect(page.locator("#announce")).toHaveText("Rolling 1d20");
  await expect(page.locator('.pick[data-n="20"]')).toBeDisabled();
  await expect(page.locator("#modUp")).toBeDisabled();
  await expect(page.locator("#modDown")).toBeDisabled();
  await expect(page.locator("#clear")).toBeDisabled();

  // All edits and casts while tumbling are ignored.
  await page.keyboard.press("+");
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Space");
  await expect(page.locator("#formula")).toHaveText("1d20");
  await expect(page.locator("#modVal")).toHaveText("+0");

  // History opened mid-tumble refreshes once the roll settles.
  await page.click("#histBtn");
  await expect(page.locator("#history")).toContainText("Nothing rolled yet.");

  await waitForSettled(page);
  await expect(page.locator("#total")).toHaveText("20");
  await expect(page.locator(".verdict")).toHaveText("Natural 20");
  await expect(page.locator(".verdict")).not.toHaveClass(/bad/);
  await expect(page.locator("#breakdown")).toContainText("1d20");
  await expect(page.locator("#announce")).toHaveText("1d20: 20, Natural 20");
  await expect(page.locator("#roll")).toBeEnabled();
  await expect(page.locator('.pick[data-n="20"]')).toBeEnabled();
  await expect(page.locator("#clear")).toBeEnabled();
  await expect(page.locator("#dice3d canvas")).toBeVisible();
  await expect(page.locator("#history li")).toHaveCount(1);
  await expect(page.locator("#history li b")).toHaveText("20");
  await page.click("#histBtn");
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem("dicey.v1")).history,
    ),
  ).toHaveLength(1);

  const firstEvent = await page.evaluate(() => window.__settled[0]);
  expect(firstEvent.mode).toBe("3d");
  expect(firstEvent.total).toBe(20);
  expect(
    firstEvent.engineResult.sets.flatMap((set) =>
      set.rolls.map((roll) => ({
        type: roll.type,
        value: roll.value,
        label: roll.label,
        reason: roll.reason,
      })),
    ),
  ).toEqual([{ type: "d20", value: 20, label: "20", reason: "forced" }]);

  // Second roll is a Natural 1.
  await page.click("#roll");
  await waitForSettled(page);
  await expect(page.locator("#total")).toHaveText("1");
  await expect(page.locator(".verdict")).toHaveText("Natural 1");
  await expect(page.locator(".verdict")).toHaveClass(/bad/);
  await expect(page.locator("#announce")).toHaveText("1d20: 1, Natural 1");
  const secondEvent = await page.evaluate(() => window.__settled[1]);
  expect(
    secondEvent.engineResult.sets.flatMap((set) =>
      set.rolls.map((roll) => ({
        type: roll.type,
        value: roll.value,
        label: roll.label,
        reason: roll.reason,
      })),
    ),
  ).toEqual([{ type: "d20", value: 1, label: "1", reason: "forced" }]);

  const stored = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("dicey.v1")),
  );
  expect(stored.history.map((entry) => entry.r)).toEqual([1, 20]);
  expect(stored.pool).toEqual({ 20: 1 });
  expect(stored.muted).toBe(false);
  expect(stored.mod).toBe(0);

  await page.click("#histBtn");
  const items = page.locator("#history li");
  await expect(items).toHaveCount(2);
  await expect(items.nth(0)).toContainText("1d20");
  await expect(items.nth(0).locator("b")).toHaveText("1");
  await expect(items.nth(1).locator("b")).toHaveText("20");

  // Reload keeps dicey.v1 history and state; old key is never created.
  await page.reload();
  await waitForEngine(page, "3d");
  await expect(page.locator("#formula")).toHaveText("1d20");
  await expect(page.locator("#empty")).toBeVisible();
  await page.click("#histBtn");
  await expect(page.locator("#history li")).toHaveCount(2);
  expect(
    await page.evaluate(() => localStorage.getItem("maibuk.dice.v1")),
  ).toBeNull();
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem("dicey.v1")).history),
  ).toHaveLength(2);

  expect(errors).toEqual([]);
});

test("picker limits, modifier, clear and keyboard shortcuts follow the original rules", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await installDeterministicRng(page, [19, 5]);
  await page.goto("/");
  await waitForEngine(page, "3d");

  const pick = (sides) => page.locator(`.pick[data-n="${sides}"]`);
  await pick(6).click();
  await pick(4).click();
  await pick(100).click();
  await expect(page.locator("#formula")).toHaveText(
    "1d4 + 1d6 + 1d20 + 1d100",
  );

  await pick(20).click({ modifiers: ["Shift"] });
  await expect(page.locator("#formula")).toHaveText("1d4 + 1d6 + 1d100");
  expect(await pick(20).getAttribute("data-count")).toBeNull();

  for (let i = 0; i < 13; i++) await pick(6).click();
  await expect(pick(6)).toHaveAttribute("data-count", "12");
  await expect(page.locator("#formula")).toHaveText("1d4 + 12d6 + 1d100");

  await pick(6).click({ modifiers: ["Shift"] });
  await expect(pick(6)).toHaveAttribute("data-count", "11");
  await expect(pick(6)).toHaveAttribute(
    "aria-label",
    /Add d6, 11 in pool\. Shift-click, right-click or long-press removes one\./,
  );

  await page.click("#modUp");
  await page.click("#modUp");
  await page.click("#modUp");
  await expect(page.locator("#modVal")).toHaveText("+3");
  await expect(page.locator("#formula")).toHaveText(
    "1d4 + 11d6 + 1d100 + 3",
  );
  await page.click("#modDown");
  await expect(page.locator("#modVal")).toHaveText("+2");

  await page.click("#clear");
  await expect(page.locator("#formula")).toHaveText("No dice yet");
  await expect(page.locator("#roll")).toBeDisabled();

  // Keyboard shortcuts: mod +/- then roll with R.
  await blurActiveElement(page);
  await page.keyboard.press("=");
  await expect(page.locator("#modVal")).toHaveText("+3");
  await page.keyboard.press("-");
  await expect(page.locator("#modVal")).toHaveText("+2");
  await page.keyboard.press("=");
  await expect(page.locator("#modVal")).toHaveText("+3");

  // R works even while a picker button has focus.
  await pick(20).click();
  await page.keyboard.press("r");
  await expect(page.locator("html")).toHaveAttribute("data-rolling", "true");
  await waitForSettled(page);
  await expect(page.locator("#formula")).toHaveText("1d20 + 3");
  await expect(page.locator("#total")).toHaveText("23");
  await expect(page.locator(".verdict")).toHaveText("Natural 20");
  await expect(page.locator("#breakdown")).toContainText("20 + 3");

  // Backspace and Delete clear the pool.
  await page.keyboard.press("Backspace");
  await expect(page.locator("#formula")).toHaveText("No dice yet");
  await expect(page.locator("#roll")).toBeDisabled();
  await page.keyboard.press("Delete");
  await expect(page.locator("#formula")).toHaveText("No dice yet");

  // Space rolls too; reduced motion keeps this second roll fast.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await pick(6).click();
  await expect(page.locator("#formula")).toHaveText("1d6 + 3");
  await blurActiveElement(page);
  const started = Date.now();
  await page.keyboard.press("Space");
  await waitForSettled(page);
  expect(Date.now() - started).toBeLessThan(2500);
  await expect(page.locator("#total")).toHaveText("9");
  await expect(page.locator("#breakdown")).toHaveText("6 + 3");
  await expect(page.locator(".verdict")).toHaveCount(0);
  await expect(page.locator("#announce")).toHaveText("1d6 + 3: 9");

  expect(errors).toEqual([]);
});

test("picker removes a die on shift-click, right-click and touch long-press", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await page.goto("/");
  await waitForEngine(page, "3d");

  const pick = page.locator('.pick[data-n="6"]');
  // Fresh state starts with 1d20; right-click clears it.
  await page.locator('.pick[data-n="20"]').click({ button: "right" });
  await expect(page.locator("#formula")).toHaveText("No dice yet");
  for (let i = 0; i < 4; i++) await pick.click();
  await expect(page.locator("#formula")).toHaveText("4d6");

  await pick.click({ modifiers: ["Shift"] });
  await expect(pick).toHaveAttribute("data-count", "3");
  await expect(page.locator("#formula")).toHaveText("3d6");

  await pick.click({ button: "right" });
  await expect(pick).toHaveAttribute("data-count", "2");
  await expect(page.locator("#formula")).toHaveText("2d6");

  // A touch long-press removes one die and its trailing synthetic click does
  // not add a die back.
  const box = await pick.boundingBox();
  const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const touch = (type, extra = {}) =>
    page.evaluate(
      ({ x, y, type, extra }) => {
        const el = document.querySelector('.pick[data-n="6"]');
        const init = {
          bubbles: true,
          cancelable: true,
          pointerId: 42,
          pointerType: "touch",
          isPrimary: true,
          clientX: x,
          clientY: y,
          button: 0,
          buttons: type === "pointerup" ? 0 : 1,
          ...extra,
        };
        if (type === "click") {
          el.dispatchEvent(new MouseEvent("click", init));
        } else {
          el.dispatchEvent(new PointerEvent(type, init));
        }
      },
      { x: point.x, y: point.y, type, extra },
    );

  await touch("pointerdown");
  await page.waitForTimeout(150);
  await expect(pick).toHaveAttribute("data-count", "2");
  await page.waitForTimeout(450);
  await expect(pick).toHaveAttribute("data-count", "1");
  await expect(page.locator("#formula")).toHaveText("1d6");
  await touch("pointerup");
  await touch("click");
  await expect(pick).toHaveAttribute("data-count", "1");

  // A short touch tap still adds a die.
  await touch("pointerdown");
  await page.waitForTimeout(50);
  await touch("pointerup");
  await touch("click");
  await expect(pick).toHaveAttribute("data-count", "2");
  await expect(page.locator("#formula")).toHaveText("2d6");

  expect(errors).toEqual([]);
});

test("mixed dice render max/min colors, percentile d100 pair and modifier breakdown", async ({
  page,
}) => {
  const errors = collectErrors(page);
  // Sorted roll order: d6 (6), d20 (1), d100 (100 -> 00 + 0).
  await installDeterministicRng(page, [5, 0, 99]);
  await page.goto("/");
  await waitForEngine(page, "3d");
  await page.evaluate(() => {
    window.__settled = [];
    document.addEventListener("dicey:settled", (event) => {
      window.__settled.push(event.detail);
    });
  });

  await page.locator('.pick[data-n="6"]').click();
  await page.locator('.pick[data-n="100"]').click();
  for (let i = 0; i < 5; i++) await page.click("#modUp");
  await expect(page.locator("#formula")).toHaveText(
    "1d6 + 1d20 + 1d100 + 5",
  );

  await rollAndWait(page);
  await expect(page.locator("#total")).toHaveText("112");
  await expect(page.locator("#breakdown")).toHaveText("6 + 1 + 100 + 5");
  await expect(page.locator(".verdict")).toHaveCount(0);
  await expect(page.locator("#announce")).toHaveText(
    "1d6 + 1d20 + 1d100 + 5: 112",
  );
  await expect(page.locator("#dice3d canvas")).toBeVisible();
  const settled = await page.evaluate(() => window.__settled[0]);
  expect(settled.mode).toBe("3d");
  expect(
    settled.engineResult.sets.flatMap((set) =>
      set.rolls.map((roll) => ({
        type: roll.type,
        value: roll.value,
        label: roll.label,
        reason: roll.reason,
      })),
    ),
  ).toEqual([
    { type: "d6", value: 6, label: "6", reason: "forced" },
    { type: "d10", value: 10, label: "0", reason: "forced" },
    { type: "d20", value: 1, label: "1", reason: "forced" },
    { type: "d100", value: 100, label: "00", reason: "forced" },
  ]);
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem("dicey.v1")).history[0],
    ),
  ).toMatchObject({ f: "1d6 + 1d20 + 1d100 + 5", r: 112 });

  expect(errors).toEqual([]);
});

test("3D max/min colors stay hidden until the dice settle", async ({ page }) => {
  const errors = collectErrors(page);
  await page.emulateMedia({ colorScheme: "light" });
  // Sorted roll order: d4 (4, max), d6 (6, max), d20 (1, min).
  await installDeterministicRng(page, [3, 5, 0]);
  await page.goto("/");
  await waitForEngine(page, "3d");
  await page.locator('.pick[data-n="4"]').click();
  await page.locator('.pick[data-n="6"]').click();

  await page.click("#roll");
  const midRoll = [];
  for (;;) {
    const pixels = await countRevealPixels(page);
    const rolling = await page.evaluate(
      () => document.documentElement.dataset.rolling === "true",
    );
    // A frame only counts if the roll was still going after it was captured.
    if (!rolling) break;
    midRoll.push(pixels);
  }
  expect(midRoll.length).toBeGreaterThan(0);
  for (const pixels of midRoll) {
    expect(pixels).toEqual({ accent: 0, danger: 0 });
  }

  await waitForSettled(page);
  await expect
    .poll(async () => {
      const { accent, danger } = await countRevealPixels(page);
      return accent > 100 && danger > 20;
    })
    .toBe(true);

  expect(errors).toEqual([]);
});

test("3D max/min colors fade in gradually after the dice settle", async ({ page }) => {
  const errors = collectErrors(page);
  await installDeterministicRng(page, [5]);
  await page.goto("/");
  await waitForEngine(page, "3d");
  await page.locator('.pick[data-n="20"]').click({ modifiers: ["Shift"] });
  await page.locator('.pick[data-n="6"]').click();
  await page.evaluate(() => {
    window.__frames = new Promise((resolve) => {
      document.addEventListener("dicey:settled", () => {
        const source = document.querySelector("#dice3d canvas");
        const copy = document.createElement("canvas");
        copy.width = copy.height = 64;
        const ctx = copy.getContext("2d", { willReadFrequently: true });
        const sums = new Set();
        const start = performance.now();
        // Runs after the fade's own frame callback, while its frame is readable.
        const sample = () => {
          ctx.clearRect(0, 0, 64, 64);
          ctx.drawImage(source, 0, 0, 64, 64);
          sums.add(ctx.getImageData(0, 0, 64, 64).data.reduce((a, b) => a + b, 0));
          if (performance.now() - start < 800) requestAnimationFrame(sample);
          else resolve(sums.size);
        };
        requestAnimationFrame(sample);
      }, { once: true });
    });
  });
  await rollAndWait(page);
  // A sudden change shows at most three: old colors, new colors, empty buffer.
  expect(await page.evaluate(() => window.__frames)).toBeGreaterThan(3);
  expect(errors).toEqual([]);
});

test("animated and static d4 rolls keep 3D faces aligned with the RNG", async ({
  page,
}) => {
  const errors = collectErrors(page);
  // Four d4s: forced values 4, 3, 2, 1; then four 1s for the static roll.
  await installDeterministicRng(page, [3, 2, 1, 0, 0, 0, 0, 0]);
  await page.goto("/");
  await waitForEngine(page, "3d");
  await page.evaluate(() => {
    window.__settled = [];
    document.addEventListener("dicey:settled", (event) => {
      window.__settled.push(event.detail);
    });
  });

  const pick = (sides) => page.locator(`.pick[data-n="${sides}"]`);
  await pick(20).click({ modifiers: ["Shift"] });
  for (let i = 0; i < 4; i++) await pick(4).click();
  await expect(page.locator("#formula")).toHaveText("4d4");

  await rollAndWait(page);
  await expect(page.locator("#total")).toHaveText("10");
  await expect(page.locator("#breakdown")).toHaveText("4 + 3 + 2 + 1");
  const animated = await page.evaluate(() => window.__settled[0]);
  expect(animated.mode).toBe("3d");
  expect(animated.engineResult.sets[0].rolls.map((roll) => roll.value)).toEqual([
    4, 3, 2, 1,
  ]);
  expect(animated.engineResult.sets[0].rolls.every((r) => r.reason === "forced")).toBe(
    true,
  );
  expect(await waitForEngine(page)).toBe("3d");
  await expect(page.locator("#dice3d canvas")).toBeVisible();

  // Reduced motion: same four d4s, forced to 1, static pose, still validated.
  await page.emulateMedia({ reducedMotion: "reduce" });
  const started = Date.now();
  await page.click("#roll");
  await waitForSettled(page);
  expect(Date.now() - started).toBeLessThan(2500);
  await expect(page.locator("#total")).toHaveText("4");
  await expect(page.locator("#breakdown")).toHaveText("1 + 1 + 1 + 1");
  const staticRoll = await page.evaluate(() => window.__settled[1]);
  expect(staticRoll.mode).toBe("3d");
  expect(staticRoll.engineResult.sets[0].rolls.map((roll) => roll.value)).toEqual([
    1, 1, 1, 1,
  ]);
  expect(await waitForEngine(page)).toBe("3d");

  expect(errors).toEqual([]);
});

test("3D d4 dice draw their numbers at spawn and at the color reveal", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await page.addInitScript(() => {
    window.__drawn = [];
    const original = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function fillText(text, ...args) {
      window.__drawn.push(text);
      return original.call(this, text, ...args);
    };
  });
  await installDeterministicRng(page, [3]);
  await page.goto("/");
  await waitForEngine(page, "3d");
  await page.locator('.pick[data-n="20"]').click({ modifiers: ["Shift"] });
  await page.locator('.pick[data-n="4"]').click();
  await page.evaluate(() => {
    window.__drawn = [];
  });
  await rollAndWait(page);

  // Each full d4 paint draws a digit 3 times on the color and bump canvases.
  // Spawn plus reveal is 12; a forced face swap alone would only reach 6.
  const drawn = await page.evaluate(() => window.__drawn);
  for (const digit of ["1", "2", "3", "4"]) {
    expect(drawn.filter((text) => text === digit).length).toBeGreaterThanOrEqual(12);
  }

  expect(errors).toEqual([]);
});

test("sound mute toggles and persists across reloads", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto("/");
  await waitForEngine(page, "3d");

  const sound = page.locator("#soundBtn");
  await expect(sound).toBeVisible();
  await expect(sound).toHaveAttribute("aria-pressed", "false");
  await expect(sound).toHaveAttribute("aria-label", "Mute sounds");
  await expect(sound).toHaveAttribute("data-muted", "false");

  await sound.click();
  await expect(sound).toHaveAttribute("aria-pressed", "true");
  await expect(sound).toHaveAttribute("aria-label", "Unmute sounds");
  await expect(sound).toHaveAttribute("data-muted", "true");
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem("dicey.v1")).muted),
  ).toBe(true);

  await page.reload();
  await waitForEngine(page, "3d");
  await expect(page.locator("#soundBtn")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#soundBtn")).toHaveAttribute("data-muted", "true");

  await page.locator("#soundBtn").click();
  await expect(page.locator("#soundBtn")).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem("dicey.v1")).muted),
  ).toBe(false);

  expect(errors).toEqual([]);
});

test("DeviceMotion shake casts, gentle motion does not", async ({ page }) => {
  const errors = collectErrors(page);
  await installDeterministicRng(page, [19]);
  await disableMotionPermission(page);
  await page.goto("/");
  await waitForEngine(page, "3d");

  // Gentle motion is ignored.
  await dispatchMotion(page, 4);
  await page.waitForTimeout(90);
  await dispatchMotion(page, -4);
  await page.waitForTimeout(150);
  await expect(page.locator("html")).toHaveAttribute("data-rolling", "false");
  await expect(page.locator("#total")).toHaveText("");

  // Two strong jolts inside the window cast the roll.
  await dispatchMotion(page, 15);
  await page.waitForTimeout(90);
  await dispatchMotion(page, -15);
  await expect(page.locator("html")).toHaveAttribute("data-rolling", "true");
  await waitForSettled(page);
  await expect(page.locator("#total")).toHaveText("20");
  await expect(page.locator(".verdict")).toHaveText("Natural 20");
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem("dicey.v1")).history,
    ),
  ).toHaveLength(1);

  expect(errors).toEqual([]);
});

test.describe("touch motion permission", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 780 } });

  test("Enable shake requests permission on tap and then shakes", async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await installDeterministicRng(page, [19]);
    await mockMotionPermission(page, "granted");
    await page.goto("/");
    await waitForEngine(page, "3d");

    const enable = page.locator("#enableShake");
    await expect(enable).toBeVisible();
    await enable.click();
    await expect(enable).toBeHidden();
    expect(await page.evaluate(() => window.__motionPermissionCalls)).toBe(1);
    await expect(page.locator("#announce")).toHaveText(
      "Shake to cast enabled.",
    );

    await dispatchMotion(page, 15);
    await page.waitForTimeout(90);
    await dispatchMotion(page, -15);
    await expect(page.locator("html")).toHaveAttribute("data-rolling", "true");
    await waitForSettled(page);
    await expect(page.locator("#total")).toHaveText("20");

    expect(errors).toEqual([]);
  });

  test("denied permission hides the button and disables sensor shake", async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await mockMotionPermission(page, "denied");
    await page.goto("/");
    await waitForEngine(page, "3d");

    const enable = page.locator("#enableShake");
    await expect(enable).toBeVisible();
    await enable.click();
    await expect(enable).toBeHidden();
    await expect(page.locator("#announce")).toHaveText(
      "Motion access denied. Use the Roll button.",
    );

    await dispatchMotion(page, 15);
    await page.waitForTimeout(90);
    await dispatchMotion(page, -15);
    await page.waitForTimeout(150);
    await expect(page.locator("html")).toHaveAttribute("data-rolling", "false");
    await expect(page.locator("#total")).toHaveText("");
    expect(await page.evaluate(() => localStorage.getItem("dicey.v1"))).toBeNull();

    expect(errors).toEqual([]);
  });
});

test("Pointer shake casts on the tray via rapid back-and-forth drag", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await installDeterministicRng(page, [19]);
  await disableMotionPermission(page);
  await page.goto("/");
  await waitForEngine(page, "3d");

  const box = await page.locator("#tray").boundingBox();
  const centerX = box.x + box.width / 2;
  const centerY = box.y + box.height / 2;

  // Single-direction drag does not cast.
  await page.mouse.move(centerX - 40, centerY);
  await page.mouse.down();
  await page.mouse.move(centerX + 50, centerY, { steps: 4 });
  await page.mouse.up();
  await page.waitForTimeout(100);
  await expect(page.locator("html")).toHaveAttribute("data-rolling", "false");

  await page.mouse.move(centerX - 40, centerY);
  await page.mouse.down();
  for (let i = 0; i < 8; i++) {
    await page.mouse.move(centerX + (i % 2 === 0 ? 40 : -40), centerY, {
      steps: 2,
    });
    await page.waitForTimeout(30);
  }
  await page.mouse.up();
  await expect(page.locator("html")).toHaveAttribute("data-rolling", "true");
  await waitForSettled(page);
  await expect(page.locator("#total")).toHaveText("20");

  expect(errors).toEqual([]);
});

test("reduced motion skips the tumble and shows static 3D dice immediately", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await installDeterministicRng(page, [0, 19]);
  await page.goto("/");
  await waitForEngine(page, "3d");
  await page.evaluate(() => {
    window.__settled = [];
    document.addEventListener("dicey:settled", (event) => {
      window.__settled.push(event.detail);
    });
  });

  let started = Date.now();
  await page.click("#roll");
  await waitForSettled(page);
  expect(Date.now() - started).toBeLessThan(2500);
  await expect(page.locator("#total")).toHaveText("1");
  await expect(page.locator(".verdict")).toHaveText("Natural 1");
  await expect(page.locator("#total")).not.toHaveClass(/pop/);
  await expect(page.locator("#dice3d canvas")).toBeVisible();
  await expect(page.locator("#tray2d")).toBeHidden();
  const firstEvent = await page.evaluate(() => window.__settled[0]);
  expect(firstEvent.engineResult.sets[0].rolls[0]).toMatchObject({
    type: "d20",
    value: 1,
    label: "1",
    reason: "forced",
  });

  // The host data-motion="reduce" override takes the same static path.
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.evaluate(() => {
    document.documentElement.setAttribute("data-motion", "reduce");
  });
  started = Date.now();
  await page.click("#roll");
  await waitForSettled(page);
  expect(Date.now() - started).toBeLessThan(2500);
  await expect(page.locator("#total")).toHaveText("20");
  await expect(page.locator(".verdict")).toHaveText("Natural 20");
  await expect(page.locator("#total")).not.toHaveClass(/pop/);
  const secondEvent = await page.evaluate(() => window.__settled[1]);
  expect(secondEvent.engineResult.sets[0].rolls[0]).toMatchObject({
    type: "d20",
    value: 20,
    label: "20",
    reason: "forced",
  });

  expect(errors).toEqual([]);
});

test("no WebGL falls back to 2D SVG dice with full results", async ({ page }) => {
  const errors = collectErrors(page);
  await disableWebGL(page);
  await installDeterministicRng(page, [19]);
  await page.goto("/");

  expect(await waitForEngine(page, "2d")).toBe("2d");
  await expect(page.locator("#soundBtn")).toBeHidden();
  await expect(page.locator("#dice3d")).toBeHidden();
  await expect(page.locator("#tray2d")).toBeVisible();
  await expect(page.locator("#empty")).toBeVisible();

  // Read as soon as the die appears, while it is still tumbling.
  const tumblingClass = await page.evaluate(async () => {
    document.querySelector("#roll").click();
    while (!document.querySelector("#tray2d .die")) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    return document.querySelector("#tray2d .die").className;
  });
  expect(tumblingClass).toBe("die tumbling");
  await waitForSettled(page);
  await expect(page.locator("#total")).toHaveText("20");
  await expect(page.locator(".verdict")).toHaveText("Natural 20");
  await expect(page.locator("#tray2d .die")).toHaveCount(1);
  await expect(page.locator("#tray2d .die")).toHaveClass(/max/);
  await expect(page.locator("#tray2d .die svg text")).toHaveText("20");
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem("dicey.v1")).history,
    ),
  ).toHaveLength(1);

  expect(errors).toEqual([]);
});

test("theme tokens work in dark/light mode and live host token changes keep rolling", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await installDeterministicRng(page, [19, 19, 19]);
  await page.goto("/");

  await expect(page.locator("body")).toHaveCSS(
    "background-color",
    "rgb(41, 37, 36)",
  );
  await waitForEngine(page, "3d");
  await page.click("#roll");
  await waitForSettled(page);
  await expect(page.locator("#total")).toHaveText("20");
  await expect(page.locator(".verdict")).toHaveText("Natural 20");

  await page.emulateMedia({ colorScheme: "light" });
  await expect(page.locator("body")).toHaveCSS(
    "background-color",
    "rgb(255, 255, 255)",
  );
  await page.waitForTimeout(250);
  await page.click("#roll");
  await waitForSettled(page);
  await expect(page.locator("#total")).toHaveText("20");

  await page.evaluate(() => {
    document.documentElement.style.setProperty(
      "--maibuk-color-primary",
      "#10b981",
    );
  });
  await page.waitForTimeout(250);
  await page.click("#roll");
  await waitForSettled(page);
  await expect(page.locator("#total")).toHaveText("20");
  expect(await waitForEngine(page, "3d")).toBe("3d");

  expect(errors).toEqual([]);
});

// Opaque pixels are dice (shadows are translucent), so an opaque pixel on the
// canvas border means a die is cut off.
async function readTray(page) {
  return page.evaluate(() => {
    const source = document.querySelector("#dice3d canvas");
    const copy = document.createElement("canvas");
    const w = (copy.width = source.width);
    const h = (copy.height = source.height);
    const ctx = copy.getContext("2d");
    ctx.drawImage(source, 0, 0);
    const { data } = ctx.getImageData(0, 0, w, h);
    let dicePixels = 0;
    let clippedPixels = 0;
    for (let i = 0; i < w * h; i++) {
      if (data[i * 4 + 3] < 250) continue;
      dicePixels++;
      const x = i % w;
      const y = Math.floor(i / w);
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) clippedPixels++;
    }
    const tray = document.querySelector("#tray");
    const roll = document.querySelector("#roll").getBoundingClientRect();
    return {
      dicePixels,
      clippedPixels,
      canvasFits: w === tray.clientWidth && h === tray.clientHeight,
      rollVisible: roll.bottom <= innerHeight && roll.right <= innerWidth,
    };
  });
}

for (const [name, viewport, perType] of [
  ["small phone", { width: 320, height: 480 }, 1],
  ["small phone, big pool", { width: 320, height: 480 }, 6],
  ["small phone, full pool", { width: 320, height: 480 }, 12],
  ["landscape phone", { width: 568, height: 320 }, 2],
]) {
  test(`every die stays visible: ${name}`, async ({ page }) => {
    test.slow();
    const errors = collectErrors(page);
    page.on("console", (m) => m.type() === "warning" && /3D/.test(m.text()) && errors.push(m.text()));
    await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, options) {
        return original.call(this, type, { ...options, preserveDrawingBuffer: true });
      };
    });
    await page.setViewportSize(viewport);
    await page.goto("/");
    await waitForEngine(page, "3d");
    await page.locator('.pick[data-n="20"]').click({ modifiers: ["Shift"] });
    for (const sides of [4, 6, 8, 10, 12, 20, 100]) {
      for (let i = 0; i < perType; i++) {
        await page.locator(`.pick[data-n="${sides}"]`).click();
      }
    }

    const expectAllVisible = async () => {
      await expect
        .poll(() => readTray(page))
        .toMatchObject({ clippedPixels: 0, canvasFits: true, rollVisible: true });
      expect((await readTray(page)).dicePixels).toBeGreaterThan(200);
    };

    for (let i = 0; i < 2; i++) {
      await rollAndWait(page);
      expect(errors).toEqual([]);
      await expectAllVisible();
    }
    await page.locator("#tray").screenshot({
      path: test.info().outputPath("tray.png"),
    });

    // Rotating mid-roll must not break the roll or hide the dice.
    await page.click("#roll");
    await page.waitForTimeout(300);
    await page.setViewportSize({ width: viewport.height, height: viewport.width });
    await waitForSettled(page);
    expect(await waitForEngine(page)).toBe("3d");
    await expectAllVisible();
    expect(errors).toEqual([]);
  });
}

test("3D dice are lit brightly and rendered at the screen's pixel density", async ({
  browser,
}) => {
  const context = await browser.newContext({
    baseURL: test.info().project.use.baseURL,
    colorScheme: "light",
    deviceScaleFactor: 2,
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  const errors = collectErrors(page);
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, options) {
      return original.call(this, type, { ...options, preserveDrawingBuffer: true });
    };
  });
  await installDeterministicRng(page, [9]);
  await page.goto("/");
  await waitForEngine(page, "3d");
  await rollAndWait(page);

  const { density, dice, bright, shadow } = await page.evaluate(() => {
    const source = document.querySelector("#dice3d canvas");
    const copy = document.createElement("canvas");
    copy.width = source.width;
    copy.height = source.height;
    const ctx = copy.getContext("2d");
    ctx.drawImage(source, 0, 0);
    const { data } = ctx.getImageData(0, 0, copy.width, copy.height);
    let dice = 0;
    let bright = 0;
    let shadow = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] > 250) {
        dice++;
        if (data[i] > 225) bright++;
      } else if (data[i + 3] > 40) shadow++;
    }
    return { density: source.width / source.clientWidth, dice, bright, shadow };
  });
  expect(density).toBeCloseTo(2, 1);
  expect(dice).toBeGreaterThan(1000);
  // White dice were a flat grey (about 200) while the spotlight reached nothing.
  expect(bright / dice).toBeGreaterThan(0.3);
  expect(shadow).toBeGreaterThan(500);
  expect(errors).toEqual([]);
  await context.close();
});
