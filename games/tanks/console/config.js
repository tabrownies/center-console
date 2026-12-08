/**
 * @typedef {import("../types.js").MapDefinition} MapDefinition
 * @typedef {import("../types.js").MapDrawHelpers} MapDrawHelpers
 * @typedef {import("../types.js").MapTile} MapTile
 * @typedef {import("../types.js").NamedTankColor} NamedTankColor
 * @typedef {import("../types.js").ParsedMap} ParsedMap
 * @typedef {import("../types.js").Point} Point
 * @typedef {import("../types.js").PowerUpDefinition} PowerUpDefinition
 * @typedef {import("../types.js").PowerUpId} PowerUpId
 */

export const CONFIG = {
  winsToWinMatch: 5,
  tileSize: 40, // Small: 28x17 (1120x680), Large: 49x30 (1960x1200, ~3x area)
  cols: 28,
  rows: 17,

  // Tank movement & sizing
  tankSpeed: 122,
  tankRadius: 15,
  largeTankSpeedMultiplier: 1.18,

  // Shells (classic 5-shell cap + 1 ricochet bounce)
  shellSpeed: 305,
  shellRadius: 5,
  largeShellSpeedMultiplier: 1.15,
  maxShellsPerTank: 5,
  maxShellBounces: 1,
  fireCooldownSeconds: 0.16,

  // Bombs / Landmines
  maxMinesPerTank: 2,
  mineArmSeconds: 0.9,
  mineFuseSeconds: 6.5,
  mineTriggerRadius: 34,
  mineBlastRadius: 84,
  mineCooldownSeconds: 0.35,

  // Mystery Parachute Power-Ups (optional lobby toggle)
  powerUpDurationSeconds: 15,
  powerUpFirstDropSeconds: 7,
  powerUpDropIntervalSeconds: 12,
  powerUpParachuteSeconds: 2.4,
  powerUpRadius: 15,
  maxCratesSmall: 2,
  maxCratesLarge: 3,
  tripleShotSpreadRadians: 0.21,
  tripleShotMaxShells: 9,
  ricochetMaxBounces: 4,
  fastShellSpeedMultiplier: 1.75,

  // Match pacing
  countdownSeconds: 3,
  roundEndDelaySeconds: 3.0,
};

/** @type {Record<PowerUpId, PowerUpDefinition>} */
export const POWER_UPS = {
  triple: {
    id: "triple",
    burstWord: "TRIPLE!",
    shortLabel: "3× TRIPLE SHOT",
    color: "#a855f7",
    light: "#e9d5ff",
  },
  ricochet: {
    id: "ricochet",
    burstWord: "RICOCHET!",
    shortLabel: "↩ SUPER RICOCHET",
    color: "#06b6d4",
    light: "#a5f3fc",
  },
  fast: {
    id: "fast",
    burstWord: "FAST SHOT!",
    shortLabel: "⚡ FAST BULLETS",
    color: "#f97316",
    light: "#fed7aa",
  },
};

/** @type {PowerUpId[]} */
export const POWER_UP_IDS = /** @type {PowerUpId[]} */ (Object.keys(POWER_UPS));

/** @type {NamedTankColor[]} */
export const TANK_COLORS = [
  { name: "Red", body: "#dc2626", dark: "#991b1b", light: "#fca5a5" },
  { name: "Blue", body: "#2563eb", dark: "#1e40af", light: "#93c5fd" },
  { name: "Green", body: "#16a34a", dark: "#166534", light: "#86efac" },
  { name: "Gold", body: "#d97706", dark: "#92400e", light: "#fde047" },
  { name: "Purple", body: "#9333ea", dark: "#6b21a8", light: "#d8b4fe" },
  { name: "Cyan", body: "#0891b2", dark: "#155e75", light: "#67e8f9" },
  { name: "Pink", body: "#db2777", dark: "#9d174d", light: "#f9a8d4" },
  { name: "Lime", body: "#65a30d", dark: "#3f6212", light: "#bef264" },
];

/**
 * 6 Small Maps (2-4 players): 28 cols x 17 rows (1120 x 680).
 * '#' = solid wood block (ricochets shells)
 * 'C' = cracked cork block (destroyed by bombs!)
 * '1'..'8' = tank spawn points (1-4 are corners; 5-8 allow manual play with up to 8P)
 * @type {MapDefinition[]}
 */
export const SMALL_MAPS = [
  {
    id: "woodblock-fort",
    name: "Woodblock Fort",
    size: "small",
    grid: [
      "############################",
      "#1.......5..#..#..........3#",
      "#...........#..#...........#",
      "#...###.....C..C.....###...#",
      "#...#..................#...#",
      "#...#.....CC....CC.....#...#",
      "#.........#......#.........#",
      "#..C......#......#......C..#",
      "#7.C.........##.........C.8#",
      "#..C......#......#......C..#",
      "#.........#......#.........#",
      "#...#.....CC....CC.....#...#",
      "#...#..................#...#",
      "#...###.....C..C.....###...#",
      "#...........#..#...........#",
      "#4..........#..#..6.......2#",
      "############################",
    ],
  },
  {
    id: "cork-crossfire",
    name: "Cork Crossfire",
    size: "small",
    grid: [
      "############################",
      "#1......C....5.....C......3#",
      "#.......C..........C.......#",
      "#...##..#..........#..##...#",
      "#...#..................#...#",
      "#.........###..###.........#",
      "#..CCC....#......#....CCC..#",
      "#.........C......C.........#",
      "#7....#..............#....8#",
      "#.........C......C.........#",
      "#..CCC....#......#....CCC..#",
      "#.........###..###.........#",
      "#...#..................#...#",
      "#...##..#..........#..##...#",
      "#.......C..........C.......#",
      "#4......C.....6....C......2#",
      "############################",
    ],
  },
  {
    id: "ricochet-alley",
    name: "Ricochet Alley",
    size: "small",
    grid: [
      "############################",
      "#1........5..##...........3#",
      "#............##............#",
      "#....#####........#####....#",
      "#............CC............#",
      "#..#.....#........#.....#..#",
      "#..#.....#...##...#.....#..#",
      "#..C....................C..#",
      "#7......##...CC...##......8#",
      "#..C....................C..#",
      "#..#.....#...##...#.....#..#",
      "#..#.....#........#.....#..#",
      "#............CC............#",
      "#....#####........#####....#",
      "#............##............#",
      "#4...........##..6........2#",
      "############################",
    ],
  },
  {
    id: "twin-courtyards",
    name: "Twin Courtyards",
    size: "small",
    grid: [
      "############################",
      "#1........5.C..C..........3#",
      "#...........C..C...........#",
      "#...####....#..#....####...#",
      "#...#..#............#..#...#",
      "#...#..C....####....C..#...#",
      "#...........#..#...........#",
      "#......#............#......#",
      "#7..C..#............#..C..8#",
      "#......#............#......#",
      "#...........#..#...........#",
      "#...#..C....####....C..#...#",
      "#...#..#............#..#...#",
      "#...####....#..#....####...#",
      "#...........C..C...........#",
      "#4..........C..C.6........2#",
      "############################",
    ],
  },
  {
    id: "pinball-pillars",
    name: "Pinball Pillars",
    size: "small",
    grid: [
      "############################",
      "#1...........5............3#",
      "#..........................#",
      "#...##....##....##....##...#",
      "#...##....##....##....##...#",
      "#.......C..........C.......#",
      "#..C....C....##....C....C..#",
      "#............##............#",
      "#7....##............##....8#",
      "#............##............#",
      "#..C....C....##....C....C..#",
      "#.......C..........C.......#",
      "#...##....##....##....##...#",
      "#...##....##....##....##...#",
      "#..........................#",
      "#4............6...........2#",
      "############################",
    ],
  },
  {
    id: "cork-labyrinth",
    name: "Cork Labyrinth",
    size: "small",
    grid: [
      "############################",
      "#1.......#...5....#.......3#",
      "#........#........#........#",
      "#...##...C........C...##...#",
      "#...#....C..####..C....#...#",
      "#...C.......#..#.......C...#",
      "#...C..#............#..C...#",
      "#......#....CCCC....#......#",
      "#7..#.......C..C.......#..8#",
      "#......#....CCCC....#......#",
      "#...C..#............#..C...#",
      "#...C.......#..#.......C...#",
      "#...#....C..####..C....#...#",
      "#...##...C........C...##...#",
      "#........#........#........#",
      "#4.......#....6...#.......2#",
      "############################",
    ],
  },
];

/**
 * Helper to build clean, symmetric 49x30 Large Maps (~3x the floor area of 28x17,
 * matching aspect ratio 1.633 vs 1.647) without hand-counting 49 characters per row.
 * @param {{ id: string, name: string, draw: (helpers: MapDrawHelpers) => void }} options
 * @returns {MapDefinition}
 */
function buildLargeMap({ id, name, draw }) {
  const cols = 49;
  const rows = 30;
  /** @type {string[][]} */
  const cells = Array.from({ length: rows }, (_, row) =>
    Array.from({ length: cols }, (_, col) =>
      row === 0 || row === rows - 1 || col === 0 || col === cols - 1 ? "#" : "."
    )
  );

  /**
   * @param {number} col
   * @param {number} row
   * @param {string} char
   */
  const set = (col, row, char) => {
    if (row > 0 && row < rows - 1 && col > 0 && col < cols - 1) {
      cells[row][col] = char;
    }
  };

  /**
   * @param {number} col
   * @param {number} row
   * @param {number} width
   * @param {number} height
   * @param {string} char
   */
  const rect = (col, row, width, height, char) => {
    for (let r = row; r < row + height; r++) {
      for (let c = col; c < col + width; c++) {
        set(c, r, char);
      }
    }
  };

  // Mirrors a rectangle across both horizontal and vertical center axes
  /**
   * @param {number} col
   * @param {number} row
   * @param {number} width
   * @param {number} height
   * @param {string} char
   */
  const mirror4 = (col, row, width, height, char) => {
    const mirrorCol = cols - col - width;
    const mirrorRow = rows - row - height;
    rect(col, row, width, height, char);
    rect(mirrorCol, row, width, height, char);
    rect(col, mirrorRow, width, height, char);
    rect(mirrorCol, mirrorRow, width, height, char);
  };

  // Mirrors across vertical axis only (left <-> right)
  /**
   * @param {number} col
   * @param {number} row
   * @param {number} width
   * @param {number} height
   * @param {string} char
   */
  const mirrorX = (col, row, width, height, char) => {
    const mirrorCol = cols - col - width;
    rect(col, row, width, height, char);
    rect(mirrorCol, row, width, height, char);
  };

  // Mirrors across horizontal axis only (top <-> bottom)
  /**
   * @param {number} col
   * @param {number} row
   * @param {number} width
   * @param {number} height
   * @param {string} char
   */
  const mirrorY = (col, row, width, height, char) => {
    const mirrorRow = rows - row - height;
    rect(col, row, width, height, char);
    rect(col, mirrorRow, width, height, char);
  };

  draw({ cols, rows, set, rect, mirror4, mirrorX, mirrorY });

  // Place 8 fair, well-spaced perimeter/edge spawns (1-4 corners, 5-8 mid-edges)
  /** @type {Array<[number, number, number]>} */
  const defaultSpawns = [
    [1, 2, 2],
    [2, 46, 27],
    [3, 46, 2],
    [4, 2, 27],
    [5, 24, 2],
    [6, 24, 27],
    [7, 2, 14],
    [8, 46, 15],
  ];
  for (const [number, col, row] of defaultSpawns) {
    // Ensure a 3x3 open clearing around every spawn
    rect(col - 1, row - 1, 3, 3, ".");
    set(col, row, String(number));
  }

  return {
    id,
    name,
    size: "large",
    grid: cells.map((line) => line.join("")),
  };
}

/**
 * 6 Large Maps (5-8 players): 49 cols x 30 rows (1960 x 1200, ~3.09x area of Small).
 * @type {MapDefinition[]}
 */
export const LARGE_MAPS = [
  buildLargeMap({
    id: "grand-citadel",
    name: "Grand Citadel",
    draw: ({ rect, mirror4, mirrorX, mirrorY }) => {
      // Corner L-bastions protecting spawns 1-4
      mirror4(5, 4, 6, 2, "#");
      mirror4(5, 4, 2, 6, "#");
      mirror4(11, 5, 3, 2, "C");

      // Mid-lane guard towers
      mirror4(14, 9, 3, 3, "#");
      mirror4(9, 12, 2, 2, "C");

      // Huge central citadel with 4 destructible cork gates
      rect(19, 10, 11, 10, "#");
      rect(21, 12, 7, 6, ".");
      rect(23, 14, 3, 2, "#"); // Inner keep pillar
      // North & South cork gates
      mirrorY(23, 10, 3, 2, "C");
      // West & East cork gates
      mirrorX(19, 14, 2, 2, "C");

      // Outer north/south & east/west cover shields
      mirrorY(21, 5, 7, 1, "#");
      mirrorX(6, 13, 1, 4, "#");
    },
  }),
  buildLargeMap({
    id: "four-corners",
    name: "Four Corners",
    draw: ({ rect, mirror4, mirrorX, mirrorY }) => {
      // Wide grand avenues dividing 4 fortified tabletop neighborhoods
      mirror4(4, 4, 15, 9, ".");
      // Neighborhood outer walls with cork doorways
      mirror4(18, 1, 2, 10, "#");
      mirror4(18, 5, 2, 3, "C");
      mirror4(1, 11, 13, 2, "#");
      mirror4(6, 11, 3, 2, "C");

      // Inner furniture blocks inside each quadrant
      mirror4(7, 5, 4, 2, "#");
      mirror4(12, 7, 3, 2, "C");

      // Open central plaza with 4 diagonal cover pillars
      mirror4(21, 12, 2, 2, "#");
      rect(24, 14, 1, 2, "C");

      // Mid-spawn shield walls
      mirrorY(22, 5, 5, 1, "C");
      mirrorX(6, 14, 2, 2, "#");
    },
  }),
  buildLargeMap({
    id: "domino-hall",
    name: "Domino Hall",
    draw: ({ rect, mirror4, mirrorX, mirrorY }) => {
      // Staggered woodblock domino walls built for epic ricochets
      mirror4(7, 3, 2, 7, "#");
      mirror4(13, 6, 2, 8, "#");
      mirror4(19, 3, 2, 7, "#");

      // Horizontal cork bridges connecting domino rows
      mirror4(9, 7, 4, 1, "C");
      mirror4(15, 11, 4, 1, "C");

      // Center long deflector bar + flank bunkers
      rect(24, 10, 1, 10, "#");
      rect(24, 14, 1, 2, "C");
      mirrorX(10, 14, 2, 2, "#");
      mirrorY(22, 6, 5, 1, "#");
    },
  }),
  buildLargeMap({
    id: "cork-quarry",
    name: "Cork Quarry",
    draw: ({ rect, mirror4, mirrorX, mirrorY }) => {
      // Wood quarry frame anchors
      mirror4(6, 5, 3, 3, "#");
      mirror4(16, 4, 2, 4, "#");
      mirror4(12, 11, 2, 3, "#");

      // Huge blastable cork veins across the center & flanks
      rect(20, 9, 9, 12, "C");
      rect(22, 11, 5, 8, ".");
      rect(23, 13, 3, 4, "C");

      mirror4(9, 6, 5, 3, "C");
      mirrorX(6, 13, 4, 4, "C");
      mirrorY(20, 4, 9, 2, "C");

      // Solid central corner posts so cover remains even after total demolition
      mirror4(20, 9, 2, 2, "#");
    },
  }),
  buildLargeMap({
    id: "ring-fortress",
    name: "Ring Fortress",
    draw: ({ rect, mirror4, mirrorX, mirrorY }) => {
      // Outer ring segments with wide cardinal & diagonal entries
      mirror4(8, 4, 10, 2, "#");
      mirror4(6, 6, 2, 5, "#");
      mirror4(18, 4, 3, 2, "C");
      mirror4(6, 11, 2, 2, "C");

      // Middle ring with cork breach points
      mirror4(13, 8, 7, 2, "#");
      mirror4(12, 10, 2, 3, "C");

      // Inner sanctuary ring
      mirrorY(20, 11, 9, 1, "#");
      mirrorX(18, 12, 1, 6, "#");
      mirrorY(23, 11, 3, 1, "C");
      mirrorX(18, 14, 1, 2, "C");

      // Center wood monument
      rect(23, 14, 3, 2, "#");
    },
  }),
  buildLargeMap({
    id: "twin-bridges",
    name: "Twin Bridges",
    draw: ({ rect, mirror4, mirrorX, mirrorY }) => {
      // Central vertical river-wall split with 3 open bridges + 2 cork shortcuts
      rect(23, 1, 3, 28, "#");
      // Top, Center, and Bottom open bridges (3-4 tiles tall)
      rect(23, 4, 3, 3, ".");
      rect(23, 13, 3, 4, ".");
      rect(23, 23, 3, 3, ".");
      // Two destructible cork shortcuts between bridges
      mirrorY(23, 9, 3, 2, "C");

      // East & West twin strongholds
      mirror4(7, 4, 5, 2, "#");
      mirror4(15, 7, 3, 4, "#");
      mirror4(7, 9, 3, 3, "C");
      mirrorX(11, 13, 2, 4, "#");
      mirrorX(16, 14, 3, 2, "C");
      mirrorX(5, 13, 2, 4, "C");
    },
  }),
];

/** @type {MapDefinition[]} */
export const MAPS = [...SMALL_MAPS, ...LARGE_MAPS];

/**
 * @param {MapDefinition} map
 * @returns {ParsedMap}
 */
export function parseMap(map) {
  /** @type {MapTile[]} */
  const tiles = [];
  /** @type {Map<number, Point>} */
  const spawns = new Map();
  const tileSize = CONFIG.tileSize;
  const rows = map.grid.length;
  const cols = map.grid[0].length;
  /** @type {Array<Array<MapTile | null>>} */
  const tileGrid = Array.from({ length: rows }, () => Array(cols).fill(null));

  for (let row = 0; row < rows; row++) {
    const line = map.grid[row];
    for (let col = 0; col < line.length; col++) {
      const ch = line[col];
      if (ch === "#" || ch === "C") {
        /** @type {MapTile} */
        const tile = {
          row,
          col,
          x: col * tileSize,
          y: row * tileSize,
          size: tileSize,
          kind: ch === "#" ? "wood" : "cork",
          alive: true,
        };
        tiles.push(tile);
        tileGrid[row][col] = tile;
      } else if (ch >= "1" && ch <= "8") {
        spawns.set(Number(ch), {
          x: col * tileSize + tileSize / 2,
          y: row * tileSize + tileSize / 2,
        });
      }
    }
  }

  /** @type {Point[]} */
  const orderedSpawns = [];
  for (let i = 1; i <= 8; i++) {
    const spawn = spawns.get(i);
    if (spawn) orderedSpawns.push(spawn);
  }

  return {
    id: map.id,
    name: map.name,
    size: map.size || "small",
    cols,
    rows,
    width: cols * tileSize,
    height: rows * tileSize,
    tiles,
    tileGrid,
    spawns: orderedSpawns,
  };
}
