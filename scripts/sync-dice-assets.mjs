// Copies the runtime textures and sounds shipped by @iagows/3d-dice-ts into
// public/dice-box so the Vite build and dev server can serve them at /dice-box/.
// Runs on postinstall, dev and build; public/dice-box is generated, not tracked.
import { cpSync, existsSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const source = resolve(root, "node_modules/@iagows/3d-dice-ts/public");
const target = resolve(root, "public/dice-box");

if (!existsSync(source)) {
  console.error(`[sync-dice-assets] Missing ${source}. Run npm install first.`);
  process.exit(1);
}

rmSync(target, { recursive: true, force: true });
cpSync(source, target, { recursive: true });
