import { expect } from "@playwright/test";

export function collectErrors(page) {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
}

// Fills the crypto RNG buffer with the given uint32 values in order. Values are
// chosen below every rejection limit in these tests, so each die consumes one.
export async function installDeterministicRng(page, values) {
  await page.addInitScript((rawValues) => {
    let index = 0;
    const fill = (buffer) => {
      if (buffer instanceof Uint32Array) {
        for (let i = 0; i < buffer.length; i++) {
          buffer[i] = rawValues[Math.min(index++, rawValues.length - 1)];
        }
      } else {
        for (let i = 0; i < buffer.length; i++) {
          buffer[i] = 0;
        }
      }
      return buffer;
    };
    Object.defineProperty(Crypto.prototype, "getRandomValues", {
      configurable: true,
      writable: true,
      value: fill,
    });
  }, values);
}

export async function disableWebGL(page) {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function getContext(type, ...args) {
      if (typeof type === "string" && type.toLowerCase().includes("webgl")) {
        return null;
      }
      return original.call(this, type, ...args);
    };
  });
}

export async function disableMotionPermission(page) {
  await page.addInitScript(() => {
    Object.defineProperty(DeviceMotionEvent, "requestPermission", {
      configurable: true,
      value: undefined,
    });
  });
}

export async function mockMotionPermission(page, result) {
  await page.addInitScript((permissionResult) => {
    window.__motionPermissionCalls = 0;
    Object.defineProperty(DeviceMotionEvent, "requestPermission", {
      configurable: true,
      value: () => {
        window.__motionPermissionCalls += 1;
        return Promise.resolve(permissionResult);
      },
    });
  }, result);
}

export async function waitForEngine(page, expected) {
  await page.waitForFunction(
    () => {
      const engine = document.documentElement.dataset.engine;
      return engine === "3d" || engine === "2d";
    },
    null,
    { timeout: 20_000 },
  );
  const engine = await page.evaluate(
    () => document.documentElement.dataset.engine,
  );
  if (expected) expect(engine).toBe(expected);
  return engine;
}

export async function waitForSettled(page) {
  await page.waitForFunction(
    () => {
      const total = document.querySelector("#total")?.textContent?.trim() ?? "";
      return (
        document.documentElement.dataset.rolling === "false" &&
        total !== "" &&
        total !== "…"
      );
    },
    null,
    { timeout: 30_000 },
  );
}

export async function rollAndWait(page) {
  await page.click("#roll");
  await waitForSettled(page);
}

export async function dispatchMotion(page, x, y = 0, z = 0) {
  await page.evaluate(
    ({ x, y, z }) => {
      const event = new Event("devicemotion");
      Object.defineProperty(event, "acceleration", {
        value: { x, y, z },
      });
      window.dispatchEvent(event);
    },
    { x, y, z },
  );
}

export async function blurActiveElement(page) {
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  });
}
