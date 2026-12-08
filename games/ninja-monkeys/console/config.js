/**
 * @typedef {import("../types.js").ArenaMap} ArenaMap
 * @typedef {import("../types.js").NinjaColor} NinjaColor
 * @typedef {import("../types.js").Point} Point
 * @typedef {import("../types.js").SurfaceKind} SurfaceKind
 * @typedef {import("../types.js").VisionRayHit} VisionRayHit
 * @typedef {import("../types.js").VisionViewer} VisionViewer
 */

export const CONFIG = {
  width: 1120,
  height: 680,
  winsToWinMatch: 3,

  // Ninja Monkey movement & stealth vision
  monkeyRadius: 16,
  moveSpeed: 152,
  // Subtle sideways dodge grace (1.1x) only when moving perpendicularly away from an incoming shuriken
  shurikenDodgeSpeedMultiplier: 1.1,
  shurikenThreatLookahead: 200,
  shurikenThreatHalfWidth: 42,

  // Personal Ninja Vision Cone on each player's phone
  visionRange: 300,
  visionHalfAngleRad: (40 * Math.PI) / 180,

  // Pure Shurikens
  shurikenSpeed: 540,
  shurikenRadius: 9,
  maxShurikens: 3,
  shurikenReloadSeconds: 1.0,
  throwCooldownSeconds: 0.22,

  // Match pacing & multi-stage shifting Stealth Reveal Zone
  countdownSeconds: 3,
  roundEndDelaySeconds: 3.0,
  zoneInitialDelaySeconds: 18,
  zoneHoldSeconds: 7,
  zoneShrinkSeconds: 13,
  zoneRadii: [310, 215, 145, 95],
};

/** @type {NinjaColor[]} */
export const NINJA_COLORS = [
  { name: "Crimson", hood: "#dc2626", dark: "#991b1b", light: "#fca5a5" },
  { name: "Cobalt", hood: "#2563eb", dark: "#1e40af", light: "#93c5fd" },
  { name: "Emerald", hood: "#16a34a", dark: "#166534", light: "#86efac" },
  { name: "Gold", hood: "#d97706", dark: "#92400e", light: "#fde047" },
  { name: "Violet", hood: "#9333ea", dark: "#6b21a8", light: "#d8b4fe" },
  { name: "Teal", hood: "#0d9488", dark: "#115e59", light: "#5eead4" },
  { name: "Rose", hood: "#e11d48", dark: "#9f1239", light: "#fda4af" },
  { name: "Ivory", hood: "#e2e8f0", dark: "#475569", light: "#ffffff" },
];

/**
 * 3 sunlit cartoon Zen Garden arenas!
 * - walls: solid pagodas & mossy stone walls (block movement, shurikens & phone vision!)
 * - ponds: walkable shallow koi ponds (stepping in creates expanding white ripples on TV!)
 * - sands: walkable raked zen sand gardens (walking leaves fading paw footprints on TV!)
 * - bamboos: walkable bamboo groves (walking scatters fluttering green leaves on TV!)
 * @type {ArenaMap[]}
 */
export const MAPS = [
  {
    id: "koi-courtyard",
    name: "Koi Courtyard",
    walls: [
      // Red Pagoda shrines
      { kind: "pagoda", x: 185, y: 120, w: 96, h: 78 },
      { kind: "pagoda", x: 839, y: 120, w: 96, h: 78 },
      { kind: "pagoda", x: 185, y: 482, w: 96, h: 78 },
      { kind: "pagoda", x: 839, y: 482, w: 96, h: 78 },
      // Central stone divider pillars
      { kind: "stone", x: 525, y: 205, w: 70, h: 42 },
      { kind: "stone", x: 525, y: 433, w: 70, h: 42 },
    ],
    ponds: [
      { x: 560, y: 340, rx: 145, ry: 78 },
      { x: 130, y: 340, rx: 68, ry: 92 },
      { x: 990, y: 340, rx: 68, ry: 92 },
    ],
    sands: [
      { x: 355, y: 95, w: 410, h: 86 },
      { x: 355, y: 499, w: 410, h: 86 },
    ],
    bamboos: [
      { x: 340, y: 270, r: 58 },
      { x: 780, y: 270, r: 58 },
      { x: 340, y: 410, r: 58 },
      { x: 780, y: 410, r: 58 },
    ],
    spawns: [
      { x: 95, y: 95 },
      { x: 1025, y: 585 },
      { x: 1025, y: 95 },
      { x: 95, y: 585 },
      { x: 560, y: 70 },
      { x: 560, y: 610 },
      { x: 320, y: 340 },
      { x: 800, y: 340 },
    ],
  },
  {
    id: "bamboo-sanctuary",
    name: "Bamboo Sanctuary",
    walls: [
      // Central Grand Pagoda
      { kind: "pagoda", x: 500, y: 295, w: 120, h: 90 },
      // Four mossy stone walls
      { kind: "stone", x: 260, y: 220, w: 42, h: 120 },
      { kind: "stone", x: 818, y: 220, w: 42, h: 120 },
      { kind: "stone", x: 260, y: 390, w: 110, h: 38 },
      { kind: "stone", x: 750, y: 390, w: 110, h: 38 },
    ],
    ponds: [
      { x: 395, y: 155, rx: 95, ry: 60 },
      { x: 725, y: 155, rx: 95, ry: 60 },
      { x: 560, y: 535, rx: 165, ry: 64 },
    ],
    sands: [
      { x: 100, y: 195, w: 110, h: 290 },
      { x: 910, y: 195, w: 110, h: 290 },
    ],
    bamboos: [
      { x: 560, y: 135, r: 62 },
      { x: 380, y: 340, r: 60 },
      { x: 740, y: 340, r: 60 },
      { x: 215, y: 530, r: 54 },
      { x: 905, y: 530, r: 54 },
    ],
    spawns: [
      { x: 85, y: 85 },
      { x: 1035, y: 595 },
      { x: 1035, y: 85 },
      { x: 85, y: 595 },
      { x: 560, y: 68 },
      { x: 560, y: 615 },
      { x: 155, y: 340 },
      { x: 965, y: 340 },
    ],
  },
  {
    id: "pagoda-crossing",
    name: "Pagoda Crossing",
    walls: [
      { kind: "pagoda", x: 330, y: 160, w: 94, h: 74 },
      { kind: "pagoda", x: 696, y: 446, w: 94, h: 74 },
      { kind: "stone", x: 696, y: 170, w: 94, h: 42 },
      { kind: "stone", x: 330, y: 468, w: 94, h: 42 },
      { kind: "stone", x: 534, y: 314, w: 52, h: 52 },
    ],
    ponds: [
      { x: 560, y: 175, rx: 105, ry: 62 },
      { x: 560, y: 505, rx: 105, ry: 62 },
      { x: 200, y: 340, rx: 85, ry: 75 },
      { x: 920, y: 340, rx: 85, ry: 75 },
    ],
    sands: [
      { x: 390, y: 295, w: 340, h: 90 },
    ],
    bamboos: [
      { x: 210, y: 145, r: 56 },
      { x: 910, y: 145, r: 56 },
      { x: 210, y: 535, r: 56 },
      { x: 910, y: 535, r: 56 },
    ],
    spawns: [
      { x: 90, y: 90 },
      { x: 1030, y: 590 },
      { x: 1030, y: 90 },
      { x: 90, y: 590 },
      { x: 470, y: 80 },
      { x: 650, y: 600 },
      { x: 110, y: 340 },
      { x: 1010, y: 340 },
    ],
  },
];

/**
 * @param {number} x
 * @param {number} y
 * @param {ArenaMap} map
 * @returns {boolean}
 */
export function pointHitsWall(x, y, map) {
  if (x <= 12 || x >= CONFIG.width - 12 || y <= 12 || y >= CONFIG.height - 12) {
    return true;
  }
  for (const wall of map.walls) {
    if (x >= wall.x && x <= wall.x + wall.w && y >= wall.y && y <= wall.y + wall.h) {
      return true;
    }
  }
  return false;
}

/**
 * @param {Point} entity
 * @param {number} radius
 * @param {ArenaMap} map
 */
export function resolveCircleVsWalls(entity, radius, map) {
  const margin = radius + 14;
  entity.x = Math.max(margin, Math.min(CONFIG.width - margin, entity.x));
  entity.y = Math.max(margin, Math.min(CONFIG.height - margin, entity.y));

  for (let pass = 0; pass < 4; pass++) {
    for (const wall of map.walls) {
      const closestX = Math.max(wall.x, Math.min(entity.x, wall.x + wall.w));
      const closestY = Math.max(wall.y, Math.min(entity.y, wall.y + wall.h));
      const dx = entity.x - closestX;
      const dy = entity.y - closestY;
      const distSq = dx * dx + dy * dy;
      if (distSq < radius * radius) {
        const dist = Math.sqrt(distSq);
        if (dist > 0.0001) {
          const push = radius - dist;
          entity.x += (dx / dist) * push;
          entity.y += (dy / dist) * push;
        } else {
          entity.x += radius;
        }
      }
    }
  }
}

/**
 * Raycasts against walls & arena bounds for the personal Ninja Vision Cone on phones.
 * @param {number} originX
 * @param {number} originY
 * @param {number} angle
 * @param {number} maxDistance
 * @param {ArenaMap} map
 * @returns {VisionRayHit}
 */
export function castVisionRay(originX, originY, angle, maxDistance, map) {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  let bestT = maxDistance;

  /**
   * @param {number} minX
   * @param {number} minY
   * @param {number} maxX
   * @param {number} maxY
   */
  const checkBox = (minX, minY, maxX, maxY) => {
    let tmin = 0;
    let tmax = bestT;
    if (Math.abs(dx) < 1e-6) {
      if (originX < minX || originX > maxX) return;
    } else {
      const tx1 = (minX - originX) / dx;
      const tx2 = (maxX - originX) / dx;
      tmin = Math.max(tmin, Math.min(tx1, tx2));
      tmax = Math.min(tmax, Math.max(tx1, tx2));
    }
    if (Math.abs(dy) < 1e-6) {
      if (originY < minY || originY > maxY) return;
    } else {
      const ty1 = (minY - originY) / dy;
      const ty2 = (maxY - originY) / dy;
      tmin = Math.max(tmin, Math.min(ty1, ty2));
      tmax = Math.min(tmax, Math.max(ty1, ty2));
    }
    if (tmax >= tmin && tmin >= 0 && tmin < bestT) {
      bestT = tmin;
    }
  };

  for (const wall of map.walls) {
    checkBox(wall.x, wall.y, wall.x + wall.w, wall.y + wall.h);
  }

  // Clamp to outer walls
  if (dx > 1e-6) bestT = Math.min(bestT, (CONFIG.width - 12 - originX) / dx);
  if (dx < -1e-6) bestT = Math.min(bestT, (12 - originX) / dx);
  if (dy > 1e-6) bestT = Math.min(bestT, (CONFIG.height - 12 - originY) / dy);
  if (dy < -1e-6) bestT = Math.min(bestT, (12 - originY) / dy);

  bestT = Math.max(0, bestT);
  return {
    distance: bestT,
    x: originX + dx * bestT,
    y: originY + dy * bestT,
  };
}

/**
 * @param {VisionViewer} viewer
 * @param {number} targetX
 * @param {number} targetY
 * @param {ArenaMap} map
 * @returns {boolean}
 */
export function isTargetInVisionCone(viewer, targetX, targetY, map) {
  const dx = targetX - viewer.x;
  const dy = targetY - viewer.y;
  const dist = Math.hypot(dx, dy);
  if (dist > CONFIG.visionRange + CONFIG.monkeyRadius) return false;

  const angleToTarget = Math.atan2(dy, dx);
  let diff = angleToTarget - viewer.aimAngle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;

  const pad = Math.asin(Math.min(1, CONFIG.monkeyRadius / Math.max(1, dist)));
  if (Math.abs(diff) > CONFIG.visionHalfAngleRad + pad) return false;

  const hit = castVisionRay(viewer.x, viewer.y, angleToTarget, dist, map);
  return hit.distance >= dist - CONFIG.monkeyRadius;
}

/**
 * @param {number} x
 * @param {number} y
 * @param {ArenaMap} map
 * @returns {SurfaceKind}
 */
export function getSurfaceAtPoint(x, y, map) {
  for (const pond of map.ponds) {
    const nx = (x - pond.x) / pond.rx;
    const ny = (y - pond.y) / pond.ry;
    if (nx * nx + ny * ny <= 1) return "pond";
  }
  for (const bamboo of map.bamboos) {
    if (Math.hypot(x - bamboo.x, y - bamboo.y) <= bamboo.r) return "bamboo";
  }
  for (const sand of map.sands) {
    if (x >= sand.x && x <= sand.x + sand.w && y >= sand.y && y <= sand.y + sand.h) {
      return "sand";
    }
  }
  return "grass";
}
