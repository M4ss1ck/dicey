import { buildPalette } from "./domain/palette.js";

// Resolves theme tokens through a probe element's computed `color`, so
// light-dark()/color-mix()/host CSS variables all resolve to real colors.
export function readPalette(doc = document) {
  const probe = doc.createElement("span");
  probe.setAttribute("aria-hidden", "true");
  probe.style.cssText =
    "position:absolute;left:-9999px;top:-9999px;width:0;height:0;visibility:hidden;pointer-events:none;";
  (doc.body || doc.documentElement).appendChild(probe);

  const resolve = (token, fallback) => {
    probe.style.color = "";
    probe.style.color = `var(${token})`;
    const value = getComputedStyle(probe).color;
    return value || fallback;
  };

  const tokens = {
    bg: resolve("--bg", "rgb(255, 255, 255)"),
    fg: resolve("--fg", "rgb(28, 25, 23)"),
    line: resolve("--line", "rgb(214, 211, 209)"),
    accent: resolve("--accent", "rgb(59, 130, 246)"),
    onAccent: resolve("--on-accent", "rgb(0, 0, 0)"),
    danger: resolve("--danger", "rgb(239, 68, 68)"),
  };

  probe.remove();
  return buildPalette(tokens);
}
