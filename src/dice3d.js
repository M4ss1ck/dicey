// The ONLY module that imports the 3D dice engine (@iagows/3d-dice-ts).
// The app talks to the 3D tray exclusively through rollDice() and the small
// lifecycle methods returned below, so swapping engines later means rewriting
// this adapter (plus the engine-specific pure notation helpers) only.

import DiceBox from "@iagows/3d-dice-ts";
import { NeutralToneMapping, PCFShadowMap } from "three";
import { createStudioEnvironment, polishGeometry, toResin } from "./diceLook.js";
import {
  assertEngineFaces,
  buildRollNotation,
  colorsForEntries,
  d4LabelShift,
} from "./domain/percentile.js";
import { coverZoom, trayZoom, zoomToFit } from "./domain/trayFit.js";

const MATERIAL_MODE = "none";
const BASE_SCALE = 140;
// The studio environment supplies the ambient light and the reflections; the
// spotlight adds direction and casts the shadows.
const SPOTLIGHT_INTENSITY = 0.9;
const HEMI_INTENSITY = 0;
const SHADOW_OPACITY = 0.32;
const SHADOW_MAP_SIZE = 2048;
const SHADOW_BLUR = 5;
// Sharp on phones and HiDPI screens without paying for 3x and 4x displays.
const MAX_PIXEL_RATIO = 2;
// Matches the max/min transition of the 2D dice in style.css.
const REVEAL_FADE_MS = 400;
// Same as the 2D dice: rerolled and dropped dice turn into ghosts.
const OUT_OPACITY = 0.35;

// Blends a repainted material from the texture it replaces. Both textures share
// the same layout, so only the colors move.
function fadeFromMap(material, previousMap, fade) {
  if (!material.map || !previousMap) return;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.previousMap = { value: previousMap };
    shader.uniforms.revealFade = fade;
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform sampler2D previousMap;\nuniform float revealFade;",
      )
      .replace(
        "#include <map_fragment>",
        "diffuseColor *= mix(texture2D(previousMap, vMapUv), texture2D(map, vMapUv), revealFade);",
      );
  };
}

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
  let world = null;
  let restingCorners = [];
  let sizeObserver = null;
  let canvas = null;
  let contextLostHandler = null;
  let pendingRollReject = null;
  let fadeFrame = 0;
  let ghostMaterials = [];
  let studio = null;
  let themeChain = Promise.resolve();

  if (!container.id) container.id = "dice3d";

  function patchFactory() {
    const factory = box.DiceFactory;
    const anisotropy = box.sceneManager.renderer.capabilities.getMaxAnisotropy();

    // The engine builds its texture cache key for a d4 face from `label.src`,
    // which is undefined for text, so every face shares one entry and shows the
    // blank "0" label. Never cache d4 materials.
    const createMaterials = factory.createMaterials.bind(factory);
    factory.createMaterials = (type, size, margin, useCache, ...rest) =>
      createMaterials(
        type,
        size,
        margin,
        type.shape === "d4" ? false : useCache,
        ...rest,
      ).map((material) => toResin(material, anisotropy));

    const { geometryBuilder } = factory;
    const createGeometry = geometryBuilder.createGeometry.bind(geometryBuilder);
    geometryBuilder.createGeometry = (...args) =>
      polishGeometry(createGeometry(...args));

    const create = factory.create.bind(factory);
    factory.create = (...args) => {
      const die = create(...args);
      if (die) die.receiveShadow = true;
      return die;
    };
  }

  function buildStudio() {
    const { renderer, scene } = box.sceneManager;
    renderer.toneMapping = NeutralToneMapping;
    renderer.shadowMap.type = PCFShadowMap;
    studio = createStudioEnvironment(renderer);
    scene.environment = studio.texture;
  }

  // The engine rebuilds its lights and desk on every resize.
  function tuneLights() {
    const { light, lightAmb, desk } = box.sceneManager;
    light.color.setRGB(1, 1, 1);
    light.intensity = SPOTLIGHT_INTENSITY;
    // One world unit is one pixel, so the default inverse square falloff would
    // leave nothing of the light by the time it reaches the tray.
    light.decay = 0;
    // Already rendered once by the engine, so drop the map at the old size.
    light.shadow.dispose();
    light.shadow.map = null;
    light.shadow.mapSize.set(SHADOW_MAP_SIZE, SHADOW_MAP_SIZE);
    light.shadow.radius = SHADOW_BLUR;
    light.shadow.bias = -0.0005;
    light.shadow.normalBias = 1;
    lightAmb.intensity = HEMI_INTENSITY;
    desk.material.opacity = SHADOW_OPACITY;
    box.sceneManager.render();
  }

  function patchResize() {
    const scene = box?.sceneManager;
    if (!scene || resizePatched) return;
    resizePatched = true;
    const original = scene.applyResize.bind(scene);
    scene.applyResize = (ctx) => {
      // The engine drops its old spotlight without freeing the shadow map.
      scene.light?.dispose();
      scene.renderer.setPixelRatio(
        Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO),
      );
      original({ ...ctx, colorSpotlight: 0xffffff, lightIntensity: HEMI_INTENSITY });
      tuneLights();
    };
  }

  // The engine maps one world unit to one pixel, so on small trays the fixed
  // size dice overflow or jam. Zoom out instead. The walls only move between
  // rolls: the engine replays a simulated throw, and moving them mid-roll (or
  // under settled dice) would change where the dice land.
  function fitTray(diceCount = null) {
    const width = container.clientWidth;
    const height = container.clientHeight;
    if (!box || !width || !height) return;
    const scene = box.sceneManager;
    const keepWorld = diceCount === null && world && box.diceList.length > 0;
    const zoom = keepWorld
      ? coverZoom(world, width, height)
      : trayZoom(diceCount ?? 1, width, height);
    // The engine works in half extents.
    const half = { x: (width * zoom) / 2, y: (height * zoom) / 2 };
    const { display } = scene;
    if (
      world &&
      display.currentWidth === width / 2 &&
      display.currentHeight === height / 2 &&
      display.containerWidth === half.x &&
      display.containerHeight === half.y
    ) {
      return;
    }
    scene.computeDisplay(half);
    if (!keepWorld) {
      box.physics.rebuildBounds(half.x, half.y);
      world = { width: width * zoom, height: height * zoom };
    }
    scene.applyResize({
      animstate: box.animstate,
      selectorDiceCount: 0,
      shadows: box.shadows,
    });
    fitCamera();
  }

  // Tall or stacked dice near a wall lean out of view in perspective. The
  // engine simulates every throw before showing it, so the resting corners are
  // known up front and the camera can back off before the dice appear.
  function fitCamera() {
    const { camera } = box.sceneManager;
    camera.zoom = 1;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    camera.zoom = zoomToFit(
      restingCorners.map((corner) => corner.clone().project(camera)),
    );
    camera.updateProjectionMatrix();
    box.sceneManager.render();
  }

  function patchSimulation() {
    const simulate = box.simulateThrow.bind(box);
    box.simulateThrow = () => {
      const { world: physicsWorld } = box.physics;
      physicsWorld.time = 0;
      simulate();
      // Dice fall asleep on elapsed world time, so the replay has to start from
      // the same clock or rounding puts them to sleep a step early or late.
      physicsWorld.time = 0;
      restingCorners = box.diceList.flatMap((die) => {
        const { position } = die.geometry.attributes;
        return Array.from({ length: position.count }, (_, i) =>
          die.position
            .clone()
            .fromBufferAttribute(position, i)
            .applyQuaternion(die.body.quaternion)
            .add(die.body.position),
        );
      });
      fitCamera();
    };
  }

  // The engine simulates a throw, then replays it on screen. The simulation
  // freezes sleeping dice after every physics step, but the replay only does so
  // once per frame. On slow devices a frame spans several steps, so the replay
  // drifts, dice land on other faces and the roll drops to 2D. Do the same
  // bookkeeping per step in both.
  function patchReplay() {
    const { physics } = box;
    const step = physics.step.bind(physics);
    let steps = 0;
    let finished = false;
    physics.step = (dt) => {
      if (box.animstate !== "throw") {
        steps = 0;
        finished = false;
        step(dt);
        return;
      }
      if (finished) return;
      box.iteration = ++steps;
      step(dt);
      finished = box.throwFinished();
      // Frames without a step also count as iterations in the engine, which
      // would trip its step limit early on high refresh rate screens.
      if (!finished) box.iteration = 0;
    };
  }

  function patchSizing() {
    // Also reached from the engine's own window resize handler.
    box.setDimensions = () => fitTray();
    fitTray();
    // The tray can change size without a window resize (total row, host page).
    sizeObserver = new ResizeObserver(() => fitTray());
    sizeObserver.observe(container);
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
    box.DiceFactory.materials_cache = {};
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

      patchFactory();
      buildStudio();
      tuneLights();
      patchResize();
      patchSizing();
      patchSimulation();
      patchReplay();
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
  function revealColors(entries, colorSets, ghosts) {
    const factory = box.DiceFactory;
    const fade = { value: 0 };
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
      const previous = die.material;
      die.material = factory.createMaterials(
        type,
        factory.baseScale / 2,
        1,
        true,
        shift,
        die.style,
      );
      die.material.forEach((material, i) =>
        fadeFromMap(material, previous[i]?.map, fade),
      );
    });
    if (colorSets.some(Boolean) || ghosts.length) runFade(fade, ghosts);
  }

  // Gives dice that do not count their own see-through materials, since the
  // factory shares the originals between dice.
  function createGhosts(entries) {
    for (const [index, die] of box.diceList.entries()) {
      if (entries[index].style !== "out") continue;
      die.material = die.material.map((material) => {
        const ghost = material.clone();
        ghost.transparent = true;
        ghostMaterials.push(ghost);
        return ghost;
      });
    }
    return ghostMaterials;
  }

  function setGhostOpacity(ghosts, progress) {
    for (const ghost of ghosts) {
      ghost.opacity = 1 - (1 - OUT_OPACITY) * progress;
    }
  }

  function disposeGhosts() {
    for (const ghost of ghostMaterials) ghost.dispose();
    ghostMaterials = [];
  }

  function runFade(fade, ghosts) {
    const start = performance.now();
    const tick = (now) => {
      const t = Math.min(1, Math.max(0, (now - start) / REVEAL_FADE_MS));
      fade.value = t * t * (3 - 2 * t);
      setGhostOpacity(ghosts, fade.value);
      box.sceneManager.render();
      fadeFrame = t < 1 ? requestAnimationFrame(tick) : 0;
    };
    fadeFrame = requestAnimationFrame(tick);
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

    cancelAnimationFrame(fadeFrame);
    box.clearDice();
    disposeGhosts();
    restingCorners = [];
    fitTray(entries.length);

    if (reducedMotion) {
      await staticRoll(notation, colorSets);
      const staticResult = box.getDiceResults();
      assertEngineFaces(entries, staticResult);
      setGhostOpacity(createGhosts(entries), 1);
      box.sceneManager.render();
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
    revealColors(entries, colorSets, createGhosts(entries));
    box.sceneManager.render();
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
    cancelAnimationFrame(fadeFrame);
    ready = false;
    resizePatched = false;
    sizeObserver?.disconnect();
    sizeObserver = null;
    world = null;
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
    disposeGhosts();
    studio?.dispose();
    studio = null;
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
