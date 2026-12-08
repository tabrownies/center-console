/**
 * @typedef {import("../types.js").ArenaMap} ArenaMap
 * @typedef {import("../types.js").ArenaObstacle} ArenaObstacle
 * @typedef {import("../types.js").PlayerColor} PlayerColor
 * @typedef {import("../types.js").Point} Point
 */

export const CONFIG = {
  width: 1120,
  height: 680,
  winsToWinMatch: 3,

  // Crowd & movement (players and NPCs share identical speed & radius to blend in!)
  characterRadius: 16,
  moveSpeed: 126,
  npcCount: 26,

  // Water balloon physics
  balloonSpeed: 420,
  megaBalloonSpeed: 510,
  balloonRange: 250,
  megaBalloonRange: 320,
  balloonSplashRadius: 34,
  megaBalloonSplashRadius: 56,
  maxBalloons: 2,
  balloonReloadSeconds: 2.4,
  brickPenaltyCooldownSeconds: 2.6,
  brickRevealSeconds: 3.0,
  brickScatterRadius: 190,
  throwCooldownSeconds: 0.35,

  // Match pacing & Crowd Thinning ("Pool Closing")
  countdownSeconds: 3,
  roundEndDelaySeconds: 3.2,
  crowdThinStartSeconds: 8,
  crowdThinIntervalSeconds: 5.5,
  crowdThinBatchSize: 3,
  umbrellaBlowStartSeconds: 30,
  umbrellaBlowDurationSeconds: 1.8,
  whistleShrinkDurationSeconds: 32,
  minSafeRadius: 120,
};

/** @type {PlayerColor[]} */
export const PLAYER_COLORS = [
  { name: "Red", body: "#ef4444", light: "#fca5a5" },
  { name: "Orange", body: "#f97316", light: "#fdba74" },
  { name: "Yellow", body: "#eab308", light: "#fef08a" },
  { name: "Green", body: "#22c55e", light: "#86efac" },
  { name: "Cyan", body: "#06b6d4", light: "#67e8f9" },
  { name: "Blue", body: "#3b82f6", light: "#93c5fd" },
  { name: "Purple", body: "#a855f7", light: "#d8b4fe" },
  { name: "Pink", body: "#ec4899", light: "#f9a8d4" },
];

/**
 * 3 vibrant 90s poolside / boardwalk maps.
 * Obstacles:
 * - kind: "pool" (deep turquoise water — blocks walking, balloons fly over!)
 * - kind: "chair" (lounge chairs — blocks walking, balloons fly over!)
 * - kind: "umbrella" (tall striped umbrella poles — solid cover that blocks balloons & walking!)
 * - kind: "cabana" (tall shaded deck hut — blocks walking & balloons!)
 * @type {ArenaMap[]}
 */
export const MAPS = [
  {
    id: "sunset-pool",
    name: "Sunset Pool Deck",
    obstacles: [
      // Center swimming pool
      { kind: "pool", x: 430, y: 245, w: 260, h: 190 },
      // Striped beach umbrellas (tall cover)
      { kind: "umbrella", x: 200, y: 170, r: 34, colorA: "#f97316", colorB: "#ffffff" },
      { kind: "umbrella", x: 920, y: 170, r: 34, colorA: "#ec4899", colorB: "#ffffff" },
      { kind: "umbrella", x: 200, y: 510, r: 34, colorA: "#ec4899", colorB: "#ffffff" },
      { kind: "umbrella", x: 920, y: 510, r: 34, colorA: "#f97316", colorB: "#ffffff" },
      // Poolside lounge chairs
      { kind: "chair", x: 350, y: 120, w: 72, h: 32, color: "#38bdf8" },
      { kind: "chair", x: 698, y: 120, w: 72, h: 32, color: "#facc15" },
      { kind: "chair", x: 350, y: 528, w: 72, h: 32, color: "#facc15" },
      { kind: "chair", x: 698, y: 528, w: 72, h: 32, color: "#38bdf8" },
    ],
  },
  {
    id: "cabana-club",
    name: "Cabana Club",
    obstacles: [
      // Twin side pools
      { kind: "pool", x: 165, y: 240, w: 170, h: 200 },
      { kind: "pool", x: 785, y: 240, w: 170, h: 200 },
      // Central snack bar cabana
      { kind: "cabana", x: 490, y: 280, w: 140, h: 120 },
      // Umbrellas at top & bottom lanes
      { kind: "umbrella", x: 420, y: 130, r: 32, colorA: "#facc15", colorB: "#ef4444" },
      { kind: "umbrella", x: 700, y: 130, r: 32, colorA: "#38bdf8", colorB: "#ffffff" },
      { kind: "umbrella", x: 420, y: 550, r: 32, colorA: "#38bdf8", colorB: "#ffffff" },
      { kind: "umbrella", x: 700, y: 550, r: 32, colorA: "#facc15", colorB: "#ef4444" },
    ],
  },
  {
    id: "boardwalk-pier",
    name: "Boardwalk Splash",
    obstacles: [
      // 4 small corner splash pools
      { kind: "pool", x: 230, y: 145, w: 135, h: 115 },
      { kind: "pool", x: 755, y: 145, w: 135, h: 115 },
      { kind: "pool", x: 230, y: 420, w: 135, h: 115 },
      { kind: "pool", x: 755, y: 420, w: 135, h: 115 },
      // Center giant umbrella & side cabanas
      { kind: "umbrella", x: 560, y: 340, r: 42, colorA: "#ec4899", colorB: "#fde047" },
      { kind: "chair", x: 524, y: 110, w: 72, h: 32, color: "#22c55e" },
      { kind: "chair", x: 524, y: 538, w: 72, h: 32, color: "#22c55e" },
      { kind: "umbrella", x: 110, y: 340, r: 30, colorA: "#38bdf8", colorB: "#ffffff" },
      { kind: "umbrella", x: 1010, y: 340, r: 30, colorA: "#38bdf8", colorB: "#ffffff" },
    ],
  },
];

/**
 * @param {number} x
 * @param {number} y
 * @param {ArenaObstacle} obstacle
 * @param {number} [pad]
 * @returns {boolean}
 */
export function isPointInsideObstacle(x, y, obstacle, pad = 0) {
  if (obstacle.kind === "umbrella") {
    return Math.hypot(x - obstacle.x, y - obstacle.y) < obstacle.r + pad;
  }
  return (
    x >= obstacle.x - pad &&
    x <= obstacle.x + obstacle.w + pad &&
    y >= obstacle.y - pad &&
    y <= obstacle.y + obstacle.h + pad
  );
}

/**
 * @param {Point} entity
 * @param {number} radius
 * @param {ArenaMap} map
 * @param {boolean} [ignoreUmbrellas]
 * @returns {void}
 */
export function resolveCircleAgainstMap(entity, radius, map, ignoreUmbrellas = false) {
  const margin = radius + 16;
  entity.x = Math.max(margin, Math.min(CONFIG.width - margin, entity.x));
  entity.y = Math.max(margin, Math.min(CONFIG.height - margin, entity.y));

  for (let pass = 0; pass < 3; pass++) {
    for (const obstacle of map.obstacles) {
      if (obstacle.kind === "umbrella") {
        if (ignoreUmbrellas) continue;
        // Walk under canopy slightly, collide with center pole + table
        const tableRadius = obstacle.r * 0.48;
        const dx = entity.x - obstacle.x;
        const dy = entity.y - obstacle.y;
        const minDist = radius + tableRadius;
        const distSq = dx * dx + dy * dy;
        if (distSq < minDist * minDist) {
          const dist = Math.sqrt(distSq);
          if (dist > 0.001) {
            const push = minDist - dist;
            entity.x += (dx / dist) * push;
            entity.y += (dy / dist) * push;
          } else {
            entity.x += minDist;
          }
        }
      } else {
        const closestX = Math.max(
          obstacle.x,
          Math.min(entity.x, obstacle.x + obstacle.w)
        );
        const closestY = Math.max(
          obstacle.y,
          Math.min(entity.y, obstacle.y + obstacle.h)
        );
        const dx = entity.x - closestX;
        const dy = entity.y - closestY;
        const distSq = dx * dx + dy * dy;
        if (distSq < radius * radius) {
          const dist = Math.sqrt(distSq);
          if (dist > 0.001) {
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
}

/**
 * @param {ArenaMap} map
 * @param {Point[]} [existingPoints]
 * @param {number} [minSpacing]
 * @returns {Point}
 */
export function findOpenDeckSpot(map, existingPoints = [], minSpacing = 44) {
  const margin = 46;
  for (let attempt = 0; attempt < 200; attempt++) {
    const x = margin + Math.random() * (CONFIG.width - margin * 2);
    const y = margin + Math.random() * (CONFIG.height - margin * 2);
    const blocked = map.obstacles.some((obstacle) =>
      isPointInsideObstacle(x, y, obstacle, CONFIG.characterRadius + 8)
    );
    if (blocked) continue;
    const crowded = existingPoints.some(
      (point) => Math.hypot(point.x - x, point.y - y) < minSpacing
    );
    if (!crowded) return { x, y };
  }
  return { x: 80, y: 80 };
}
