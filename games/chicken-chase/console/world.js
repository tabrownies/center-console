import * as THREE from "/console/lib/three.module.js";
import { CONFIG, CORRAL_GATES, MAPS } from "./config.js";

/**
 * @typedef {import("../types.js").ChickenMeshGroup} ChickenMeshGroup
 * @typedef {import("../types.js").ConveyorStrip} ConveyorStrip
 * @typedef {import("../types.js").CowboyMeshGroup} CowboyMeshGroup
 * @typedef {import("../types.js").GateMeshEntry} GateMeshEntry
 * @typedef {import("../types.js").MapDefinition} MapDefinition
 * @typedef {import("../types.js").MapSceneResult} MapSceneResult
 * @typedef {import("../types.js").MatchSnapshot} MatchSnapshot
 */

/**
 * Builds the 3D scene for any Chicken Chase map (shared by TV split-screen & Chicken's phone).
 *
 * @param {MapDefinition} [map]
 * @returns {MapSceneResult}
 */
export function createMapScene(map = MAPS[0]) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(map.skyColor ?? 0x87ceeb);
  scene.fog = new THREE.Fog(map.fogColor ?? map.skyColor ?? 0x87ceeb, 42, 98);

  // Warm daylight lighting
  const hemiLight = new THREE.HemisphereLight(0xfffbeb, 0x6b5b47, 1.05);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff7ed, 1.25);
  sunLight.position.set(28, 46, 22);
  scene.add(sunLight);

  /** @type {Map<number, THREE.MeshLambertMaterial>} */
  const materialByColor = new Map();
  /**
   * @param {number} color
   * @returns {THREE.MeshLambertMaterial}
   */
  function getLambertMaterial(color) {
    let material = materialByColor.get(color);
    if (!material) {
      material = new THREE.MeshLambertMaterial({ color });
      materialByColor.set(color, material);
    }
    return material;
  }

  /** @param {THREE.Mesh} mesh */
  function addStaticMesh(mesh) {
    mesh.updateMatrix();
    mesh.matrixAutoUpdate = false;
    scene.add(mesh);
  }

  // 4 colored quadrant floor tiles
  const quadSize = CONFIG.arenaHalfSize;
  const quadGeo = new THREE.PlaneGeometry(quadSize, quadSize);
  for (const zone of map.zones) {
    const floor = new THREE.Mesh(quadGeo, getLambertMaterial(zone.floor));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set((zone.qx * quadSize) / 2, 0, (zone.qz * quadSize) / 2);
    addStaticMesh(floor);
  }

  // Central pen floor
  const corralFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(15.2, 15.2),
    getLambertMaterial(map.corralFloorColor ?? 0xe3c391)
  );
  corralFloor.rotation.x = -Math.PI / 2;
  corralFloor.position.y = 0.02;
  addStaticMesh(corralFloor);

  // Crossroads paths
  const pathMat = getLambertMaterial(map.pathColor ?? 0xd6b582);
  const nsPath = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 72), pathMat);
  nsPath.rotation.x = -Math.PI / 2;
  nsPath.position.y = 0.015;
  addStaticMesh(nsPath);

  const ewPath = new THREE.Mesh(new THREE.PlaneGeometry(72, 4.6), pathMat);
  ewPath.rotation.x = -Math.PI / 2;
  ewPath.position.y = 0.015;
  addStaticMesh(ewPath);

  // Animated 3D Conveyor Belts (for Cluck Works Factory!)
  /** @type {ConveyorStrip[]} */
  const conveyorStrips = [];
  if (map.conveyors && map.conveyors.length > 0) {
    const beltMat = getLambertMaterial(0x1e293b);
    const railMat = getLambertMaterial(0xf59e0b);
    const chevronMat = getLambertMaterial(0xfde047);

    for (const belt of map.conveyors) {
      // Dark rubber conveyor bed
      const bed = new THREE.Mesh(
        new THREE.BoxGeometry(belt.w, 0.14, belt.d),
        beltMat
      );
      bed.position.set(belt.x, 0.07, belt.z);
      addStaticMesh(bed);

      // Side hazard rails
      const horizontal = Math.abs(belt.dirX) > 0.5;
      if (horizontal) {
        for (const zOff of [-belt.d / 2 + 0.16, belt.d / 2 - 0.16]) {
          const rail = new THREE.Mesh(
            new THREE.BoxGeometry(belt.w, 0.24, 0.26),
            railMat
          );
          rail.position.set(belt.x, 0.12, belt.z + zOff);
          addStaticMesh(rail);
        }
      } else {
        for (const xOff of [-belt.w / 2 + 0.16, belt.w / 2 - 0.16]) {
          const rail = new THREE.Mesh(
            new THREE.BoxGeometry(0.26, 0.24, belt.d),
            railMat
          );
          rail.position.set(belt.x + xOff, 0.12, belt.z);
          addStaticMesh(rail);
        }
      }

      // Moving bright yellow tread bars showing belt speed & direction
      const length = horizontal ? belt.w : belt.d;
      const barCount = Math.max(4, Math.floor(length / 2.6));
      const spacing = length / barCount;
      const barGeo = horizontal
        ? new THREE.BoxGeometry(0.45, 0.08, belt.d - 0.7)
        : new THREE.BoxGeometry(belt.w - 0.7, 0.08, 0.45);

      /** @type {THREE.Mesh[]} */
      const bars = [];
      for (let i = 0; i < barCount; i++) {
        const bar = new THREE.Mesh(barGeo, chevronMat);
        bar.position.set(belt.x, 0.16, belt.z);
        scene.add(bar);
        bars.push(bar);
      }

      conveyorStrips.push({
        belt,
        horizontal,
        length,
        spacing,
        phase: 0,
        bars,
      });
    }
  }

  // Static obstacles + themed landmark roofs/caps
  for (const box of map.obstacles) {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(box.w, box.h, box.d),
      getLambertMaterial(box.color)
    );
    mesh.position.set(box.x, box.h / 2, box.z);
    addStaticMesh(mesh);

    // Pitched roof (Barns, Picnic Pavilion, Bumper Car Pavilion)
    if (box.kind === "barn") {
      const roof = new THREE.Mesh(
        new THREE.ConeGeometry(Math.max(box.w, box.d) * 0.72, 3.2, 4),
        getLambertMaterial(0x7f1d1d)
      );
      roof.rotation.y = Math.PI / 4;
      roof.position.set(box.x, box.h + 1.5, box.z);
      addStaticMesh(roof);
    }

    // Conical cap (Water Tower, Jungle Gym Tower, Ferris Tower, Splash Pad Tower)
    if (box.kind === "tower") {
      const cap = new THREE.Mesh(
        new THREE.ConeGeometry(box.w * 0.72, 2.8, 8),
        getLambertMaterial(0x1e3a8a)
      );
      cap.position.set(box.x, box.h + 1.4, box.z);
      addStaticMesh(cap);
    }

    // Striped carnival tent canopy (County Fair)
    if (box.kind === "tent") {
      const canopy = new THREE.Mesh(
        new THREE.ConeGeometry(Math.max(box.w, box.d) * 0.74, 2.5, 4),
        getLambertMaterial(0xfef08a)
      );
      canopy.rotation.y = Math.PI / 4;
      canopy.position.set(box.x, box.h + 1.25, box.z);
      addStaticMesh(canopy);
    }

    // Glowing lime vat top (Factory Chemical Wing)
    if (box.kind === "vat") {
      const lid = new THREE.Mesh(
        new THREE.CylinderGeometry(
          Math.min(box.w, box.d) * 0.42,
          Math.min(box.w, box.d) * 0.42,
          0.45,
          10
        ),
        getLambertMaterial(0x84cc16)
      );
      lid.position.set(box.x, box.h + 0.22, box.z);
      addStaticMesh(lid);
    }

    // Smokestack on Factory Boiler
    if (box.kind === "boiler") {
      const stack = new THREE.Mesh(
        new THREE.CylinderGeometry(1.0, 1.2, 3.4, 8),
        getLambertMaterial(0x334155)
      );
      stack.position.set(box.x - 2, box.h + 1.6, box.z);
      addStaticMesh(stack);
    }

    // Frosty icy trim on Supermarket Freezer aisles
    if (box.kind === "freezer") {
      const trim = new THREE.Mesh(
        new THREE.BoxGeometry(box.w + 0.16, 0.35, box.d + 0.16),
        getLambertMaterial(0xe0f2fe)
      );
      trim.position.set(box.x, box.h + 0.17, box.z);
      addStaticMesh(trim);
    }

    // Warm striped awning on Deli counter
    if (box.kind === "deli") {
      const awning = new THREE.Mesh(
        new THREE.BoxGeometry(box.w + 0.3, 0.45, box.d + 0.6),
        getLambertMaterial(0xdc2626)
      );
      awning.position.set(box.x, box.h + 0.22, box.z);
      addStaticMesh(awning);
    }

    // Sandcastle turret crenellations (Playground Sandbox)
    if (box.kind === "castle") {
      const crown = new THREE.Mesh(
        new THREE.BoxGeometry(box.w * 0.55, 1.3, box.d * 0.55),
        getLambertMaterial(0xfacc15)
      );
      crown.position.set(box.x, box.h + 0.65, box.z);
      addStaticMesh(crown);
    }
  }

  // Animated corral gates (drop down when 10s head start ends)
  /** @type {GateMeshEntry[]} */
  const gateMeshes = [];
  const gateMat = new THREE.MeshLambertMaterial({
    color: map.gateColor ?? 0xf59e0b,
  });
  for (const gate of CORRAL_GATES) {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(gate.w, gate.h, gate.d),
      gateMat
    );
    mesh.position.set(gate.x, gate.h / 2, gate.z);
    scene.add(mesh);
    gateMeshes.push({ mesh, height: gate.h });
  }

  return { scene, gateMeshes, conveyorStrips };
}

export const createRanchScene = createMapScene;

/**
 * Scrolls the yellow tread bars along each conveyor belt to show direction & speed.
 *
 * @param {ConveyorStrip[]} conveyorStrips
 * @param {number} deltaSeconds
 */
export function updateConveyorAnimations(conveyorStrips, deltaSeconds) {
  for (const strip of conveyorStrips) {
    const { belt, horizontal, length, spacing, bars } = strip;
    const dir = horizontal ? belt.dirX : belt.dirZ;
    strip.phase = (strip.phase + deltaSeconds * belt.speed) % spacing;

    const halfLen = length / 2;
    for (let i = 0; i < bars.length; i++) {
      let local = i * spacing + strip.phase;
      if (dir < 0) local = length - local;
      const offset = local - halfLen;
      if (horizontal) {
        bars[i].position.x = belt.x + offset;
      } else {
        bars[i].position.z = belt.z + offset;
      }
    }
  }
}

/**
 * Chunky low-poly Chicken with flapping wings, red comb, and orange beak.
 *
 * @returns {ChickenMeshGroup}
 */
export function createChickenMesh() {
  const group = new THREE.Group();

  const whiteMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const redMat = new THREE.MeshLambertMaterial({ color: 0xef4444 });
  const orangeMat = new THREE.MeshLambertMaterial({ color: 0xf97316 });
  const darkMat = new THREE.MeshLambertMaterial({ color: 0x111827 });

  const body = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.15, 1.5), whiteMat);
  body.position.y = 0.85;
  group.add(body);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.85, 0.85), whiteMat);
  head.position.set(0, 1.65, 0.45);
  group.add(head);

  const comb = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.4, 0.6), redMat);
  comb.position.set(0, 2.18, 0.42);
  group.add(comb);

  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.55, 4), orangeMat);
  beak.rotation.x = Math.PI / 2;
  beak.position.set(0, 1.55, 1.05);
  group.add(beak);

  const wattle = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.24, 0.2), redMat);
  wattle.position.set(0, 1.28, 0.9);
  group.add(wattle);

  const leftEye = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.14), darkMat);
  leftEye.position.set(-0.32, 1.72, 0.85);
  group.add(leftEye);
  const rightEye = leftEye.clone();
  rightEye.position.x = 0.32;
  group.add(rightEye);

  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.65, 0.45), whiteMat);
  tail.position.set(0, 1.35, -0.78);
  tail.rotation.x = -0.35;
  group.add(tail);

  const leftWing = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.65, 0.95), whiteMat);
  leftWing.position.set(-0.78, 0.95, 0);
  group.add(leftWing);

  const rightWing = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.65, 0.95), whiteMat);
  rightWing.position.set(0.78, 0.95, 0);
  group.add(rightWing);

  const leftFoot = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.35, 0.4), orangeMat);
  leftFoot.position.set(-0.32, 0.18, 0.05);
  group.add(leftFoot);
  const rightFoot = leftFoot.clone();
  rightFoot.position.x = 0.32;
  group.add(rightFoot);

  const boostRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.15, 0.12, 8, 20),
    new THREE.MeshBasicMaterial({ color: 0xf97316 })
  );
  boostRing.rotation.x = Math.PI / 2;
  boostRing.position.y = 0.2;
  boostRing.visible = false;
  group.add(boostRing);

  const chickenGroup = /** @type {ChickenMeshGroup} */ (group);
  chickenGroup.userData = { leftWing, rightWing, boostRing };
  return chickenGroup;
}

/**
 * Low-poly Cowboy with a distinct color-coded hat and bandana.
 *
 * @param {number} colorHexNum
 * @returns {CowboyMeshGroup}
 */
export function createCowboyMesh(colorHexNum) {
  const group = new THREE.Group();

  const hatMat = new THREE.MeshLambertMaterial({ color: colorHexNum });
  const skinMat = new THREE.MeshLambertMaterial({ color: 0xfdba74 });
  const shirtMat = new THREE.MeshLambertMaterial({ color: 0xf8fafc });
  const jeansMat = new THREE.MeshLambertMaterial({ color: 0x1e3a8a });
  const bandMat = new THREE.MeshLambertMaterial({ color: 0x1e1b4b });

  const leftLeg = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.85, 0.42), jeansMat);
  leftLeg.position.set(-0.26, 0.42, 0);
  group.add(leftLeg);
  const rightLeg = leftLeg.clone();
  rightLeg.position.x = 0.26;
  group.add(rightLeg);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.05, 0.68), shirtMat);
  torso.position.y = 1.32;
  group.add(torso);

  const bandana = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.26, 0.74), hatMat);
  bandana.position.set(0, 1.72, 0.05);
  group.add(bandana);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.76, 0.76), skinMat);
  head.position.y = 2.18;
  group.add(head);

  const brim = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.08, 0.14, 12), hatMat);
  brim.position.y = 2.58;
  group.add(brim);

  const hatBand = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.58, 0.16, 10), bandMat);
  hatBand.position.y = 2.7;
  group.add(hatBand);

  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.56, 0.48, 10), hatMat);
  crown.position.y = 2.95;
  group.add(crown);

  const leftArm = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.82, 0.32), shirtMat);
  leftArm.position.set(-0.7, 1.32, 0);
  group.add(leftArm);
  const rightArm = leftArm.clone();
  rightArm.position.x = 0.7;
  group.add(rightArm);

  const cowboyGroup = /** @type {CowboyMeshGroup} */ (group);
  cowboyGroup.userData = { leftLeg, rightLeg, leftArm, rightArm };
  return cowboyGroup;
}

/**
 * Floating Golden Chili Pepper speed-boost pickup.
 *
 * @returns {THREE.Group}
 */
export function createChiliMesh() {
  const group = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.ConeGeometry(0.45, 1.4, 8),
    new THREE.MeshLambertMaterial({ color: 0xef4444 })
  );
  body.rotation.z = Math.PI * 0.85;
  body.position.y = 1.2;
  group.add(body);

  const stem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.1, 0.4, 6),
    new THREE.MeshLambertMaterial({ color: 0x22c55e })
  );
  stem.position.set(-0.2, 1.9, 0);
  group.add(stem);

  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(0.85, 0.08, 6, 18),
    new THREE.MeshBasicMaterial({ color: 0xfacc15 })
  );
  halo.rotation.x = Math.PI / 2;
  halo.position.y = 0.25;
  group.add(halo);

  return group;
}

/**
 * @param {number} num
 * @returns {string}
 */
function hexNumToCss(num) {
  return `#${Number(num).toString(16).padStart(6, "0")}`;
}

/** @type {Map<string, HTMLCanvasElement>} */
const cachedMiniMapCanvases = new Map();

/**
 * @param {number} width
 * @param {number} height
 * @param {MapDefinition} map
 * @returns {HTMLCanvasElement}
 */
function getMiniMapBackground(width, height, map) {
  const key = `${map.id}_${width}x${height}`;
  const cached = cachedMiniMapCanvases.get(key);
  if (cached) {
    return cached;
  }
  const offscreen = document.createElement("canvas");
  offscreen.width = width;
  offscreen.height = height;
  const offContext = offscreen.getContext("2d");
  if (!offContext) {
    throw new Error("Failed to acquire 2D canvas context for mini-map");
  }

  const half = CONFIG.arenaHalfSize;
  /** @param {number} worldX */
  const toX = (worldX) => ((worldX + half) / (half * 2)) * width;
  /** @param {number} worldZ */
  const toY = (worldZ) => ((worldZ + half) / (half * 2)) * height;
  const scale = width / (half * 2);

  // 4 colored zones
  for (const zone of map.zones) {
    offContext.fillStyle = hexNumToCss(zone.floor);
    offContext.fillRect(
      zone.qx < 0 ? 0 : width / 2,
      zone.qz < 0 ? 0 : height / 2,
      width / 2,
      height / 2
    );
  }

  // Central pen
  offContext.fillStyle = hexNumToCss(map.corralFloorColor ?? 0xd6b582);
  offContext.fillRect(
    toX(-7.2),
    toY(-7.2),
    14.4 * scale,
    14.4 * scale
  );

  // Conveyor belts (dark strip + bright yellow directional arrows)
  for (const belt of map.conveyors ?? []) {
    offContext.fillStyle = "#1e293b";
    offContext.fillRect(
      toX(belt.x - belt.w / 2),
      toY(belt.z - belt.d / 2),
      belt.w * scale,
      belt.d * scale
    );
    offContext.strokeStyle = "#fde047";
    offContext.lineWidth = Math.max(1.5, scale * 0.7);
    offContext.beginPath();
    offContext.moveTo(
      toX(belt.x - belt.dirX * (belt.w * 0.3)),
      toY(belt.z - belt.dirZ * (belt.d * 0.3))
    );
    offContext.lineTo(
      toX(belt.x + belt.dirX * (belt.w * 0.3)),
      toY(belt.z + belt.dirZ * (belt.d * 0.3))
    );
    offContext.stroke();
  }

  // Obstacles
  offContext.fillStyle = "rgba(15, 23, 42, 0.72)";
  for (const box of map.obstacles) {
    if (Math.abs(box.x) > 35 || Math.abs(box.z) > 35) continue;
    offContext.fillRect(
      toX(box.x - box.w / 2),
      toY(box.z - box.d / 2),
      box.w * scale,
      box.d * scale
    );
  }

  cachedMiniMapCanvases.set(key, offscreen);
  return offscreen;
}

/**
 * Draws a crisp miniature top-down preview of a map for the TV lobby picker.
 *
 * @param {HTMLCanvasElement} canvas
 * @param {MapDefinition} map
 */
export function drawMapPreview(canvas, map) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.drawImage(getMiniMapBackground(canvas.width, canvas.height, map), 0, 0);
}

/**
 * Crisp top-down 2D mini-map rendered on the Chicken's phone.
 *
 * @param {CanvasRenderingContext2D} context
 * @param {MatchSnapshot} state
 * @param {MapDefinition} [map]
 */
export function drawMiniMap(context, state, map = MAPS[0]) {
  const width = context.canvas.width;
  const height = context.canvas.height;
  const half = CONFIG.arenaHalfSize;
  /** @param {number} worldX */
  const toX = (worldX) => ((worldX + half) / (half * 2)) * width;
  /** @param {number} worldZ */
  const toY = (worldZ) => ((worldZ + half) / (half * 2)) * height;

  context.drawImage(getMiniMapBackground(width, height, map), 0, 0);

  // Chili pickup
  if (state.chili) {
    context.fillStyle = "#facc15";
    context.beginPath();
    context.arc(toX(state.chili.x), toY(state.chili.z), 5, 0, Math.PI * 2);
    context.fill();
  }

  // Cowboys (with facing triangles)
  for (const cowboy of state.cowboys ?? []) {
    const cx = toX(cowboy.x);
    const cy = toY(cowboy.z);
    context.save();
    context.translate(cx, cy);
    context.rotate(-cowboy.angle + Math.PI / 2);
    context.fillStyle = cowboy.colorHex;
    context.strokeStyle = "#ffffff";
    context.lineWidth = 1.5;
    context.beginPath();
    context.moveTo(0, -7);
    context.lineTo(5.5, 5.5);
    context.lineTo(-5.5, 5.5);
    context.closePath();
    context.fill();
    context.stroke();
    context.restore();
  }

  // Chicken (bright white pulsing dot)
  if (state.chicken) {
    const cx = toX(state.chicken.x);
    const cy = toY(state.chicken.z);
    context.beginPath();
    context.arc(cx, cy, 6, 0, Math.PI * 2);
    context.fillStyle = "#ffffff";
    context.fill();
    context.lineWidth = 2;
    context.strokeStyle = "#ef4444";
    context.stroke();
  }
}
