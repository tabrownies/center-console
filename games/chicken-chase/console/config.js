/**
 * @typedef {import("../types.js").CorralGate} CorralGate
 * @typedef {import("../types.js").CowboyColorDefinition} CowboyColorDefinition
 * @typedef {import("../types.js").GameConfiguration} GameConfiguration
 * @typedef {import("../types.js").MapDefinition} MapDefinition
 * @typedef {import("../types.js").MapObstacle} MapObstacle
 * @typedef {import("../types.js").RadarHeat} RadarHeat
 * @typedef {import("../types.js").WorldPoint} WorldPoint
 */

/** @type {GameConfiguration} */
export const CONFIG = {
  // Match timings (seconds)
  headStartSeconds: 10,
  roundSeconds: 150, // Fallback / 1-Cowboy duration
  roundSecondsByCowboys: {
    1: 150,
    2: 125,
    3: 105,
    4: 90,
  },

  // Speeds (world units per second in 72x72 arena)
  chickenSpeed: 11.8,
  chickenBoostSpeed: 15.6,
  cowboySpeed: 10.2,

  // Chicken Flutter Dash & multi-cowboy feather shield
  flutterDuration: 1.3,
  flutterCooldown: 12.0,
  chickenHitInvulnSeconds: 2.5,
  chickenHitBoostSeconds: 2.2,

  // Cowboy Dive / Tackle
  diveSpeed: 18.8,
  diveDuration: 0.34,
  diveRecoverDuration: 0.55,

  // Cowboy pulsed Hot/Warm/Cold radar (replaces exact live yardage)
  radarPulseSeconds: 3.0,
  radarCloseYards: 15,
  radarWarmYards: 30,

  // Golden Chili speed-boost pickup for the Chicken
  chiliFirstSpawnSeconds: 18,
  chiliRespawnSeconds: 20,
  chiliBoostDuration: 5.0,

  // Radii & collisions
  arenaHalfSize: 36,
  playerRadius: 1.0,
  catchDistance: 2.05,
  diveCatchDistance: 2.55,
};

/**
 * @param {number} yards
 * @returns {RadarHeat}
 */
export function getRadarHeat(yards) {
  if (yards < CONFIG.radarCloseYards) {
    return { label: "🔥 CLOSE!", color: "#ef4444" };
  }
  if (yards < CONFIG.radarWarmYards) {
    return { label: "🌡️ WARM", color: "#f59e0b" };
  }
  return { label: "❄️ FAR", color: "#38bdf8" };
}

/** @type {CowboyColorDefinition[]} */
export const COWBOY_COLORS = [
  { name: "Red", hex: "#ef4444", num: 0xef4444 },
  { name: "Blue", hex: "#3b82f6", num: 0x3b82f6 },
  { name: "Green", hex: "#22c55e", num: 0x22c55e },
  { name: "Gold", hex: "#f59e0b", num: 0xf59e0b },
];

// Gates sealing the central pen during the 10-second head start
/** @type {CorralGate[]} */
export const CORRAL_GATES = [
  { x: 0, z: -7.2, w: 6.6, d: 0.9, h: 2.4 },
  { x: 0, z: 7.2, w: 6.6, d: 0.9, h: 2.4 },
  { x: -7.2, z: 0, w: 0.9, d: 6.6, h: 2.4 },
  { x: 7.2, z: 0, w: 0.9, d: 6.6, h: 2.4 },
];

/** @type {WorldPoint[]} */
export const COWBOY_SPAWNS = [
  { x: -3.2, z: -3.2 },
  { x: 3.2, z: -3.2 },
  { x: -3.2, z: 3.2 },
  { x: 3.2, z: 3.2 },
];

/** @type {WorldPoint[]} */
export const CHICKEN_SPAWNS = [
  { x: 0, z: -13 },
  { x: 0, z: 13 },
  { x: -13, z: 0 },
  { x: 13, z: 0 },
];

/**
 * @param {number} outerColor
 * @param {number} corralColor
 * @returns {MapObstacle[]}
 */
function buildPerimeterAndCorral(outerColor, corralColor) {
  return [
    // Outer arena perimeter walls
    { x: 0, z: -36.5, w: 74, d: 1.4, h: 3.6, color: outerColor, kind: "fence" },
    { x: 0, z: 36.5, w: 74, d: 1.4, h: 3.6, color: outerColor, kind: "fence" },
    { x: -36.5, z: 0, w: 1.4, d: 74, h: 3.6, color: outerColor, kind: "fence" },
    { x: 36.5, z: 0, w: 1.4, d: 74, h: 3.6, color: outerColor, kind: "fence" },
    // Central pen corner walls (leaves 4 wide 6-unit gates at N, S, E, W)
    { x: -5.5, z: -7.2, w: 4.4, d: 1.1, h: 2.6, color: corralColor, kind: "corral" },
    { x: 5.5, z: -7.2, w: 4.4, d: 1.1, h: 2.6, color: corralColor, kind: "corral" },
    { x: -5.5, z: 7.2, w: 4.4, d: 1.1, h: 2.6, color: corralColor, kind: "corral" },
    { x: 5.5, z: 7.2, w: 4.4, d: 1.1, h: 2.6, color: corralColor, kind: "corral" },
    { x: -7.2, z: -5.5, w: 1.1, d: 4.4, h: 2.6, color: corralColor, kind: "corral" },
    { x: -7.2, z: 5.5, w: 1.1, d: 4.4, h: 2.6, color: corralColor, kind: "corral" },
    { x: 7.2, z: -5.5, w: 1.1, d: 4.4, h: 2.6, color: corralColor, kind: "corral" },
    { x: 7.2, z: 5.5, w: 1.1, d: 4.4, h: 2.6, color: corralColor, kind: "corral" },
  ];
}

/** @type {MapDefinition[]} */
export const MAPS = [
  // 1. WILD WEST RANCH
  {
    id: "ranch",
    name: "Wild West Ranch",
    subtitle: "Classic barns, hayfields & open trails",
    skyColor: 0x87ceeb,
    fogColor: 0x87ceeb,
    corralFloorColor: 0xe3c391,
    pathColor: 0xd6b582,
    gateColor: 0xf59e0b,
    centerZoneName: "Center Corral",
    zones: [
      { id: "nw", name: "Red Barn", color: "#dc2626", floor: 0xc26a5a, qx: -1, qz: -1 },
      { id: "ne", name: "Yellow Hayfield", color: "#eab308", floor: 0xd9b95b, qx: 1, qz: -1 },
      { id: "sw", name: "Green Pasture", color: "#16a34a", floor: 0x5ca35e, qx: -1, qz: 1 },
      { id: "se", name: "Blue Water Tower", color: "#2563eb", floor: 0x5e8ec4, qx: 1, qz: 1 },
    ],
    conveyors: [],
    chiliSpawns: [
      { x: -31, z: -31 },
      { x: 31, z: -31 },
      { x: -31, z: 31 },
      { x: 31, z: 31 },
      { x: 0, z: -30 },
      { x: 0, z: 30 },
    ],
    obstacles: [
      ...buildPerimeterAndCorral(0x6b4423, 0x8b5a2b),
      // NW: Red Barn
      { x: -22, z: -22, w: 10, d: 7, h: 5.6, color: 0xb91c1c, kind: "barn" },
      { x: -12, z: -29, w: 3.5, d: 6.5, h: 3.4, color: 0x991b1b, kind: "wall" },
      { x: -29, z: -12, w: 6.5, d: 3.5, h: 3.4, color: 0x991b1b, kind: "wall" },
      { x: -15, z: -14, w: 3.2, d: 3.2, h: 2.8, color: 0xd97706, kind: "hay" },
      // NE: Yellow Hayfield
      { x: 21, z: -23, w: 9, d: 4.5, h: 3.4, color: 0xca8a04, kind: "hay" },
      { x: 24, z: -13, w: 4.5, d: 8.5, h: 3.4, color: 0xeab308, kind: "hay" },
      { x: 12, z: -27, w: 4.2, d: 4.2, h: 4.2, color: 0xa16207, kind: "silo" },
      { x: 14, z: -15, w: 5.5, d: 3.2, h: 2.8, color: 0xca8a04, kind: "hay" },
      // SW: Green Pasture
      { x: -23, z: 22, w: 10, d: 3.2, h: 3.6, color: 0x15803d, kind: "hedge" },
      { x: -26, z: 13, w: 3.2, d: 8.5, h: 3.6, color: 0x166534, kind: "hedge" },
      { x: -13, z: 27, w: 3.6, d: 7, h: 3.6, color: 0x15803d, kind: "hedge" },
      { x: -14, z: 14, w: 3.8, d: 3.8, h: 3.8, color: 0x16a34a, kind: "hedge" },
      // SE: Blue Water Tower
      { x: 22, z: 22, w: 7, d: 7, h: 7.2, color: 0x1d4ed8, kind: "tower" },
      { x: 12, z: 29, w: 7, d: 3, h: 3.2, color: 0x2563eb, kind: "wall" },
      { x: 29, z: 12, w: 3, d: 7, h: 3.2, color: 0x2563eb, kind: "wall" },
      { x: 14, z: 15, w: 3.6, d: 3.6, h: 2.8, color: 0x38bdf8, kind: "trough" },
      // Crossroads sightline breakers
      { x: 0, z: -20, w: 4.5, d: 3.2, h: 3.6, color: 0x7c5333, kind: "arch" },
      { x: 0, z: 20, w: 4.5, d: 3.2, h: 3.6, color: 0x7c5333, kind: "arch" },
      { x: -20, z: 0, w: 3.2, d: 4.5, h: 3.6, color: 0x7c5333, kind: "arch" },
      { x: 20, z: 0, w: 3.2, d: 4.5, h: 3.6, color: 0x7c5333, kind: "arch" },
    ],
  },

  // 2. GROCERY STORE — Supermarket Scramble (long aisles + cut-throughs)
  {
    id: "grocery",
    name: "Supermarket Scramble",
    subtitle: "Long grocery aisles & quick cut-throughs",
    skyColor: 0xdbeafe,
    fogColor: 0xdbeafe,
    corralFloorColor: 0xe2e8f0,
    pathColor: 0xf1f5f9,
    gateColor: 0xef4444,
    centerZoneName: "Cart Corral",
    zones: [
      { id: "nw", name: "Produce", color: "#16a34a", floor: 0x6ec274, qx: -1, qz: -1 },
      { id: "ne", name: "Bakery & Deli", color: "#d97706", floor: 0xe6c278, qx: 1, qz: -1 },
      { id: "sw", name: "Frozen Foods", color: "#0284c7", floor: 0x7ab8e8, qx: -1, qz: 1 },
      { id: "se", name: "Checkout Lanes", color: "#dc2626", floor: 0xd97c7c, qx: 1, qz: 1 },
    ],
    conveyors: [],
    chiliSpawns: [
      { x: -31, z: -31 },
      { x: 31, z: -31 },
      { x: -31, z: 31 },
      { x: 31, z: 31 },
      { x: 0, z: -28 },
      { x: 0, z: 28 },
    ],
    obstacles: [
      ...buildPerimeterAndCorral(0x475569, 0xdc2626),
      // NW: Produce fruit stands (chunky angled market islands)
      { x: -24, z: -26, w: 11, d: 3.2, h: 3.2, color: 0x15803d, kind: "produce" },
      { x: -13, z: -20, w: 4.5, d: 6.5, h: 3.2, color: 0x22c55e, kind: "produce" },
      { x: -25, z: -15, w: 8.5, d: 3.6, h: 3.0, color: 0x16a34a, kind: "produce" },
      { x: -17, z: -31, w: 6, d: 2.8, h: 3.4, color: 0x84cc16, kind: "produce" },
      // NE: Bakery & Deli display counters
      { x: 22, z: -28, w: 13, d: 3.2, h: 4.2, color: 0xb45309, kind: "deli" },
      { x: 14, z: -19, w: 9, d: 3.0, h: 3.6, color: 0xd97706, kind: "shelf" },
      { x: 27, z: -16, w: 3.4, d: 10, h: 3.6, color: 0xf59e0b, kind: "shelf" },
      { x: 15, z: -11, w: 4.5, d: 3.0, h: 3.2, color: 0x92400e, kind: "shelf" },
      // SW: Frozen Foods (long parallel freezer aisles with cut-through gaps!)
      { x: -26, z: 14, w: 2.8, d: 12, h: 4.0, color: 0x0369a1, kind: "freezer" },
      { x: -17, z: 17, w: 2.8, d: 13, h: 4.0, color: 0x0284c7, kind: "freezer" },
      { x: -26, z: 29, w: 2.8, d: 7, h: 4.0, color: 0x0369a1, kind: "freezer" },
      { x: -12, z: 29, w: 8, d: 2.8, h: 3.8, color: 0x0ea5e9, kind: "freezer" },
      // SE: Checkout Lanes (parallel staggered register islands)
      { x: 13, z: 16, w: 2.6, d: 9.5, h: 3.2, color: 0xb91c1c, kind: "checkout" },
      { x: 21, z: 18, w: 2.6, d: 9.5, h: 3.2, color: 0xdc2626, kind: "checkout" },
      { x: 29, z: 16, w: 2.6, d: 9.5, h: 3.2, color: 0xb91c1c, kind: "checkout" },
      { x: 21, z: 30, w: 12, d: 2.8, h: 3.4, color: 0x991b1b, kind: "checkout" },
      // Endcap promo displays on main aisles
      { x: 0, z: -21, w: 4.2, d: 3.0, h: 3.6, color: 0xf97316, kind: "endcap" },
      { x: 0, z: 21, w: 4.2, d: 3.0, h: 3.6, color: 0xf97316, kind: "endcap" },
      { x: -21, z: 0, w: 3.0, d: 4.2, h: 3.6, color: 0x3b82f6, kind: "endcap" },
      { x: 21, z: 0, w: 3.0, d: 4.2, h: 3.6, color: 0x3b82f6, kind: "endcap" },
    ],
  },

  // 3. KIDS PLAYGROUND — Recess Rumble (tight juke pillars & colorful play blocks)
  {
    id: "playground",
    name: "Recess Rumble",
    subtitle: "Jungle gyms, sandcastles & tight juke pillars",
    skyColor: 0x7dd3fc,
    fogColor: 0x93c5fd,
    corralFloorColor: 0x38bdf8,
    pathColor: 0xfef3c7,
    gateColor: 0xfacc15,
    centerZoneName: "Ball Pit",
    zones: [
      { id: "nw", name: "Jungle Gym", color: "#ef4444", floor: 0xd9756c, qx: -1, qz: -1 },
      { id: "ne", name: "Sandbox", color: "#eab308", floor: 0xe8ca7c, qx: 1, qz: -1 },
      { id: "sw", name: "Picnic Park", color: "#22c55e", floor: 0x5eb868, qx: -1, qz: 1 },
      { id: "se", name: "Splash Pad", color: "#06b6d4", floor: 0x59b6d9, qx: 1, qz: 1 },
    ],
    conveyors: [],
    chiliSpawns: [
      { x: -31, z: -31 },
      { x: 31, z: -31 },
      { x: -23, z: 32 },
      { x: 22, z: 32 },
      { x: -18, z: 0 },
      { x: 18, z: 0 },
    ],
    obstacles: [
      ...buildPerimeterAndCorral(0x16a34a, 0xec4899),
      // NW: Jungle Gym (bright climbing cubes & chunky slide towers)
      { x: -24, z: -24, w: 5.5, d: 5.5, h: 6.2, color: 0xef4444, kind: "tower" },
      { x: -14, z: -26, w: 3.8, d: 3.8, h: 4.0, color: 0xfacc15, kind: "playcube" },
      { x: -27, z: -13, w: 3.8, d: 3.8, h: 4.0, color: 0x3b82f6, kind: "playcube" },
      { x: -15, z: -15, w: 4.2, d: 3.2, h: 3.4, color: 0xf97316, kind: "playcube" },
      { x: -31, z: -23, w: 3.0, d: 6.0, h: 3.2, color: 0xa855f7, kind: "playcube" },
      // NE: Sandbox (sandcastle turrets & giant toy blocks)
      { x: 22, z: -22, w: 6.5, d: 6.5, h: 5.0, color: 0xd97706, kind: "castle" },
      { x: 13, z: -28, w: 3.6, d: 3.6, h: 3.8, color: 0xf59e0b, kind: "castle" },
      { x: 29, z: -14, w: 3.6, d: 3.6, h: 3.8, color: 0xef4444, kind: "playcube" },
      { x: 14, z: -14, w: 3.4, d: 3.4, h: 3.2, color: 0x06b6d4, kind: "playcube" },
      { x: 24, z: -11, w: 5.0, d: 2.8, h: 3.0, color: 0xfacc15, kind: "playcube" },
      // SW: Picnic Park (picnic tables & shade pavilion)
      { x: -22, z: 22, w: 7.5, d: 5.5, h: 4.8, color: 0x15803d, kind: "barn" },
      { x: -13, z: 14, w: 4.8, d: 2.8, h: 2.8, color: 0x92400e, kind: "bench" },
      { x: -28, z: 13, w: 4.8, d: 2.8, h: 2.8, color: 0x92400e, kind: "bench" },
      { x: -13, z: 28, w: 4.8, d: 2.8, h: 2.8, color: 0x92400e, kind: "bench" },
      { x: -29, z: 28, w: 3.6, d: 3.6, h: 3.6, color: 0x22c55e, kind: "hedge" },
      // SE: Splash Pad (fountain centerpiece + bright water pillars)
      { x: 22, z: 22, w: 5.6, d: 5.6, h: 6.4, color: 0x0284c7, kind: "tower" },
      { x: 13, z: 16, w: 3.2, d: 3.2, h: 3.8, color: 0xec4899, kind: "playcube" },
      { x: 29, z: 15, w: 3.2, d: 3.2, h: 3.8, color: 0xfacc15, kind: "playcube" },
      { x: 15, z: 29, w: 3.2, d: 3.2, h: 3.8, color: 0x22c55e, kind: "playcube" },
      { x: 29, z: 29, w: 3.2, d: 3.2, h: 3.8, color: 0xf97316, kind: "playcube" },
      // Playful crossroads blocks
      { x: 0, z: -23, w: 3.6, d: 3.6, h: 3.6, color: 0xec4899, kind: "playcube" },
      { x: 0, z: 23, w: 3.6, d: 3.6, h: 3.6, color: 0xa855f7, kind: "playcube" },
      { x: -24, z: 0, w: 3.6, d: 3.6, h: 3.6, color: 0xfacc15, kind: "playcube" },
      { x: 24, z: 0, w: 3.6, d: 3.6, h: 3.6, color: 0x38bdf8, kind: "playcube" },
    ],
  },

  // 4. FACTORY — Cluck Works (tall sightline-blocking machines + 4 CONVEYOR BELTS!)
  {
    id: "factory",
    name: "Cluck Works Factory",
    subtitle: "Heavy machinery & 4 speed-boost conveyor belts!",
    skyColor: 0x94a3b8,
    fogColor: 0x94a3b8,
    corralFloorColor: 0x64748b,
    pathColor: 0x94a3b8,
    gateColor: 0xfacc15,
    centerZoneName: "Security Cage",
    zones: [
      { id: "nw", name: "Boiler Room", color: "#dc2626", floor: 0xb5655d, qx: -1, qz: -1 },
      { id: "ne", name: "Loading Dock", color: "#d97706", floor: 0xcfa055, qx: 1, qz: -1 },
      { id: "sw", name: "Chemical Wing", color: "#10b981", floor: 0x4fa88a, qx: -1, qz: 1 },
      { id: "se", name: "Assembly Floor", color: "#2563eb", floor: 0x5b7fa6, qx: 1, qz: 1 },
    ],
    // Clockwise express conveyor belt loop around the factory!
    conveyors: [
      { x: 0, z: -19, w: 18, d: 3.6, dirX: 1, dirZ: 0, speed: 6.8 },
      { x: 19, z: 0, w: 3.6, d: 18, dirX: 0, dirZ: 1, speed: 6.8 },
      { x: 0, z: 19, w: 18, d: 3.6, dirX: -1, dirZ: 0, speed: 6.8 },
      { x: -19, z: 0, w: 3.6, d: 18, dirX: 0, dirZ: -1, speed: 6.8 },
    ],
    chiliSpawns: [
      { x: -31, z: -31 },
      { x: 31, z: -31 },
      { x: -31, z: 31 },
      { x: 31, z: 31 },
      { x: 0, z: -31 },
      { x: 0, z: 31 },
    ],
    obstacles: [
      ...buildPerimeterAndCorral(0x334155, 0x475569),
      // NW: Boiler Room (tall furnaces & L-corridors)
      { x: -24, z: -26, w: 9.5, d: 5.5, h: 6.4, color: 0x991b1b, kind: "boiler" },
      { x: -14, z: -27, w: 3.6, d: 8.5, h: 4.8, color: 0x7f1d1d, kind: "machine" },
      { x: -28, z: -15, w: 7.5, d: 3.6, h: 4.6, color: 0xb91c1c, kind: "machine" },
      { x: -12, z: -12, w: 3.4, d: 3.4, h: 4.2, color: 0x475569, kind: "crate" },
      // NE: Loading Dock (shipping containers & crate stacks)
      { x: 25, z: -26, w: 10, d: 4.2, h: 5.0, color: 0xb45309, kind: "crate" },
      { x: 14, z: -28, w: 4.5, d: 6.5, h: 4.4, color: 0xd97706, kind: "crate" },
      { x: 29, z: -15, w: 4.2, d: 9.5, h: 5.0, color: 0x92400e, kind: "crate" },
      { x: 12, z: -12, w: 3.4, d: 3.4, h: 4.2, color: 0x475569, kind: "crate" },
      // SW: Chemical Wing (glowing lime-capped vats & tanks)
      { x: -25, z: 25, w: 6.5, d: 6.5, h: 6.0, color: 0x047857, kind: "vat" },
      { x: -14, z: 27, w: 4.2, d: 7.5, h: 4.8, color: 0x065f46, kind: "machine" },
      { x: -29, z: 14, w: 4.5, d: 8.0, h: 4.8, color: 0x059669, kind: "vat" },
      { x: -12, z: 12, w: 3.4, d: 3.4, h: 4.2, color: 0x475569, kind: "crate" },
      // SE: Assembly Floor (heavy steel-blue presses & bulkheads)
      { x: 24, z: 25, w: 9.5, d: 5.5, h: 5.8, color: 0x1d4ed8, kind: "machine" },
      { x: 14, z: 27, w: 3.6, d: 8.5, h: 4.8, color: 0x1e40af, kind: "machine" },
      { x: 29, z: 15, w: 4.5, d: 7.5, h: 4.8, color: 0x2563eb, kind: "machine" },
      { x: 12, z: 12, w: 3.4, d: 3.4, h: 4.2, color: 0x475569, kind: "crate" },
    ],
  },

  // 5. COUNTY FAIR — Carnival Chaos (Corn Maze, Midway, Food Court, Bumper Cars!)
  {
    id: "fair",
    name: "County Fair",
    subtitle: "Sneaky corn maze, carnival booths & Big Top!",
    skyColor: 0x93c5fd,
    fogColor: 0xfde68a,
    corralFloorColor: 0xfef3c7,
    pathColor: 0xf5d0a9,
    gateColor: 0xdc2626,
    centerZoneName: "Big Top",
    zones: [
      { id: "nw", name: "Corn Maze", color: "#65a30d", floor: 0x8ea852, qx: -1, qz: -1 },
      { id: "ne", name: "Midway Games", color: "#eab308", floor: 0xe3be5e, qx: 1, qz: -1 },
      { id: "sw", name: "Food Court", color: "#ec4899", floor: 0xd9788e, qx: -1, qz: 1 },
      { id: "se", name: "Bumper Cars", color: "#6366f1", floor: 0x6b7fd7, qx: 1, qz: 1 },
    ],
    conveyors: [],
    chiliSpawns: [
      { x: -31, z: -31 },
      { x: 31, z: -31 },
      { x: -31, z: 31 },
      { x: 31, z: 31 },
      { x: 0, z: -30 },
      { x: 0, z: 30 },
    ],
    obstacles: [
      ...buildPerimeterAndCorral(0x991b1b, 0xdc2626),
      // NW: Sneaky Corn Maze (tall golden-green stalks with zigzag turns!)
      { x: -24, z: -28, w: 12, d: 2.6, h: 4.6, color: 0x4d7c0f, kind: "corn" },
      { x: -13, z: -22, w: 2.6, d: 10, h: 4.6, color: 0x65a30d, kind: "corn" },
      { x: -26, z: -19, w: 10, d: 2.6, h: 4.6, color: 0x4d7c0f, kind: "corn" },
      { x: -20, z: -12, w: 2.6, d: 8.5, h: 4.6, color: 0x65a30d, kind: "corn" },
      { x: -30, z: -11, w: 6, d: 2.6, h: 4.6, color: 0x4d7c0f, kind: "corn" },
      // NE: Midway Games (striped carnival booths + tall Ferris tower!)
      { x: 24, z: -24, w: 7.5, d: 7.5, h: 7.4, color: 0xd97706, kind: "tower" },
      { x: 13, z: -27, w: 6.0, d: 4.2, h: 4.2, color: 0xdc2626, kind: "tent" },
      { x: 29, z: -12, w: 4.2, d: 6.0, h: 4.2, color: 0x2563eb, kind: "tent" },
      { x: 14, z: -14, w: 4.6, d: 4.6, h: 4.0, color: 0x16a34a, kind: "tent" },
      // SW: Food Court (funnel cake & lemonade stalls)
      { x: -23, z: 23, w: 7.0, d: 6.0, h: 4.4, color: 0xdb2777, kind: "tent" },
      { x: -13, z: 15, w: 4.6, d: 4.6, h: 3.8, color: 0xf59e0b, kind: "tent" },
      { x: -29, z: 13, w: 4.6, d: 4.6, h: 3.8, color: 0x06b6d4, kind: "tent" },
      { x: -13, z: 29, w: 6.0, d: 3.6, h: 3.6, color: 0xbe185d, kind: "stall" },
      // SE: Bumper Cars (neon-styled pavilion pillars & barriers)
      { x: 22, z: 22, w: 8.0, d: 6.0, h: 5.0, color: 0x4f46e5, kind: "barn" },
      { x: 12, z: 18, w: 3.2, d: 7.5, h: 3.4, color: 0x7c3aed, kind: "wall" },
      { x: 28, z: 13, w: 7.5, d: 3.2, h: 3.4, color: 0x2563eb, kind: "wall" },
      { x: 15, z: 30, w: 7.5, d: 3.2, h: 3.4, color: 0xec4899, kind: "wall" },
      // Festive midway arch pillars
      { x: 0, z: -21, w: 4.2, d: 3.2, h: 4.0, color: 0xdc2626, kind: "tent" },
      { x: 0, z: 21, w: 4.2, d: 3.2, h: 4.0, color: 0xec4899, kind: "tent" },
      { x: -21, z: 0, w: 3.2, d: 4.2, h: 4.0, color: 0x65a30d, kind: "corn" },
      { x: 21, z: 0, w: 3.2, d: 4.2, h: 4.0, color: 0x4f46e5, kind: "tent" },
    ],
  },
];

/**
 * @param {string} mapId
 * @returns {MapDefinition}
 */
export function getMapById(mapId) {
  return MAPS.find((map) => map.id === mapId) ?? MAPS[0];
}

/**
 * @param {number} x
 * @param {number} z
 * @param {MapDefinition} [map]
 * @returns {string}
 */
export function getZoneName(x, z, map = MAPS[0]) {
  if (Math.abs(x) < 7 && Math.abs(z) < 7) return map.centerZoneName;
  const qx = x < 0 ? -1 : 1;
  const qz = z < 0 ? -1 : 1;
  const zone = map.zones.find((zInfo) => zInfo.qx === qx && zInfo.qz === qz);
  return zone ? zone.name : map.centerZoneName;
}

// Backward-compatible default exports pointing to Ranch
export const ZONE_INFO = MAPS[0].zones;
export const OBSTACLES = MAPS[0].obstacles;
export const CHILI_SPAWNS = MAPS[0].chiliSpawns;
