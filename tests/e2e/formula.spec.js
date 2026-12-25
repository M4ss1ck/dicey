import { test, expect } from "@playwright/test";
import {
  collectErrors,
  disableWebGL,
  installDeterministicRng,
  rollAndWait,
  waitForEngine,
  waitForSettled,
} from "./helpers.js";

const formula = (page) => page.locator("#formula");
const odds = (page) => page.locator("#odds");

async function open(page, faces = [1]) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await installDeterministicRng(
    page,
    faces.map((face) => face - 1),
  );
  await page.goto("/");
  await waitForEngine(page);
}

test("typing an advantage check rolls it, and it survives a reload", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await open(page, [8, 20]);
  await page.evaluate(() => {
    document.addEventListener("dicey:settled", (event) => {
      window.__settled = event.detail;
    });
  });

  await formula(page).fill("adv+5>=15");
  await expect(odds(page)).toHaveText(
    "min 6 · avg 18.8 · max 25 · 79.8% success",
  );
  await expect(page.locator('.pick[data-n="20"]')).toHaveAttribute(
    "data-count",
    "2",
  );
  await expect(page.locator("#modVal")).toHaveText("+5");
  await formula(page).press("Enter");
  await waitForSettled(page);

  await expect(formula(page)).toHaveValue("2d20kh1 + 5 >= 15");
  await expect(formula(page)).not.toBeFocused();
  await expect(page.locator("#total")).toHaveText("25");
  await expect(page.locator(".verdicts")).toHaveText("Natural 20 · Success");
  await expect(page.locator("#breakdown s")).toHaveText("8");
  await expect(page.locator("#announce")).toHaveText(
    "2d20kh1 + 5 >= 15: 25, Natural 20, Success",
  );
  const settled = await page.evaluate(() => window.__settled);
  expect(settled).toMatchObject({ mode: "3d", total: 25, success: true });
  expect(settled.dice.map((die) => die.style)).toEqual(["out", "max"]);

  await page.reload();
  await waitForEngine(page);
  await expect(formula(page)).toHaveValue("2d20kh1 + 5 >= 15");
  await page.click("#histBtn");
  await expect(page.locator("#history li")).toContainText("2d20kh1 + 5 >= 15");
  expect(errors).toEqual([]);
});

test("typing never triggers the global shortcuts", async ({ page }) => {
  await open(page);
  await formula(page).fill("");
  await expect(page.locator("#roll")).toBeDisabled();
  await formula(page).pressSequentially("2d6r1 + 3 - 1x");
  await expect(formula(page)).toHaveValue("2d6r1 + 3 - 1x");
  await formula(page).press("Backspace");
  await expect(formula(page)).toHaveValue("2d6r1 + 3 - 1");
  await expect(page.locator("html")).toHaveAttribute("data-rolling", "false");
  await expect(page.locator("#modVal")).toHaveText("+2");
});

test("bad notation explains itself, blocks rolling and keeps the last good formula", async ({
  page,
}) => {
  await open(page);
  await formula(page).fill("1d6 + 2");
  await formula(page).fill("1d7");
  await expect(odds(page)).toContainText("There is no d7");
  await expect(page.locator("#roll")).toBeDisabled();
  // Not marked as wrong while still typing.
  await expect(formula(page)).toHaveAttribute("aria-invalid", "false");
  await formula(page).press("Enter");
  await expect(formula(page)).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#announce")).toContainText("There is no d7");
  await expect(page.locator("html")).toHaveAttribute("data-rolling", "false");

  // Buttons continue from the last valid formula.
  await page.locator('.pick[data-n="4"]').click();
  await expect(formula(page)).toHaveValue("1d4 + 1d6 + 2");
  await expect(formula(page)).toHaveAttribute("aria-invalid", "false");
  await expect(page.locator("#roll")).toBeEnabled();

  // Leaving the input also marks the mistake.
  await formula(page).fill("nope");
  await formula(page).blur();
  await expect(formula(page)).toHaveAttribute("aria-invalid", "true");
  await formula(page).press("Escape");
  await expect(formula(page)).toHaveValue("1d4 + 1d6 + 2");
});

test("buttons edit the typed formula", async ({ page }) => {
  await open(page);
  await formula(page).fill("4d6kh3");
  await page.locator('.pick[data-n="6"]').click();
  await page.click("#modUp");
  await expect(formula(page)).toHaveValue("4d6kh3 + 1d6 + 1");
  await page.locator('.pick[data-n="6"]').click({ button: "right" });
  await expect(formula(page)).toHaveValue("4d6kh3 + 1");
  await page.locator('.pick[data-n="6"]').click({ button: "right" });
  await expect(formula(page)).toHaveValue("");
});

test("help opens from the button left of the input and its examples can be used", async ({
  page,
}) => {
  await open(page, [3]);
  const help = page.locator("#help");
  const button = page.locator("#helpBtn");
  const [helpBox, inputBox] = await Promise.all([
    button.boundingBox(),
    formula(page).boundingBox(),
  ]);
  expect(helpBox.x + helpBox.width).toBeLessThanOrEqual(inputBox.x);

  await button.click();
  await expect(help).toBeVisible();
  await expect(button).toHaveAttribute("aria-expanded", "true");
  const examples = help.locator(".example");
  for (let i = 0; i < (await examples.count()); i++) {
    await examples.nth(i).click();
    await expect(page.locator("#roll")).toBeEnabled();
  }
  await help.getByRole("button", { name: "Use 4d6kh3" }).click();
  await expect(formula(page)).toHaveValue("4d6kh3");

  // Only one panel is open at a time, and rolling shows the tray again.
  await page.click("#histBtn");
  await expect(help).toBeHidden();
  await button.click();
  await expect(page.locator("#history")).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(help).toBeHidden();
  await expect(button).toBeFocused();
  await button.click();
  await rollAndWait(page);
  await expect(help).toBeHidden();
  await expect(page.locator("#total")).toHaveText("9");
});

// Counts canvas pixels that only a see-through die produces: solid dice are
// opaque and shadows stay below alpha 82, leaving just thin die outlines.
async function ghostPixels(page) {
  return page.evaluate(() => {
    const source = document.querySelector("#dice3d canvas");
    const copy = document.createElement("canvas");
    copy.width = source.width;
    copy.height = source.height;
    const ctx = copy.getContext("2d");
    ctx.drawImage(source, 0, 0);
    const { data } = ctx.getImageData(0, 0, copy.width, copy.height);
    let ghost = 0;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] > 86 && data[i] < 240) ghost++;
    }
    return ghost;
  });
}

for (const reducedMotion of ["reduce", "no-preference"]) {
  test(`dropped 3D dice turn see-through (motion: ${reducedMotion})`, async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, options) {
        return original.call(this, type, {
          ...options,
          preserveDrawingBuffer: true,
        });
      };
    });
    await open(page, [8, 15, 8, 15, 8, 15]);
    await page.emulateMedia({ reducedMotion });
    await formula(page).fill("2d20");
    await rollAndWait(page);
    expect(await ghostPixels(page)).toBeLessThan(5000);
    await formula(page).fill("adv");
    await rollAndWait(page);
    await expect.poll(() => ghostPixels(page)).toBeGreaterThan(10000);

    // The ghost look must not leak into the next roll.
    await formula(page).fill("2d20");
    await rollAndWait(page);
    expect(await ghostPixels(page)).toBeLessThan(5000);
    expect(await waitForEngine(page)).toBe("3d");
    expect(errors).toEqual([]);
  });
}

test("the 2D fallback dims dropped dice", async ({ page }) => {
  await disableWebGL(page);
  await open(page, [8, 15]);
  await formula(page).fill("adv");
  await rollAndWait(page);
  const dice = page.locator("#tray2d .die");
  await expect(dice.nth(0)).toHaveCSS("opacity", "0.35");
  await expect(dice.nth(1)).toHaveCSS("opacity", "1");
});

test("a roll with every extra die stays in 3D", async ({ page }) => {
  test.slow();
  const errors = collectErrors(page);
  // Always the highest face, so every die explodes to its limit.
  await open(page, [6]);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await formula(page).fill("12d6!");
  await rollAndWait(page);
  await expect(page.locator("#total")).toHaveText("432");
  expect(await waitForEngine(page)).toBe("3d");
  expect(errors).toEqual([]);
});
