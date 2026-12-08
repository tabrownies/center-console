/**
 * @typedef {import("../types.js").MapDefinition} MapDefinition
 * @typedef {import("../types.js").RayCastHit} RayCastHit
 * @typedef {import("../types.js").Wall} Wall
 */

export const CONFIG = {
  // Flashlight (Seekers)
  flashlightMaxSeconds: 10,
  flashlightRechargeRate: 0.6, // ~16.5s for a full 10s recharge while off
  flashlightMinOnSeconds: 0.5,
  flashlightRange: 125,
  flashlightHalfAngleRad: 0.42, // ~48 deg total cone

  // Revive
  reviveSeconds: 5,
  reviveDecayRate: 0.25, // quarter speed decay when not being revived
  reviveInvulnerabilitySeconds: 1.5,

  // Ghost
  ghostMaxHp: 100,
  ghostDamagePerSecond: 22,
  ghostChargeSeconds: 4,
  dangerZoneEscapeSeconds: 3.5,
  dangerZoneActiveSeconds: 2,
  dangerZoneClearSeconds: 0.35,
  flashlightDrainLockoutSeconds: 3,
  dangerZoneRadius: 65,
  ghostEscapeBoostSeconds: 2,
  ghostEscapeSpeedMultiplier: 1.1,
  ghostHurtSpeedMultiplier: 1.5,
  ghostTouchRevealSeconds: 0.5,

  // Movement (pixels per second in logical map space)
  seekerSpeed: 75,
  ghostSpeed: 88,
  ghostSlowedSpeed: 52,
  playerRadius: 22,
  collisionRadius: 22,

  // Atmosphere & Match
  countdownSeconds: 3,
  roundSeconds: 300,
  lightningIntervalSeconds: 14,
  lightningDurationSeconds: 0.45,
  proximityMaxDistance: 240,
};

export const SEEKER_COLORS = [
  "#22c55e",
  "#3b82f6",
  "#f97316",
  "#eab308",
  "#06b6d4",
  "#ec4899",
  "#a3e635",
  "#f8fafc",
];

/**
 * @param {number} width
 * @param {number} height
 * @param {number} [thickness]
 * @returns {Wall[]}
 */
function borderWalls(width, height, thickness = 16) {
  return [
    { x: 0, y: 0, width, height: thickness },
    { x: 0, y: height - thickness, width, height: thickness },
    { x: 0, y: 0, width: thickness, height },
    { x: width - thickness, y: 0, width: thickness, height },
  ];
}

/** @type {MapDefinition[]} */
export const MAPS = [
  // ======================== 2-5 PLAYER MAPS (960 x 540) ========================
  {
    id: "mansion",
    name: "Classic Mansion",
    playerRange: "2–5P",
    width: 960,
    height: 540,
    walls: [
      ...borderWalls(960, 540),
      // Top-left L-shaped room (52px left hallway: x=16..68)
      { x: 68, y: 68, width: 16, height: 116 },
      { x: 68, y: 168, width: 128, height: 16 },
      { x: 180, y: 168, width: 16, height: 76 },
      { x: 304, y: 16, width: 16, height: 168 },
      // Mid-left pillar
      { x: 72, y: 244, width: 38, height: 38 },
      // Bottom-left stepped room (52px left & bottom hallways)
      { x: 180, y: 296, width: 140, height: 16 },
      { x: 180, y: 296, width: 16, height: 64 },
      { x: 68, y: 344, width: 128, height: 16 },
      { x: 68, y: 344, width: 16, height: 128 },
      { x: 68, y: 456, width: 252, height: 16 },
      { x: 304, y: 296, width: 16, height: 64 },
      { x: 304, y: 420, width: 16, height: 52 },
      // Top-center Grand Foyer
      { x: 368, y: 16, width: 16, height: 84 },
      { x: 368, y: 160, width: 16, height: 72 },
      { x: 576, y: 16, width: 16, height: 216 },
      { x: 368, y: 216, width: 84, height: 16 },
      { x: 508, y: 216, width: 84, height: 16 },
      // Bottom-center Parlor (52px bottom hallway: y=472..524)
      { x: 368, y: 320, width: 84, height: 16 },
      { x: 508, y: 320, width: 84, height: 16 },
      { x: 368, y: 320, width: 16, height: 152 },
      { x: 576, y: 320, width: 16, height: 152 },
      { x: 368, y: 456, width: 224, height: 16 },
      // Right wing (52px right hallway: x=892..944)
      { x: 716, y: 64, width: 116, height: 18 },
      { x: 648, y: 132, width: 16, height: 124 },
      { x: 648, y: 132, width: 68, height: 16 },
      { x: 780, y: 132, width: 112, height: 16 },
      { x: 876, y: 132, width: 16, height: 124 },
      { x: 648, y: 240, width: 244, height: 16 },
      { x: 648, y: 308, width: 244, height: 16 },
      { x: 876, y: 308, width: 16, height: 100 },
      { x: 876, y: 468, width: 16, height: 56 },
      { x: 700, y: 376, width: 112, height: 22 },
      { x: 700, y: 450, width: 112, height: 22 },
    ],
    seekerSpawns: [
      // 4 corners (1-4 seekers)
      { x: 42, y: 42 },
      { x: 918, y: 498 },
      { x: 918, y: 42 },
      { x: 42, y: 498 },
      // 4 edge midpoints (5-7 seekers)
      { x: 480, y: 42 },
      { x: 480, y: 498 },
      { x: 42, y: 270 },
      { x: 918, y: 270 },
    ],
    ghostSpawns: [
      { x: 480, y: 274 },
      { x: 430, y: 274 },
      { x: 530, y: 274 },
    ],
  },

  {
    id: "storage-cellar",
    name: "Storage Cellar",
    playerRange: "2–5P",
    width: 960,
    height: 540,
    // Asymmetrical crate warehouse arena (tight ~42-48px gaps)
    walls: [
      ...borderWalls(960, 540),
      // Top row crates & corner pillars
      { x: 108, y: 64, width: 52, height: 52 },
      { x: 224, y: 16, width: 56, height: 68 },
      { x: 332, y: 16, width: 84, height: 58 },
      { x: 520, y: 16, width: 56, height: 80 },
      { x: 632, y: 16, width: 52, height: 68 },
      { x: 760, y: 64, width: 88, height: 52 },

      // Left wing L-clusters
      { x: 16, y: 168, width: 64, height: 60 },
      { x: 132, y: 168, width: 120, height: 52 },
      { x: 200, y: 220, width: 52, height: 112 },
      { x: 96, y: 272, width: 56, height: 96 },

      // Center crate island (asymmetrical L + vertical stack)
      { x: 312, y: 140, width: 52, height: 152 },
      { x: 312, y: 292, width: 116, height: 52 },
      { x: 524, y: 164, width: 124, height: 52 },
      { x: 524, y: 216, width: 52, height: 104 },

      // Right wing shelves & L-cluster
      { x: 752, y: 168, width: 136, height: 52 },
      { x: 792, y: 272, width: 104, height: 52 },
      { x: 632, y: 272, width: 108, height: 52 },
      { x: 688, y: 324, width: 52, height: 140 },

      // Bottom row clusters & corner pillars
      { x: 108, y: 420, width: 144, height: 52 },
      { x: 320, y: 416, width: 56, height: 108 },
      { x: 484, y: 404, width: 132, height: 56 },
      { x: 484, y: 460, width: 52, height: 64 },
      { x: 796, y: 416, width: 56, height: 56 },
    ],
    seekerSpawns: [
      // 4 corners (1-4 seekers)
      { x: 52, y: 52 },
      { x: 908, y: 488 },
      { x: 908, y: 52 },
      { x: 52, y: 488 },
      // 4 edge midpoints (5-7 seekers)
      { x: 468, y: 52 },
      { x: 428, y: 488 },
      { x: 52, y: 272 },
      { x: 908, y: 248 },
    ],
    ghostSpawns: [
      { x: 472, y: 268 },
      { x: 468, y: 190 },
      { x: 452, y: 364 },
    ],
  },

  {
    id: "courtyard",
    name: "Moonlit Courtyard",
    playerRange: "2–5P",
    width: 960,
    height: 540,
    // Balanced courtyard: corner gazebos, inner hedge ring (~52px gaps), and central fountain
    walls: [
      ...borderWalls(960, 540),
      // 4 corner gazebos (52px outer hallways)
      { x: 68, y: 168, width: 132, height: 16 },
      { x: 184, y: 68, width: 16, height: 116 },
      { x: 760, y: 168, width: 132, height: 16 },
      { x: 760, y: 68, width: 16, height: 116 },
      { x: 68, y: 356, width: 132, height: 16 },
      { x: 184, y: 356, width: 16, height: 116 },
      { x: 760, y: 356, width: 132, height: 16 },
      { x: 760, y: 356, width: 16, height: 116 },
      // Inner garden hedge walls (52px center gates)
      { x: 280, y: 120, width: 174, height: 16 },
      { x: 506, y: 120, width: 174, height: 16 },
      { x: 280, y: 404, width: 174, height: 16 },
      { x: 506, y: 404, width: 174, height: 16 },
      { x: 280, y: 120, width: 16, height: 124 },
      { x: 280, y: 296, width: 16, height: 124 },
      { x: 664, y: 120, width: 16, height: 124 },
      { x: 664, y: 296, width: 16, height: 124 },
    ],
    circles: [
      { x: 480, y: 270, radius: 42 }, // Central fountain
      { x: 378, y: 208, radius: 20 },
      { x: 582, y: 208, radius: 20 },
      { x: 378, y: 332, radius: 20 },
      { x: 582, y: 332, radius: 20 },
      { x: 130, y: 270, radius: 28 },
      { x: 830, y: 270, radius: 28 },
    ],
    seekerSpawns: [
      { x: 42, y: 42 },
      { x: 918, y: 498 },
      { x: 918, y: 42 },
      { x: 42, y: 498 },
      { x: 480, y: 42 },
      { x: 480, y: 498 },
      { x: 42, y: 270 },
      { x: 918, y: 270 },
    ],
    ghostSpawns: [
      { x: 480, y: 180 },
      { x: 480, y: 360 },
      { x: 390, y: 270 },
      { x: 570, y: 270 },
    ],
  },

  // ======================== 6-8 PLAYER VERTICAL MAPS (960 x 1080) ========================
  {
    id: "grand-manor",
    name: "Grand Manor",
    playerRange: "6–9P",
    width: 960,
    height: 1080,
    walls: [
      ...borderWalls(960, 1080),
      // Horizontal floor divider with 3 tight ~48px stairways (left, center, right)
      { x: 16, y: 532, width: 112, height: 16 },
      { x: 176, y: 532, width: 280, height: 16 },
      { x: 504, y: 532, width: 280, height: 16 },
      { x: 832, y: 532, width: 112, height: 16 },

      // --- UPPER FLOOR (y: 16..532) ---
      { x: 96, y: 80, width: 16, height: 150 },
      { x: 96, y: 214, width: 170, height: 16 },
      { x: 250, y: 80, width: 16, height: 150 },
      { x: 96, y: 310, width: 170, height: 16 },
      { x: 96, y: 310, width: 16, height: 140 },
      { x: 250, y: 378, width: 16, height: 72 },
      { x: 96, y: 434, width: 170, height: 16 },

      // Upper center hall
      { x: 370, y: 120, width: 220, height: 16 },
      { x: 370, y: 120, width: 16, height: 120 },
      { x: 574, y: 120, width: 16, height: 120 },
      { x: 370, y: 310, width: 76, height: 16 },
      { x: 514, y: 310, width: 76, height: 16 },
      { x: 454, y: 204, width: 52, height: 42 },

      // Upper right wing
      { x: 694, y: 80, width: 16, height: 150 },
      { x: 694, y: 214, width: 170, height: 16 },
      { x: 848, y: 80, width: 16, height: 150 },
      { x: 694, y: 310, width: 170, height: 16 },
      { x: 848, y: 310, width: 16, height: 140 },
      { x: 694, y: 378, width: 16, height: 72 },
      { x: 694, y: 434, width: 170, height: 16 },

      // --- LOWER FLOOR (y: 548..1064) ---
      // Lower left gallery
      { x: 96, y: 630, width: 170, height: 16 },
      { x: 96, y: 630, width: 16, height: 140 },
      { x: 250, y: 630, width: 16, height: 72 },
      { x: 96, y: 754, width: 170, height: 16 },
      { x: 96, y: 850, width: 16, height: 140 },
      { x: 96, y: 850, width: 170, height: 16 },
      { x: 250, y: 850, width: 16, height: 140 },

      // Lower center ballroom pillars
      { x: 370, y: 660, width: 44, height: 44 },
      { x: 546, y: 660, width: 44, height: 44 },
      { x: 370, y: 870, width: 44, height: 44 },
      { x: 546, y: 870, width: 44, height: 44 },
      { x: 440, y: 765, width: 80, height: 44 },

      // Lower right dining & study
      { x: 694, y: 630, width: 170, height: 16 },
      { x: 848, y: 630, width: 16, height: 140 },
      { x: 694, y: 630, width: 16, height: 72 },
      { x: 694, y: 754, width: 170, height: 16 },
      { x: 694, y: 850, width: 170, height: 16 },
      { x: 694, y: 850, width: 16, height: 140 },
      { x: 848, y: 850, width: 16, height: 140 },
    ],
    seekerSpawns: [
      // 4 corners (1-4 seekers)
      { x: 56, y: 56 },
      { x: 904, y: 1024 },
      { x: 904, y: 56 },
      { x: 56, y: 1024 },
      // 4 edge midpoints (5-8 seekers)
      { x: 480, y: 56 },
      { x: 480, y: 1024 },
      { x: 56, y: 492 },
      { x: 904, y: 588 },
    ],
    ghostSpawns: [{ x: 480, y: 540 }],
  },

  {
    id: "catacombs",
    name: "Twin Catacombs",
    playerRange: "6–9P",
    width: 960,
    height: 1080,
    walls: [
      ...borderWalls(960, 1080),
      // Central stone wall dividing upper & lower crypts (3 tight ~48px tunnels)
      { x: 16, y: 528, width: 140, height: 24 },
      { x: 204, y: 528, width: 252, height: 24 },
      { x: 504, y: 528, width: 252, height: 24 },
      { x: 804, y: 528, width: 140, height: 24 },

      // Upper crypt pillar grid & vaults
      { x: 140, y: 120, width: 160, height: 22 },
      { x: 660, y: 120, width: 160, height: 22 },
      { x: 390, y: 110, width: 180, height: 22 },
      { x: 160, y: 240, width: 48, height: 48 },
      { x: 360, y: 240, width: 48, height: 48 },
      { x: 552, y: 240, width: 48, height: 48 },
      { x: 752, y: 240, width: 48, height: 48 },
      { x: 140, y: 390, width: 180, height: 22 },
      { x: 640, y: 390, width: 180, height: 22 },
      { x: 420, y: 370, width: 120, height: 44 },

      // Lower crypt pillar grid & vaults
      { x: 140, y: 668, width: 180, height: 22 },
      { x: 640, y: 668, width: 180, height: 22 },
      { x: 420, y: 666, width: 120, height: 44 },
      { x: 160, y: 792, width: 48, height: 48 },
      { x: 360, y: 792, width: 48, height: 48 },
      { x: 552, y: 792, width: 48, height: 48 },
      { x: 752, y: 792, width: 48, height: 48 },
      { x: 140, y: 938, width: 160, height: 22 },
      { x: 660, y: 938, width: 160, height: 22 },
      { x: 390, y: 948, width: 180, height: 22 },
    ],
    seekerSpawns: [
      // 4 corners (1-4 seekers)
      { x: 56, y: 56 },
      { x: 904, y: 1024 },
      { x: 904, y: 56 },
      { x: 56, y: 1024 },
      // 4 edge midpoints (5-8 seekers)
      { x: 480, y: 56 },
      { x: 480, y: 1024 },
      { x: 56, y: 488 },
      { x: 904, y: 592 },
    ],
    ghostSpawns: [{ x: 480, y: 540 }],
  },

  {
    id: "clocktower",
    name: "Bell Tower",
    playerRange: "6–9P",
    width: 960,
    height: 1080,
    walls: [
      ...borderWalls(960, 1080),
      // Upper belfry ring
      { x: 240, y: 140, width: 170, height: 18 },
      { x: 550, y: 140, width: 170, height: 18 },
      { x: 240, y: 140, width: 18, height: 140 },
      { x: 702, y: 140, width: 18, height: 140 },
      { x: 240, y: 360, width: 18, height: 110 },
      { x: 702, y: 360, width: 18, height: 110 },
      { x: 240, y: 452, width: 170, height: 18 },
      { x: 550, y: 452, width: 170, height: 18 },
      // Upper clock gear center
      { x: 432, y: 260, width: 96, height: 96 },

      // Middle bridge walls (3 tight ~48px passages)
      { x: 16, y: 530, width: 164, height: 20 },
      { x: 228, y: 530, width: 228, height: 20 },
      { x: 504, y: 530, width: 228, height: 20 },
      { x: 780, y: 530, width: 164, height: 20 },

      // Lower pendulum hall ring
      { x: 240, y: 610, width: 170, height: 18 },
      { x: 550, y: 610, width: 170, height: 18 },
      { x: 240, y: 610, width: 18, height: 110 },
      { x: 702, y: 610, width: 18, height: 110 },
      { x: 240, y: 800, width: 18, height: 140 },
      { x: 702, y: 800, width: 18, height: 140 },
      { x: 240, y: 922, width: 170, height: 18 },
      { x: 550, y: 922, width: 170, height: 18 },
      // Lower pendulum pillars
      { x: 380, y: 740, width: 52, height: 52 },
      { x: 528, y: 740, width: 52, height: 52 },
    ],
    seekerSpawns: [
      // 4 corners (1-4 seekers)
      { x: 56, y: 56 },
      { x: 904, y: 1024 },
      { x: 904, y: 56 },
      { x: 56, y: 1024 },
      // 4 edge midpoints (5-8 seekers)
      { x: 480, y: 56 },
      { x: 480, y: 1024 },
      { x: 56, y: 490 },
      { x: 904, y: 590 },
    ],
    ghostSpawns: [{ x: 480, y: 540 }],
  },
];

export const LEVEL = MAPS[0];

/**
 * @param {string | null} [mapId]
 * @returns {MapDefinition}
 */
export function getMap(mapId) {
  return MAPS.find((map) => map.id === mapId) ?? MAPS[0];
}

/**
 * Raycast from (originX, originY) at angle up to maxDistance against level walls.
 * @param {number} originX
 * @param {number} originY
 * @param {number} angle
 * @param {number} maxDistance
 * @param {MapDefinition} [level]
 * @returns {RayCastHit}
 */
export function castRay(originX, originY, angle, maxDistance, level = LEVEL) {
  const dirX = Math.cos(angle);
  const dirY = Math.sin(angle);
  let closest = maxDistance;

  for (const wall of level.walls) {
    const tMinX =
      dirX !== 0
        ? (wall.x - originX) / dirX
        : originX >= wall.x && originX <= wall.x + wall.width
          ? -Infinity
          : Infinity;
    const tMaxX =
      dirX !== 0 ? (wall.x + wall.width - originX) / dirX : Infinity;
    const tMinY =
      dirY !== 0
        ? (wall.y - originY) / dirY
        : originY >= wall.y && originY <= wall.y + wall.height
          ? -Infinity
          : Infinity;
    const tMaxY =
      dirY !== 0 ? (wall.y + wall.height - originY) / dirY : Infinity;

    const enterX = Math.min(tMinX, tMaxX);
    const exitX = Math.max(tMinX, tMaxX);
    const enterY = Math.min(tMinY, tMaxY);
    const exitY = Math.max(tMinY, tMaxY);

    const enter = Math.max(enterX, enterY);
    const exit = Math.min(exitX, exitY);

    if (exit >= 0 && enter <= exit && enter >= 0 && enter < closest) {
      closest = enter;
    }
  }

  for (const circle of level.circles ?? []) {
    const ocX = originX - circle.x;
    const ocY = originY - circle.y;
    const b = ocX * dirX + ocY * dirY;
    const c = ocX * ocX + ocY * ocY - circle.radius * circle.radius;
    const discriminant = b * b - c;
    if (discriminant >= 0) {
      const t = -b - Math.sqrt(discriminant);
      if (t >= 0 && t < closest) {
        closest = t;
      }
    }
  }

  return {
    distance: closest,
    x: originX + dirX * closest,
    y: originY + dirY * closest,
  };
}
