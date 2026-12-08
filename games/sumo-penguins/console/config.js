/**
 * @typedef {import("../types.js").IceState} IceState
 * @typedef {import("../types.js").MapDefinition} MapDefinition
 * @typedef {import("../types.js").MapId} MapId
 * @typedef {import("../types.js").NextIceState} NextIceState
 * @typedef {import("../types.js").SpawnTransform} SpawnTransform
 */

export const CONFIG = {
  arenaSize: 900,

  // Ice floe sizing & shrinking
  initialIceRadius: 375,
  minIceRadius: 115,
  shrinkPerTurn: 44,

  // Donut map sizing (ring with center ocean hole)
  donutInitialOuterRadius: 385,
  donutMinOuterRadius: 225,
  donutOuterShrinkPerTurn: 32,
  donutInitialInnerRadius: 105,
  donutMaxInnerRadius: 132,
  donutInnerGrowPerTurn: 10,

  // 8-Point Star map sizing
  starInitialOuterRadius: 365,
  starMinOuterRadius: 150,
  starShrinkPerTurn: 40,
  starTipMultiplier: 1.12,
  starValleyMultiplier: 0.56,

  // Penguin sizing & slippery physics
  penguinRadius: 24,
  maxDragDistance: 260,
  powerCurveExponent: 1.45,
  maxLaunchSpeed: 520,
  minLaunchPower: 0.04,
  iceFrictionPer60Fps: 0.982,
  stopSpeedThreshold: 14,
  collisionRestitution: 0.92,

  // Pacing (seconds)
  aimSeconds: 20,
  launchCountdownSeconds: 3,
  arrowFlashSeconds: 0.35,
  breakPauseSeconds: 0.75,
};

/** @type {readonly MapDefinition[]} */
export const MAPS = [
  {
    id: "classic",
    name: "Classic Iceberg",
    subtitle: "Round arctic floe",
  },
  {
    id: "donut",
    name: "Frosty Donut",
    subtitle: "Watch the center hole!",
  },
  {
    id: "star",
    name: "8-Point Star",
    subtitle: "Narrow icy peninsulas",
  },
];

export const PLAYER_COLORS = [
  "#ef4444", // red
  "#3b82f6", // blue
  "#22c55e", // green
  "#f59e0b", // amber
  "#a855f7", // purple
  "#06b6d4", // cyan
  "#ec4899", // pink
  "#84cc16", // lime
];

/**
 * 2-4 players get 2 penguins each; 5-8 players get 1 penguin each.
 * @param {number} playerCount
 * @returns {number}
 */
export function penguinsPerPlayer(playerCount) {
  return playerCount <= 4 ? 2 : 1;
}

/**
 * Initial outer & inner hole radii for a given map.
 * @param {MapId} mapId
 * @returns {IceState}
 */
export function getInitialIceState(mapId) {
  if (mapId === "donut") {
    return {
      iceRadius: CONFIG.donutInitialOuterRadius,
      innerHoleRadius: CONFIG.donutInitialInnerRadius,
    };
  }
  if (mapId === "star") {
    return {
      iceRadius: CONFIG.starInitialOuterRadius,
      innerHoleRadius: 0,
    };
  }
  return {
    iceRadius: CONFIG.initialIceRadius,
    innerHoleRadius: 0,
  };
}

/**
 * Computes the next turn's shrunk radii for a given map.
 * @param {MapId} mapId
 * @param {number} iceRadius
 * @param {number} innerHoleRadius
 * @returns {NextIceState}
 */
export function getNextIceState(mapId, iceRadius, innerHoleRadius) {
  if (mapId === "donut") {
    const nextIceRadius = Math.max(
      CONFIG.donutMinOuterRadius,
      iceRadius - CONFIG.donutOuterShrinkPerTurn
    );
    const nextInnerHoleRadius = Math.min(
      CONFIG.donutMaxInnerRadius,
      innerHoleRadius + CONFIG.donutInnerGrowPerTurn
    );
    return { nextIceRadius, nextInnerHoleRadius };
  }
  if (mapId === "star") {
    return {
      nextIceRadius: Math.max(
        CONFIG.starMinOuterRadius,
        iceRadius - CONFIG.starShrinkPerTurn
      ),
      nextInnerHoleRadius: 0,
    };
  }
  return {
    nextIceRadius: Math.max(
      CONFIG.minIceRadius,
      iceRadius - CONFIG.shrinkPerTurn
    ),
    nextInnerHoleRadius: 0,
  };
}

/**
 * Exact distance from center to the straight polygon edge of the 8-pointed star
 * at any angle, matching the 16-vertex rendered star 1:1.
 * @param {MapId} mapId
 * @param {number} angle
 * @param {number} outerRadius
 * @returns {number}
 */
export function getOuterRadiusAtAngle(mapId, angle, outerRadius) {
  if (mapId !== "star") return outerRadius;

  const tipRadius = outerRadius * CONFIG.starTipMultiplier;
  const valleyRadius = outerRadius * CONFIG.starValleyMultiplier;
  const halfSector = Math.PI / 8; // 22.5° between tip and valley
  const sector = Math.PI / 4; // 45° between consecutive tips

  // Tips sit at -PI/2 + k * (PI/4)
  let offset = (angle + Math.PI / 2) % sector;
  if (offset < 0) offset += sector;
  const phi = offset <= halfSector ? offset : sector - offset;

  const numerator = tipRadius * valleyRadius * Math.sin(halfSector);
  const denominator =
    valleyRadius * Math.sin(halfSector - phi) + tipRadius * Math.sin(phi);
  return numerator / denominator;
}

/**
 * True if (x, y) is safely on solid ice (inside outer edge and outside center hole).
 * @param {number} x
 * @param {number} y
 * @param {MapId} mapId
 * @param {number} outerRadius
 * @param {number} [innerHoleRadius]
 * @returns {boolean}
 */
export function isPointOnIce(x, y, mapId, outerRadius, innerHoleRadius = 0) {
  const center = CONFIG.arenaSize / 2;
  const dx = x - center;
  const dy = y - center;
  const dist = Math.hypot(dx, dy);
  if (innerHoleRadius > 0 && dist < innerHoleRadius) return false;
  const angle = Math.atan2(dy, dx);
  return dist <= getOuterRadiusAtAngle(mapId, angle, outerRadius);
}

/**
 * Fair spawn position & inward facing angle for slot index on each map.
 * @param {MapId} mapId
 * @param {number} index
 * @param {number} totalSlots
 * @param {number} outerRadius
 * @param {number} [innerHoleRadius]
 * @returns {SpawnTransform}
 */
export function getSpawnTransform(
  mapId,
  index,
  totalSlots,
  outerRadius,
  innerHoleRadius = 0
) {
  const center = CONFIG.arenaSize / 2;

  if (mapId === "donut") {
    const angle = (index / totalSlots) * Math.PI * 2 - Math.PI / 2;
    const ringMidRadius = (outerRadius + innerHoleRadius) / 2;
    return {
      x: center + Math.cos(angle) * ringMidRadius,
      y: center + Math.sin(angle) * ringMidRadius,
      angle: angle + Math.PI / 2, // face clockwise along the donut ring
    };
  }

  if (mapId === "star") {
    // Place every penguin centered on one of the 8 star points so nobody spawns near a valley
    const pointIndex = Math.round((index * 8) / totalSlots) % 8;
    const angle = pointIndex * (Math.PI / 4) - Math.PI / 2;
    const pointRadius = outerRadius * 0.66;
    return {
      x: center + Math.cos(angle) * pointRadius,
      y: center + Math.sin(angle) * pointRadius,
      angle: angle + Math.PI, // face inward toward the star hub
    };
  }

  const angle = (index / totalSlots) * Math.PI * 2 - Math.PI / 2;
  const spawnRadius = outerRadius * 0.56;
  return {
    x: center + Math.cos(angle) * spawnRadius,
    y: center + Math.sin(angle) * spawnRadius,
    angle: angle + Math.PI,
  };
}

/**
 * Maps a raw linear drag ratio [0..1] through the fine-control low-end curve.
 * @param {number} ratio
 * @returns {number}
 */
export function dragRatioToPower(ratio) {
  const clamped = Math.max(0, Math.min(1, ratio));
  return Math.pow(clamped, CONFIG.powerCurveExponent);
}

/**
 * Exact unobstructed glide distance on ice for a given launch power [0..1].
 * @param {number} power
 * @returns {number}
 */
export function predictSlideDistance(power) {
  if (power <= CONFIG.minLaunchPower) return 0;
  const launchSpeed = power * CONFIG.maxLaunchSpeed;
  if (launchSpeed <= CONFIG.stopSpeedThreshold) return 0;
  const decayPerSecond = -60 * Math.log(CONFIG.iceFrictionPer60Fps);
  return (launchSpeed - CONFIG.stopSpeedThreshold) / decayPerSecond;
}
