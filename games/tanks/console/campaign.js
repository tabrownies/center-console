import { CONFIG } from "./config.js";

/**
 * @typedef {import("../types.js").CampaignBlueprint} CampaignBlueprint
 * @typedef {import("../types.js").CampaignMission} CampaignMission
 * @typedef {import("../types.js").EnemyTank} EnemyTank
 * @typedef {import("../types.js").EnemyTypeId} EnemyTypeId
 * @typedef {import("../types.js").EnemyTypeSpecification} EnemyTypeSpecification
 * @typedef {import("../types.js").EnemyUpdateContext} EnemyUpdateContext
 * @typedef {import("../types.js").GridCoordinate} GridCoordinate
 * @typedef {import("../types.js").MapDrawHelpers} MapDrawHelpers
 * @typedef {import("../types.js").MapTile} MapTile
 * @typedef {import("../types.js").Point} Point
 * @typedef {import("../types.js").Tank} Tank
 */

/**
 * All 9 classic enemy tank archetypes.
 * @type {Record<EnemyTypeId, EnemyTypeSpecification>}
 */
export const ENEMY_TYPES = {
  brown: {
    id: "brown",
    name: "Brown",
    role: "Stationary Turret",
    body: "#92400e",
    dark: "#5c2606",
    light: "#d97706",
    speedMult: 0,
    shellSpeedMult: 0.92,
    shellKind: "normal",
    maxShells: 1,
    maxBounces: 1,
    maxMines: 0,
    fireCooldown: 1.55,
    turnSpeed: 1.6,
    aimJitter: 0.14,
    dodgeSkill: 0,
    bankShotSkill: 0.15,
    invisible: false,
  },
  gray: {
    id: "gray",
    name: "Gray",
    role: "Defensive Scout",
    body: "#64748b",
    dark: "#334155",
    light: "#cbd5e1",
    speedMult: 0.56,
    shellSpeedMult: 0.95,
    shellKind: "normal",
    maxShells: 1,
    maxBounces: 1,
    maxMines: 0,
    fireCooldown: 1.35,
    turnSpeed: 2.1,
    aimJitter: 0.11,
    dodgeSkill: 0.2,
    bankShotSkill: 0.25,
    invisible: false,
  },
  teal: {
    id: "teal",
    name: "Teal",
    role: "Rocket Sniper",
    body: "#0d9488",
    dark: "#115e59",
    light: "#5eead4",
    speedMult: 0.58,
    shellSpeedMult: 1.58,
    shellKind: "fast",
    maxShells: 1,
    maxBounces: 1,
    maxMines: 0,
    fireCooldown: 1.6,
    turnSpeed: 2.5,
    aimJitter: 0.08,
    dodgeSkill: 0.3,
    bankShotSkill: 0.35,
    invisible: false,
  },
  yellow: {
    id: "yellow",
    name: "Yellow",
    role: "Mine Layer",
    body: "#eab308",
    dark: "#a16207",
    light: "#fef08a",
    speedMult: 0.84,
    shellSpeedMult: 0.96,
    shellKind: "normal",
    maxShells: 1,
    maxBounces: 1,
    maxMines: 4,
    fireCooldown: 1.3,
    turnSpeed: 2.4,
    aimJitter: 0.1,
    dodgeSkill: 0.45,
    bankShotSkill: 0.25,
    invisible: false,
  },
  pink: {
    id: "pink",
    name: "Pink",
    role: "Rapid Hunter",
    body: "#ec4899",
    dark: "#9d174d",
    light: "#fbcfe8",
    speedMult: 0.82,
    shellSpeedMult: 1.04,
    shellKind: "normal",
    maxShells: 3,
    maxBounces: 1,
    maxMines: 0,
    fireCooldown: 0.72,
    turnSpeed: 2.8,
    aimJitter: 0.08,
    dodgeSkill: 0.45,
    bankShotSkill: 0.45,
    invisible: false,
  },
  green: {
    id: "green",
    name: "Green",
    role: "Ricochet Turret",
    body: "#15803d",
    dark: "#14532d",
    light: "#86efac",
    speedMult: 0,
    shellSpeedMult: 1.62,
    shellKind: "ricochet",
    maxShells: 2,
    maxBounces: 2,
    maxMines: 0,
    fireCooldown: 1.15,
    turnSpeed: 3.2,
    aimJitter: 0.04,
    dodgeSkill: 0,
    bankShotSkill: 0.95,
    invisible: false,
  },
  purple: {
    id: "purple",
    name: "Purple",
    role: "Assault Striker",
    body: "#7e22ce",
    dark: "#4c1d95",
    light: "#d8b4fe",
    speedMult: 0.98,
    shellSpeedMult: 1.08,
    shellKind: "normal",
    maxShells: 5,
    maxBounces: 1,
    maxMines: 2,
    fireCooldown: 0.56,
    turnSpeed: 3.4,
    aimJitter: 0.06,
    dodgeSkill: 0.75,
    bankShotSkill: 0.6,
    invisible: false,
  },
  white: {
    id: "white",
    name: "White",
    role: "Invisible Ninja",
    body: "#f1f5f9",
    dark: "#475569",
    light: "#ffffff",
    speedMult: 0.88,
    shellSpeedMult: 1.05,
    shellKind: "normal",
    maxShells: 5,
    maxBounces: 1,
    maxMines: 2,
    fireCooldown: 0.68,
    turnSpeed: 3.2,
    aimJitter: 0.07,
    dodgeSkill: 0.72,
    bankShotSkill: 0.55,
    invisible: true,
  },
  black: {
    id: "black",
    name: "Black",
    role: "Boss Tank",
    body: "#1e1b24",
    dark: "#09090b",
    light: "#f87171",
    speedMult: 1.12,
    shellSpeedMult: 1.72,
    shellKind: "fast",
    maxShells: 3,
    maxBounces: 1,
    maxMines: 2,
    fireCooldown: 0.62,
    turnSpeed: 4.0,
    aimJitter: 0.04,
    dodgeSkill: 0.92,
    bankShotSkill: 0.85,
    invisible: false,
  },
};

export const CAMPAIGN_CONFIG = {
  totalMissions: 100,
  startingLives: 3,
  maxLives: 5,
  bonusLifeEveryMissions: 5,
  maxPlayers: 4,
};

/**
 * Helper to build clean 28x17 Campaign blueprints.
 * Each blueprint places 4 safe player spawns ('1'..'4') and 10 well-spaced enemy spawns ('E').
 * @param {{
 *   id: string,
 *   name: string,
 *   draw: (helpers: MapDrawHelpers) => void,
 *   playerSpawns?: GridCoordinate[],
 *   enemySpawns?: GridCoordinate[],
 * }} options
 * @returns {CampaignBlueprint}
 */
function buildBlueprint({ id, name, draw, playerSpawns, enemySpawns }) {
  const cols = CONFIG.cols; // 28
  const rows = CONFIG.rows; // 17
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
   * @param {number} w
   * @param {number} h
   * @param {string} char
   */
  const rect = (col, row, w, h, char) => {
    for (let r = row; r < row + h; r++) {
      for (let c = col; c < col + w; c++) set(c, r, char);
    }
  };
  /**
   * @param {number} col
   * @param {number} row
   * @param {number} w
   * @param {number} h
   * @param {string} char
   */
  const mirrorY = (col, row, w, h, char) => {
    rect(col, row, w, h, char);
    rect(col, rows - row - h, w, h, char);
  };
  /**
   * @param {number} col
   * @param {number} row
   * @param {number} w
   * @param {number} h
   * @param {string} char
   */
  const mirrorX = (col, row, w, h, char) => {
    rect(col, row, w, h, char);
    rect(cols - col - w, row, w, h, char);
  };
  /**
   * @param {number} col
   * @param {number} row
   * @param {number} w
   * @param {number} h
   * @param {string} char
   */
  const mirror4 = (col, row, w, h, char) => {
    mirrorY(col, row, w, h, char);
    mirrorY(cols - col - w, row, w, h, char);
  };

  draw({ cols, rows, set, rect, mirrorX, mirrorY, mirror4 });

  // Carve 3x3 open breathing room around every spawn so no tank ever touches a wall
  /** @type {GridCoordinate[]} */
  const pSpawns = playerSpawns ?? [
    [2, 3],
    [2, 13],
    [4, 6],
    [4, 10],
  ];
  /** @type {GridCoordinate[]} */
  const eSpawns = enemySpawns ?? [
    [25, 3],
    [25, 13],
    [25, 8],
    [20, 3],
    [20, 13],
    [18, 8],
    [14, 3],
    [14, 13],
    [22, 6],
    [22, 10],
  ];

  for (const [c, r] of [...pSpawns, ...eSpawns]) {
    rect(c - 1, r - 1, 3, 3, ".");
  }

  return {
    id,
    name,
    grid: cells.map((row) => row.join("")),
    playerSpawns: pSpawns,
    enemySpawns: eSpawns,
  };
}

/** 20 distinct handcrafted tabletop arena blueprints cycled & mirrored across 100 missions. */
const BLUEPRINTS = [
  buildBlueprint({
    id: "first-contact",
    name: "First Contact",
    draw: ({ rect, mirrorY }) => {
      rect(13, 5, 2, 7, "#");
      mirrorY(8, 3, 2, 3, "#");
      mirrorY(18, 3, 2, 3, "C");
    },
  }),
  buildBlueprint({
    id: "cork-corridor",
    name: "Cork Corridor",
    draw: ({ rect, mirrorY }) => {
      rect(11, 1, 2, 15, "C");
      rect(11, 7, 2, 3, ".");
      mirrorY(17, 3, 4, 2, "#");
      rect(17, 7, 2, 3, "#");
    },
  }),
  buildBlueprint({
    id: "twin-bunkers",
    name: "Twin Bunkers",
    draw: ({ mirror4, rect }) => {
      mirror4(7, 3, 4, 2, "#");
      mirror4(7, 3, 2, 4, "#");
      rect(13, 6, 2, 5, "C");
    },
  }),
  buildBlueprint({
    id: "sniper-alleys",
    name: "Sniper Alleys",
    draw: ({ rect, mirrorY }) => {
      mirrorY(7, 5, 14, 1, "#");
      mirrorY(13, 5, 2, 1, "C");
      rect(13, 8, 2, 1, "#");
    },
  }),
  buildBlueprint({
    id: "the-crossroads",
    name: "The Crossroads",
    draw: ({ rect, mirror4 }) => {
      mirror4(9, 4, 3, 3, "#");
      rect(13, 7, 2, 3, "C");
      mirror4(12, 2, 1, 2, "C");
    },
  }),
  buildBlueprint({
    id: "pillbox-ring",
    name: "Pillbox Ring",
    draw: ({ rect, mirrorY }) => {
      rect(11, 4, 6, 9, "#");
      rect(13, 6, 2, 5, ".");
      rect(11, 7, 1, 3, "C");
      rect(16, 7, 1, 3, "C");
      mirrorY(7, 3, 2, 2, "#");
      mirrorY(19, 3, 2, 2, "#");
    },
  }),
  buildBlueprint({
    id: "minefield-hall",
    name: "Minefield Hall",
    draw: ({ mirrorY, rect }) => {
      mirrorY(8, 2, 2, 4, "#");
      mirrorY(14, 4, 2, 3, "C");
      mirrorY(20, 2, 2, 4, "#");
      rect(11, 8, 6, 1, "#");
    },
  }),
  buildBlueprint({
    id: "diagonal-mirrors",
    name: "Diagonal Mirrors",
    draw: ({ rect }) => {
      rect(8, 3, 3, 2, "#");
      rect(12, 6, 3, 2, "#");
      rect(16, 9, 3, 2, "#");
      rect(20, 12, 3, 2, "#");
      rect(18, 3, 3, 2, "C");
      rect(8, 12, 3, 2, "C");
    },
  }),
  buildBlueprint({
    id: "citadel-gate",
    name: "Citadel Gate",
    draw: ({ rect, mirrorY }) => {
      rect(15, 1, 2, 15, "#");
      rect(15, 6, 2, 5, "C");
      mirrorY(15, 2, 2, 2, ".");
      mirrorY(9, 4, 2, 3, "#");
      mirrorY(21, 5, 2, 2, "C");
    },
  }),
  buildBlueprint({
    id: "ricochet-gallery",
    name: "Ricochet Gallery",
    draw: ({ rect, mirrorY }) => {
      mirrorY(7, 3, 6, 1, "#");
      mirrorY(15, 3, 6, 1, "#");
      rect(10, 8, 8, 1, "#");
      rect(13, 8, 2, 1, "C");
      mirrorY(13, 5, 2, 1, "C");
    },
  }),
  buildBlueprint({
    id: "four-rooms",
    name: "Four Rooms",
    draw: ({ rect }) => {
      rect(13, 1, 2, 15, "#");
      rect(1, 8, 26, 1, "#");
      rect(13, 3, 2, 2, ".");
      rect(13, 12, 2, 2, ".");
      rect(6, 8, 3, 1, "C");
      rect(19, 8, 3, 1, "C");
      rect(13, 7, 2, 3, ".");
    },
    playerSpawns: [
      [3, 3],
      [3, 13],
      [8, 4],
      [8, 12],
    ],
    enemySpawns: [
      [24, 3],
      [24, 13],
      [18, 4],
      [18, 12],
      [21, 6],
      [21, 10],
      [10, 6],
      [10, 10],
      [25, 6],
      [25, 10],
    ],
  }),
  buildBlueprint({
    id: "the-gauntlet",
    name: "The Gauntlet",
    draw: ({ rect, mirrorY }) => {
      mirrorY(7, 1, 2, 5, "#");
      rect(12, 5, 2, 7, "#");
      mirrorY(17, 1, 2, 5, "C");
      rect(22, 5, 2, 7, "#");
    },
  }),
  buildBlueprint({
    id: "cork-fortress",
    name: "Cork Fortress",
    draw: ({ rect, mirrorY }) => {
      rect(14, 3, 8, 11, "C");
      rect(16, 5, 4, 7, ".");
      mirrorY(14, 3, 2, 2, "#");
      mirrorY(20, 3, 2, 2, "#");
      mirrorY(8, 4, 2, 3, "#");
    },
  }),
  buildBlueprint({
    id: "center-island",
    name: "Center Island",
    draw: ({ rect, mirror4 }) => {
      rect(11, 6, 6, 5, "#");
      rect(13, 7, 2, 3, ".");
      mirror4(6, 3, 2, 2, "C");
      mirror4(10, 2, 2, 1, "#");
    },
  }),
  buildBlueprint({
    id: "twin-bridges",
    name: "Twin Bridges",
    draw: ({ rect, mirrorY }) => {
      rect(12, 1, 3, 15, "#");
      mirrorY(12, 3, 3, 2, ".");
      rect(12, 7, 3, 3, "C");
      mirrorY(7, 6, 2, 2, "C");
      mirrorY(19, 5, 2, 3, "#");
    },
  }),
  buildBlueprint({
    id: "pinball-chamber",
    name: "Pinball Chamber",
    draw: ({ mirror4, rect }) => {
      mirror4(7, 4, 2, 2, "#");
      mirror4(11, 2, 2, 2, "#");
      mirror4(11, 6, 2, 2, "C");
      rect(13, 8, 2, 1, "#");
    },
  }),
  buildBlueprint({
    id: "double-forts",
    name: "Double Forts",
    draw: ({ mirror4, rect }) => {
      mirror4(6, 5, 4, 1, "#");
      mirror4(11, 3, 1, 4, "#");
      rect(13, 6, 2, 5, "C");
    },
  }),
  buildBlueprint({
    id: "checkerboard",
    name: "Checkerboard",
    draw: ({ rect }) => {
      for (let c = 7; c <= 21; c += 4) {
        for (let r = 3; r <= 13; r += 4) {
          const isCork = ((c + r) / 2) % 2 === 0;
          rect(c, r, 2, 2, isCork ? "C" : "#");
        }
      }
    },
  }),
  buildBlueprint({
    id: "sniper-canyon",
    name: "Sniper Canyon",
    draw: ({ rect, mirrorY }) => {
      mirrorY(6, 4, 5, 2, "#");
      mirrorY(14, 3, 6, 2, "#");
      rect(12, 7, 4, 3, "C");
      mirrorY(22, 5, 2, 2, "#");
    },
  }),
  buildBlueprint({
    id: "grand-citadel",
    name: "Grand Citadel",
    draw: ({ rect, mirrorY }) => {
      mirrorY(7, 3, 3, 2, "#");
      rect(12, 4, 2, 9, "#");
      rect(12, 7, 2, 3, "C");
      mirrorY(17, 2, 2, 4, "#");
      mirrorY(17, 6, 2, 1, "C");
      rect(21, 6, 2, 5, "#");
    },
  }),
];

/**
 * Hand-tuned campaign progression across all 100 missions!
 * Missions 1-20 follow a classic escalating introduction curve.
 * Missions 21-100 escalate through Master Campaign chapters up to the Mission 100 Boss Showdown.
 * @type {Record<number, EnemyTypeId[]>}
 */
const HANDCRAFTED_WAVES = {
  1: ["brown"],
  2: ["brown", "gray"],
  3: ["gray", "gray", "brown"],
  4: ["gray", "gray", "teal"],
  5: ["brown", "gray", "teal", "yellow"],
  6: ["gray", "teal", "yellow", "yellow"],
  7: ["gray", "gray", "pink", "teal"],
  8: ["brown", "pink", "pink", "yellow"],
  9: ["teal", "teal", "pink", "yellow"],
  10: ["gray", "pink", "pink", "yellow", "green"],
  11: ["green", "green", "gray", "gray"],
  12: ["pink", "yellow", "teal", "green"],
  13: ["purple", "gray", "gray", "teal"],
  14: ["purple", "pink", "yellow", "green"],
  15: ["white", "gray", "teal", "pink"],
  16: ["white", "white", "yellow", "green"],
  17: ["purple", "purple", "green", "teal"],
  18: ["white", "purple", "pink", "yellow", "green"],
  19: ["purple", "purple", "white", "green", "teal"],
  20: ["black", "green", "green", "purple", "white"],
  100: [
    "black",
    "black",
    "black",
    "white",
    "white",
    "green",
    "green",
    "purple",
    "purple",
    "purple",
  ],
};

/**
 * @param {number} level
 * @returns {string}
 */
function getChapterTitle(level) {
  if (level <= 10) return "Boot Camp";
  if (level <= 20) return "Front Lines";
  if (level <= 35) return "Cork Siege";
  if (level <= 50) return "Shadow Squad";
  if (level <= 65) return "Ricochet Ridge";
  if (level <= 80) return "Iron Gauntlet";
  if (level <= 95) return "Master Class";
  return "Final Assault";
}

/**
 * @param {number} level
 * @returns {EnemyTypeId[]}
 */
function getWaveForMission(level) {
  if (HANDCRAFTED_WAVES[level]) {
    return [...HANDCRAFTED_WAVES[level]];
  }

  // Deterministic pseudo-random generator seeded by mission number
  let seed = level * 2654435761 + 1013904223;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // Smooth enemy count curve: 5 tanks in 20s -> up to 9-10 tanks in 90s
  const enemyCount = Math.min(10, 4 + Math.floor((level - 15) / 14) + (level % 5 === 0 ? 1 : 0));

  /** @type {EnemyTypeId[]} */
  let weightedPool;
  if (level <= 35) {
    weightedPool = ["gray", "teal", "yellow", "yellow", "pink", "pink", "green", "purple"];
  } else if (level <= 50) {
    weightedPool = ["teal", "yellow", "pink", "green", "green", "purple", "white", "white"];
  } else if (level <= 65) {
    weightedPool = ["teal", "pink", "green", "green", "purple", "purple", "white", "black"];
  } else if (level <= 80) {
    weightedPool = ["yellow", "green", "green", "purple", "purple", "white", "white", "black"];
  } else {
    weightedPool = ["green", "green", "purple", "purple", "white", "white", "black", "black"];
  }

  /** @type {EnemyTypeId[]} */
  const wave = [];
  // Every 10th mission (30, 40, ..., 90) is a milestone Boss mission!
  if (level % 10 === 0) {
    const bossCount = level >= 70 ? 3 : level >= 40 ? 2 : 1;
    for (let i = 0; i < bossCount; i++) wave.push("black");
  } else if (level % 5 === 0 && level >= 25) {
    wave.push(level >= 55 ? "black" : "white");
  }

  while (wave.length < enemyCount) {
    wave.push(weightedPool[Math.floor(nextRand() * weightedPool.length)]);
  }
  return wave;
}

/**
 * @param {CampaignBlueprint} blueprint
 * @param {number} level
 */
function transformBlueprint(blueprint, level) {
  const rows = CONFIG.rows;
  const cols = CONFIG.cols;
  const flipY = Math.floor((level - 1) / 20) % 2 === 1;
  const swapSides = Math.floor((level - 1) / 40) % 2 === 1;

  /**
   * @param {GridCoordinate} coordinate
   * @returns {GridCoordinate}
   */
  const transformCoord = ([c, r]) => [
    swapSides ? cols - 1 - c : c,
    flipY ? rows - 1 - r : r,
  ];

  /** @type {string[]} */
  const grid = [];
  for (let r = 0; r < rows; r++) {
    const srcR = flipY ? rows - 1 - r : r;
    let line = blueprint.grid[srcR];
    if (swapSides) line = line.split("").reverse().join("");
    grid.push(line);
  }

  return {
    id: `${blueprint.id}-m${level}`,
    name: blueprint.name,
    size: /** @type {const} */ ("small"),
    grid,
    playerSpawns: blueprint.playerSpawns.map(transformCoord),
    enemySpawns: blueprint.enemySpawns.map(transformCoord),
  };
}

/**
 * Returns the full parsed map, spawns, and enemy roster for any Campaign Mission (1..100).
 * @param {number} levelNumber
 * @returns {CampaignMission}
 */
export function getCampaignMission(levelNumber) {
  const level = Math.max(1, Math.min(CAMPAIGN_CONFIG.totalMissions, Math.round(levelNumber)));
  const blueprint = BLUEPRINTS[(level - 1) % BLUEPRINTS.length];
  const transformed = transformBlueprint(blueprint, level);
  const tileSize = CONFIG.tileSize;

  /** @type {MapTile[]} */
  const tiles = [];
  /** @type {Array<Array<MapTile | null>>} */
  const tileGrid = Array.from({ length: transformed.grid.length }, () =>
    Array(CONFIG.cols).fill(null)
  );
  for (let row = 0; row < transformed.grid.length; row++) {
    const line = transformed.grid[row];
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
      }
    }
  }

  /**
   * @param {GridCoordinate} coordinate
   * @returns {Point}
   */
  const toWorld = ([col, row]) => ({
    x: col * tileSize + tileSize / 2,
    y: row * tileSize + tileSize / 2,
  });

  const enemyRoster = getWaveForMission(level);

  return {
    level,
    chapter: getChapterTitle(level),
    name: transformed.name,
    map: {
      id: transformed.id,
      name: `Mission ${level} · ${transformed.name}`,
      size: "small",
      cols: CONFIG.cols,
      rows: CONFIG.rows,
      width: CONFIG.cols * tileSize,
      height: CONFIG.rows * tileSize,
      tiles,
      tileGrid,
      grid: transformed.grid,
      spawns: transformed.playerSpawns.map(toWorld),
    },
    playerSpawns: transformed.playerSpawns.map(toWorld),
    enemySpawns: transformed.enemySpawns.map(toWorld),
    enemyRoster,
  };
}

// ======================== ENEMY AI BRAIN ========================

/**
 * @param {number} angle
 * @returns {number}
 */
function normalizeAngle(angle) {
  while (angle > Math.PI) angle -= Math.PI * 2;
  while (angle < -Math.PI) angle += Math.PI * 2;
  return angle;
}

/**
 * Simulates a shell ray up to `maxBounces` bounces to see if shooting along `angle`
 * hits a player tank without hitting a friendly AI tank first.
 * @param {number} startX
 * @param {number} startY
 * @param {number} angle
 * @param {number} maxBounces
 * @param {EnemyTank} shooter
 * @param {Tank[]} tanks
 * @param {(x: number, y: number) => MapTile | null} pointHitsTile
 */
function simulateShotRay(startX, startY, angle, maxBounces, shooter, tanks, pointHitsTile) {
  let x = startX;
  let y = startY;
  let vx = Math.cos(angle);
  let vy = Math.sin(angle);
  let bounces = 0;
  const step = 10;
  const maxSteps = 145;

  for (let s = 0; s < maxSteps; s++) {
    const nx = x + vx * step;
    const ny = y + vy * step;
    const hitX = pointHitsTile(nx, y);
    const hitY = pointHitsTile(x, ny);

    if (hitX || hitY) {
      if (bounces < maxBounces) {
        if (hitX) vx = -vx;
        if (hitY) vy = -vy;
        bounces++;
      } else {
        return { hitPlayer: false, hitFriendly: false, bounces };
      }
    } else {
      x = nx;
      y = ny;
    }

    // Check tank intersections along ray
    for (const tank of tanks) {
      if (!tank.alive) continue;
      if (tank === shooter && bounces === 0 && s < 4) continue;
      if (Math.hypot(x - tank.x, y - tank.y) < CONFIG.tankRadius + 4) {
        if (tank.isEnemy) {
          return { hitPlayer: false, hitFriendly: true, bounces };
        }
        return { hitPlayer: true, hitFriendly: false, bounces };
      }
    }
  }
  return { hitPlayer: false, hitFriendly: false, bounces };
}

/**
 * Updates all alive enemy AI tanks for a single simulation frame.
 * @param {number} deltaSeconds
 * @param {EnemyUpdateContext} context
 */
export function updateEnemyTanks(deltaSeconds, context) {
  const {
    tanks,
    shells,
    mines,
    pointHitsTile,
    resolveCircleVsTiles,
    fireShell,
    dropMine,
    tracks,
  } = context;

  const alivePlayers = tanks.filter((tank) => tank.alive && !tank.isEnemy);
  if (alivePlayers.length === 0) return;

  for (const enemy of tanks) {
    if (!enemy.alive || !enemy.isEnemy) continue;
    const spec = ENEMY_TYPES[enemy.enemyType] || ENEMY_TYPES.brown;

    if (enemy.revealTimer > 0) {
      enemy.revealTimer = Math.max(0, enemy.revealTimer - deltaSeconds);
    }

    // Find closest player target
    let target = alivePlayers[0];
    let bestDist = Infinity;
    for (const player of alivePlayers) {
      const dist = Math.hypot(player.x - enemy.x, player.y - enemy.y);
      if (dist < bestDist) {
        bestDist = dist;
        target = player;
      }
    }

    // 1. Movement AI (skip stationary brown & green turrets)
    if (spec.speedMult > 0) {
      if (typeof enemy.aiMoveAngle !== "number") {
        enemy.aiMoveAngle = enemy.bodyAngle;
      }
      enemy.aiMoveTimer = (enemy.aiMoveTimer ?? 0) - deltaSeconds;

      // Threat avoidance: dodge incoming shells and nearby ticking mines!
      let dodgeX = 0;
      let dodgeY = 0;
      if (spec.dodgeSkill > 0) {
        for (const shell of shells) {
          const dx = enemy.x - shell.x;
          const dy = enemy.y - shell.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 155 || dist < 1) continue;
          const speed = Math.hypot(shell.vx, shell.vy) || 1;
          const dot = (dx * shell.vx + dy * shell.vy) / (dist * speed);
          if (dot > 0.68) {
            // Strafe perpendicular to incoming shell trajectory
            const perpX = -shell.vy / speed;
            const perpY = shell.vx / speed;
            const sign = dx * perpX + dy * perpY >= 0 ? 1 : -1;
            dodgeX += perpX * sign * spec.dodgeSkill * 1.6;
            dodgeY += perpY * sign * spec.dodgeSkill * 1.6;
          }
        }
      }
      for (const mine of mines) {
        const dx = enemy.x - mine.x;
        const dy = enemy.y - mine.y;
        const dist = Math.hypot(dx, dy);
        if (dist < CONFIG.mineBlastRadius + 24 && dist > 1) {
          dodgeX += (dx / dist) * 1.8;
          dodgeY += (dy / dist) * 1.8;
        }
      }

      if (Math.hypot(dodgeX, dodgeY) > 0.25) {
        enemy.aiMoveAngle = Math.atan2(dodgeY, dodgeX);
        enemy.aiMoveTimer = 0.22;
      } else if (enemy.aiMoveTimer <= 0) {
        // Choose a clean new heading (hunters bias toward players; scouts wander)
        const angleToTarget = Math.atan2(target.y - enemy.y, target.x - enemy.x);
        const aggressive =
          spec.id === "pink" ||
          spec.id === "purple" ||
          spec.id === "black" ||
          spec.id === "white";
        const desiredBase = aggressive
          ? angleToTarget + (Math.random() - 0.5) * 1.3
          : Math.random() * Math.PI * 2;

        // Probe 6 headings and pick one with clear runway
        let chosenAngle = desiredBase;
        for (let attempt = 0; attempt < 6; attempt++) {
          const candidate =
            attempt === 0 ? desiredBase : desiredBase + (attempt * Math.PI) / 3;
          const lookX = enemy.x + Math.cos(candidate) * 44;
          const lookY = enemy.y + Math.sin(candidate) * 44;
          if (!pointHitsTile(lookX, lookY)) {
            chosenAngle = candidate;
            break;
          }
        }
        enemy.aiMoveAngle = chosenAngle;
        enemy.aiMoveTimer = 0.8 + Math.random() * 1.1;
      }

      // Steer smoothly and move
      const moveSpeed = CONFIG.tankSpeed * spec.speedMult;
      const aheadX = enemy.x + Math.cos(enemy.aiMoveAngle) * 26;
      const aheadY = enemy.y + Math.sin(enemy.aiMoveAngle) * 26;
      if (pointHitsTile(aheadX, aheadY)) {
        enemy.aiMoveTimer = 0;
      }

      const prevX = enemy.x;
      const prevY = enemy.y;
      enemy.x += Math.cos(enemy.aiMoveAngle) * moveSpeed * deltaSeconds;
      enemy.y += Math.sin(enemy.aiMoveAngle) * moveSpeed * deltaSeconds;
      resolveCircleVsTiles(enemy, CONFIG.tankRadius);

      const moved = Math.hypot(enemy.x - prevX, enemy.y - prevY);
      if (moved > 0.15) {
        enemy.bodyAngle = Math.atan2(enemy.y - prevY, enemy.x - prevX);
        enemy.trackDistance += moved;
        if (enemy.trackDistance >= 14) {
          enemy.trackDistance = 0;
          tracks.push({
            x: enemy.x,
            y: enemy.y,
            angle: enemy.bodyAngle,
            alpha: 1,
          });
        }
      } else {
        enemy.aiMoveTimer = 0;
      }
    }

    // 2. Mine-laying AI (yellow, purple, white, black)
    if (spec.maxMines > 0 && enemy.mineCooldown <= 0) {
      enemy.aiMineThinkTimer = (enemy.aiMineThinkTimer ?? 2.2) - deltaSeconds;
      if (enemy.aiMineThinkTimer <= 0) {
        enemy.aiMineThinkTimer = spec.id === "yellow" ? 2.4 + Math.random() * 2.0 : 4.5 + Math.random() * 3.5;
        const tooCloseToEnemy = tanks.some(
          (other) =>
            other !== enemy &&
            other.alive &&
            other.isEnemy &&
            Math.hypot(other.x - enemy.x, other.y - enemy.y) < 110
        );
        if (!tooCloseToEnemy && bestDist < 280) {
          dropMine(enemy);
          // Immediately steer away from the newly dropped mine!
          enemy.aiMoveAngle = normalizeAngle(enemy.bodyAngle + Math.PI);
          enemy.aiMoveTimer = 0.7;
        }
      }
    }

    // 3. Aiming & Ricochet Bank-Shot Solver
    enemy.aiAimTimer = (enemy.aiAimTimer ?? 0.2) - deltaSeconds;
    const directAngle = Math.atan2(target.y - enemy.y, target.x - enemy.x);

    if (enemy.aiAimTimer <= 0) {
      enemy.aiAimTimer = 0.22 + Math.random() * 0.14;
      enemy.aiHasShot = false;
      enemy.aiDesiredAim = directAngle;

      const muzzleDist = CONFIG.tankRadius + 10;
      const directRay = simulateShotRay(
        enemy.x + Math.cos(directAngle) * muzzleDist,
        enemy.y + Math.sin(directAngle) * muzzleDist,
        directAngle,
        spec.maxBounces,
        enemy,
        tanks,
        pointHitsTile
      );

      if (directRay.hitPlayer && !directRay.hitFriendly) {
        enemy.aiDesiredAim =
          directAngle + (Math.random() - 0.5) * spec.aimJitter;
        enemy.aiHasShot = true;
      } else if (Math.random() < spec.bankShotSkill) {
        // Probe bank-shot angles around walls!
        const probeCount = spec.maxBounces >= 2 ? 20 : 12;
        for (let i = 0; i < probeCount; i++) {
          const probeAngle =
            directAngle + ((i + 1) * Math.PI * 2) / probeCount;
          const sx = enemy.x + Math.cos(probeAngle) * muzzleDist;
          const sy = enemy.y + Math.sin(probeAngle) * muzzleDist;
          if (pointHitsTile(sx, sy)) continue;
          const ray = simulateShotRay(
            sx,
            sy,
            probeAngle,
            spec.maxBounces,
            enemy,
            tanks,
            pointHitsTile
          );
          if (ray.hitPlayer && !ray.hitFriendly) {
            enemy.aiDesiredAim =
              probeAngle + (Math.random() - 0.5) * spec.aimJitter * 0.7;
            enemy.aiHasShot = true;
            // Give the turret enough time to finish swinging to the bank-shot angle
            enemy.aiAimTimer = 0.65;
            break;
          }
        }
      }
    }

    // Smoothly rotate turret toward desired aim angle
    const aimDiff = normalizeAngle(
      (enemy.aiDesiredAim ?? directAngle) - enemy.turretAngle
    );
    const maxStep = spec.turnSpeed * deltaSeconds;
    if (Math.abs(aimDiff) <= maxStep) {
      enemy.turretAngle = enemy.aiDesiredAim ?? directAngle;
    } else {
      enemy.turretAngle = normalizeAngle(
        enemy.turretAngle + Math.sign(aimDiff) * maxStep
      );
    }

    // Pull trigger once barrel lines up!
    if (enemy.aiHasShot && Math.abs(aimDiff) < 0.14 && enemy.fireCooldown <= 0) {
      fireShell(enemy);
      if (spec.invisible) {
        enemy.revealTimer = 0.65;
      }
      enemy.aiHasShot = false;
    }
  }
}
