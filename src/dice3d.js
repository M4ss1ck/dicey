// The ONLY module that imports the 3D dice engine (@iagows/3d-dice-ts).
// The app talks to the 3D tray exclusively through rollDice() and the small
// lifecycle methods returned below, so swapping engines later means rewriting
// this adapter (plus the engine-specific pure notation helpers) only.

import DiceBox from "@iagows/3d-dice-ts";
import {
  assertEngineFaces,
  buildRollNotation,
  colorsForEntries,
  d4LabelShift,
} from "./domain/percentile.js";

const MATERIAL_MODE = "none";
const BASE_SCALE = 140;
// three r184 uses physical light units; these intensities match the tuned
// look of the library demo under its neutral spotlight and hemisphere light.
const SPOTLIGHT_INTENSITY = 30;
const HEMI_INTENSITY = 2.0;

function resolveAssetPath() {
  return new URL("dice-box/", document.baseURI).href;
}

export function createDice3DStage({
  container,
  getPalette,
  muted = false,
  onContextLost = () => {},
}) {
  let box = null;
  let initPromise = null;
  let ready = false;
  let destroyed = false;
  let mutedState = muted;
  let themeCounter = 0;
  let resizePatched = false;
  let canvas = null;
  let contextLostHandler = null;
  let pendingRollReject = null;
  let themeChain = Promise.resolve();

  if (!container.id) container.id = "dice3d";

  function tuneFactory() {
    if (!box?.DiceFactory) return;
    box.DiceFactory.material_options = {
      ...box.DiceFactory.material_options,
      color: 0xffffff,
      specular: 0x666666,
      shininess: 30,
    };
    box.DiceFactory.materials_cache = {};
  }

  // The engine builds its texture cache key for a d4 face from `label.src`, which
  // is undefined for text, so every face shares one entry and shows the blank
  // "0" label. Never cache d4 materials.
  function patchD4Labels() {
    const factory = box.DiceFactory;
    const original = factory.createMaterials.bind(factory);
    factory.createMaterials = (type, size, margin, useCache, ...rest) =>
      original(type, size, margin, type.shape === "d4" ? false : useCache, ...rest);
  }

  function tuneLights() {
    const scene = box?.sceneManager;
    if (!scene?.light || !scene?.lightAmb) return;
    scene.light.color.setRGB(1, 1, 1);
    scene.light.intensity = SPOTLIGHT_INTENSITY;
    scene.lightAmb.color.setRGB(1, 1, 1);
    scene.lightAmb.groundColor.setRGB(0.78, 0.78, 0.78);
    scene.lightAmb.intensity = HEMI_INTENSITY;
    scene.render();
  }

  function patchResize() {
    const scene = box?.sceneManager;
    if (!scene || resizePatched) return;
    resizePatched = true;
    const original = scene.applyResize.bind(scene);
    scene.applyResize = (ctx) => {
      original({ ...ctx, colorSpotlight: 0xffffff, lightIntensity: HEMI_INTENSITY });
      tuneLights();
    };
  }

  async function applyPalette(palette) {
    if (!box || !ready || destroyed) return;
    const baseColorset = {
      ...palette.base,
      name: `dicey-base-${++themeCounter}`,
    };
    await box.updateConfig({
      theme: {
        surface: "green-felt",
        colorset: "white",
        customColorset: baseColorset,
        texture: "",
        material: MATERIAL_MODE,
      },
    });
    if (destroyed) return;
    tuneFactory();
  }

  function init() {
    if (initPromise) return initPromise;
    initPromise = (async () => {
      const palette = getPalette();
      const baseColorset = {
        ...palette.base,
        name: `dicey-base-${++themeCounter}`,
      };
      box = new DiceBox(`#${container.id}`, {
        assetPath: resolveAssetPath(),
        // Always load the audio clips so unmuting later works without reload;
        // mute is applied right after initialize via updateConfig({ sounds }).
        sounds: true,
        volume: 100,
        shadows: true,
        color_spotlight: 0xffffff,
        light_intensity: HEMI_INTENSITY,
        baseScale: BASE_SCALE,
        showParticle: false,
        theme: {
          surface: "green-felt",
          colorset: "white",
          customColorset: baseColorset,
          texture: "",
          material: MATERIAL_MODE,
        },
      });

      try {
        await box.initialize();
      } catch (error) {
        try {
          box.destroy();
        } catch {}
        box = null;
        throw error;
      }

      if (destroyed) {
        try {
          box.destroy();
        } catch {}
        box = null;
        return;
      }

      tuneFactory();
      patchD4Labels();
      tuneLights();
      patchResize();
      await box.updateConfig({ sounds: !mutedState });

      canvas = box.sceneManager.domElement;
      contextLostHandler = (event) => {
        event.preventDefault?.();
        if (destroyed) return;
        if (pendingRollReject) {
          const reject = pendingRollReject;
          pendingRollReject = null;
          reject(new Error("WebGL context lost"));
        }
        onContextLost();
      };
      canvas.addEventListener("webglcontextlost", contextLostHandler, false);

      ready = true;
    })();
    return initPromise;
  }

  function loadColorSets(colors) {
    return Promise.all(
      colors.map((color) =>
        color ? box.DiceColors.loadDieColorSet(color, box.theme.material) : undefined,
      ),
    );
  }

  // Repaints settled dice with their max/min colors. The engine only colors
  // dice at spawn, which would give the result away before they land.
  function revealColors(entries, colorSets) {
    const factory = box.DiceFactory;
    box.diceList.forEach((die, index) => {
      if (!colorSets[index]) return;
      const type = factory.get(die.notation.type);
      // Forcing a d4 face rotates its labels, which live in the materials, so
      // the repaint has to repeat that rotation. Other dice swap geometry only.
      const shift =
        type.shape === "d4"
          ? d4LabelShift(die.result[0].value, entries[index].token)
          : 0;
      die.style = factory.resolveStyle(colorSets[index]);
      die.material = factory.createMaterials(
        type,
        factory.baseScale / 2,
        1,
        true,
        shift,
        die.style,
      );
    });
  }

  async function staticRoll(notation, colorSets) {
    const notationVectors = box.startClickThrow(notation);
    if (!notationVectors) throw new Error("Could not build 3D dice vectors");
    box.notationVectors = notationVectors;

    notationVectors.vectors.forEach((vector, index) => {
      if (colorSets[index]) vector.colorSet = colorSets[index];
    });

    box.clearDice();
    for (const vector of notationVectors.vectors) box.spawnDice(vector);
    box.simulateThrow();

    const forced = notationVectors.result ?? [];
    for (let i = 0; i < forced.length; i++) {
      const die = box.diceList[i];
      if (!die) continue;
      if (String(die.getLastValue().value) === String(forced[i])) continue;
      box.swapDiceFace(die, forced[i]);
    }
    for (const die of box.diceList) die.storeRolledValue?.("forced");

    box.rolling = false;
    box.animstate = "afterthrow";
    box.running = false;
    box.sceneManager.syncBodies();
    box.sceneManager.render();
  }

  // The single entry point the app uses to present a roll. Values in `dice`
  // are already decided by the app's RNG; the engine only presents them.
  async function rollDice({ dice, reducedMotion = false, palette }) {
    if (destroyed) throw new Error("Dice stage destroyed");
    await init();
    if (destroyed || !box) throw new Error("Dice stage destroyed");

    const { notation, entries } = buildRollNotation(dice);
    if (!entries.length) return { engineResult: null };

    const themePalette = palette ?? getPalette();
    // Loaded before the throw so the reveal is synchronous once dice settle.
    const colorSets = await loadColorSets(colorsForEntries(entries, themePalette));
    if (destroyed || !box) throw new Error("Dice stage destroyed");

    if (reducedMotion) {
      await staticRoll(notation, colorSets);
      const staticResult = box.getDiceResults();
      assertEngineFaces(entries, staticResult);
      return { engineResult: staticResult };
    }

    await new Promise((resolve, reject) => {
      pendingRollReject = reject;
      box.roll(notation).then(
        (result) => {
          if (pendingRollReject === reject) pendingRollReject = null;
          resolve(result);
        },
        (error) => {
          if (pendingRollReject === reject) pendingRollReject = null;
          reject(error);
        },
      );
    });
    if (destroyed || !box) throw new Error("Dice stage destroyed");
    // The engine's d4 face-swap path leaves the pre-swap result entry in place,
    // so refresh every die from its final geometry/orientation before trusting
    // the reported faces (same refresh the static reduced-motion path uses).
    for (const die of box.diceList) die.storeRolledValue?.("forced");
    const engineResult = box.getDiceResults();
    assertEngineFaces(entries, engineResult);
    revealColors(entries, colorSets);
    tuneLights();
    return { engineResult };
  }

  async function setMuted(nextMuted) {
    mutedState = Boolean(nextMuted);
    if (ready && box && !destroyed) {
      await box.updateConfig({ sounds: !mutedState });
    }
  }

  function setTheme(palette) {
    if (!palette) return themeChain;
    themeChain = themeChain
      .catch(() => {})
      .then(() => applyPalette(palette));
    return themeChain;
  }

  function destroy() {
    destroyed = true;
    ready = false;
    resizePatched = false;
    if (pendingRollReject) {
      const reject = pendingRollReject;
      pendingRollReject = null;
      reject(new Error("Dice stage destroyed"));
    }
    if (canvas && contextLostHandler) {
      canvas.removeEventListener("webglcontextlost", contextLostHandler, false);
    }
    canvas = null;
    contextLostHandler = null;
    if (box) {
      try {
        box.destroy();
      } catch {}
      box = null;
    }
    container.replaceChildren();
  }

  return {
    init,
    rollDice,
    setMuted,
    setTheme,
    destroy,
    isDestroyed: () => destroyed,
  };
}
