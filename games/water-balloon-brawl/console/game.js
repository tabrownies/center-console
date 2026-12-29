import { createConsoleClient } from "/sdk/console.js";
import { escapeHtml } from "/sdk/tools/html.js";
import {
  CONFIG,
  MAPS,
  PLAYER_COLORS,
  findOpenDeckSpot,
  isPointInsideObstacle,
  resolveCircleAgainstMap,
} from "./config.js";
import { drawPoolArena } from "./render.js";
import { createBrawlAudio } from "./sound.js";

/**
 * @typedef {import("../types.js").ArcadePopup} ArcadePopup
 * @typedef {import("../types.js").ArenaCharacter} ArenaCharacter
 * @typedef {import("../types.js").ArenaMap} ArenaMap
 * @typedef {import("../types.js").ConsoleToControllerMessage} ConsoleToControllerMessage
 * @typedef {import("../types.js").ControllerToConsoleMessage} ControllerToConsoleMessage
 * @typedef {import("../types.js").GamePhase} GamePhase
 * @typedef {import("../types.js").NonPlayerCharacter} NonPlayerCharacter
 * @typedef {import("../types.js").PlayerCharacter} PlayerCharacter
 * @typedef {import("../types.js").PlayerColor} PlayerColor
 * @typedef {import("../types.js").Point} Point
 * @typedef {import("../types.js").Puddle} Puddle
 * @typedef {import("../types.js").SplashEffect} SplashEffect
 * @typedef {import("../types.js").WaterBalloon} WaterBalloon
 */

/** @type {import("/sdk/console.js").ConsoleClient<ControllerToConsoleMessage, ConsoleToControllerMessage>} */
const consoleClient = createConsoleClient();
const audio = createBrawlAudio(consoleClient.audio);

/**
 * @param {string} id
 * @returns {HTMLElement}
 */
function requireElement(id) {
  const element = document.getElementById(id);
  if (!element) {
    throw new Error(`Missing required element #${id}`);
  }
  return element;
}

const canvas = /** @type {HTMLCanvasElement} */ (requireElement("arena"));
const canvasContext = canvas.getContext("2d");
if (!canvasContext) {
  throw new Error("Could not initialize 2D context for #arena");
}
const context = canvasContext;
const qrImage = /** @type {HTMLImageElement} */ (requireElement("qr-img"));
const lobbyPlayersElement = requireElement("lobby-players");
const startButton = /** @type {HTMLButtonElement} */ (requireElement("start-button"));
const restartButton = /** @type {HTMLButtonElement} */ (requireElement("restart-button"));
const lobbyOverlay = requireElement("lobby-overlay");
const endOverlay = requireElement("end-overlay");
const matchWinnerTitle = requireElement("match-winner-title");
const matchWinnerSub = requireElement("match-winner-sub");
const roundInfoElement = requireElement("round-info");
const hudScoresElement = requireElement("hud-scores");
const bannerOverlay = requireElement("banner-overlay");
const bannerTitle = requireElement("banner-title");
const bannerSub = requireElement("banner-sub");
const arcadeTicker = requireElement("arcade-ticker");

qrImage.src = consoleClient.qrCodeUrl;

/** @type {Map<string, PlayerColor>} */
const playerColors = new Map();
let nextColorIdx = 0;

/**
 * @param {string} playerId
 * @returns {PlayerColor}
 */
function getPlayerColor(playerId) {
  let color = playerColors.get(playerId);
  if (!color) {
    color = PLAYER_COLORS[nextColorIdx % PLAYER_COLORS.length];
    nextColorIdx += 1;
    playerColors.set(playerId, color);
  }
  return color;
}

/** @returns {string[]} */
function getReadyPlayerIds() {
  return consoleClient
    .getPlayers()
    .filter((id) => Boolean(consoleClient.getPlayerName(id)))
    .slice(0, 8);
}

// Match state
/** @type {GamePhase} */
let phase = "lobby"; // "lobby" | "countdown" | "playing" | "round_end" | "match_end"
/** @type {string[]} */
let activePlayerIds = [];
/** @type {Map<string, number>} */
let wins = new Map();
let roundNumber = 0;
/** @type {ArenaMap} */
let currentMap = MAPS[0];
let countdownTimer = 0;
let lastCountdownNum = -1;
let roundEndTimer = 0;
let roundElapsed = 0;
let whistleBlown = false;
let whistleElapsed = 0;
let crowdThinTimer = 0;
let crowdThinAnnounced = false;
let umbrellasBlown = false;
let umbrellaBlowProgress = 0;
/** @type {number | null} */
let safeRadius = null;

// Entities
/** @type {ArenaCharacter[]} */
let characters = []; // Both real players & identical NPC bots!
/** @type {WaterBalloon[]} */
let balloons = [];
/** @type {Puddle[]} */
let puddles = [];
/** @type {SplashEffect[]} */
let splashes = [];
/** @type {ArcadePopup[]} */
let popups = [];
let screenShake = 0;
let tickerTimer = 0;

/**
 * @param {string} playerId
 * @returns {PlayerCharacter | undefined}
 */
function findPlayerCharacter(playerId) {
  for (const character of characters) {
    if (!character.isNpc && character.playerId === playerId) {
      return character;
    }
  }
  return undefined;
}

/**
 * @param {string} text
 * @param {number} [duration]
 */
function showTicker(text, duration = 2.0) {
  arcadeTicker.textContent = text;
  arcadeTicker.style.display = "block";
  tickerTimer = duration;
}

/**
 * @param {string} title
 * @param {string} [subtitle]
 */
function showBanner(title, subtitle = "") {
  bannerTitle.textContent = title;
  bannerSub.textContent = subtitle;
  bannerOverlay.style.display = "flex";
}

function hideBanner() {
  bannerOverlay.style.display = "none";
}

function updateLobbyUI() {
  const readyIds = getReadyPlayerIds();
  lobbyPlayersElement.innerHTML = readyIds
    .map((id) => {
      const color = getPlayerColor(id);
      return `<span class="pill" style="border-color: ${color.body};">${escapeHtml(consoleClient.getPlayerName(id))}</span>`;
    })
    .join("");
  startButton.disabled = readyIds.length < 2;

  if (phase === "lobby") {
    const lobbyPlayers = readyIds.map((id) => ({
      name: consoleClient.getPlayerName(id) || id,
      color: getPlayerColor(id).body,
    }));
    for (const id of readyIds) {
      consoleClient.send(id, { type: "lobby_state", players: lobbyPlayers });
    }
  }
}

function renderHudScores() {
  hudScoresElement.innerHTML = activePlayerIds
    .map((id) => {
      const name = consoleClient.getPlayerName(id) || id;
      const color = getPlayerColor(id);
      const character = findPlayerCharacter(id);
      const out = character && !character.alive;
      const count = wins.get(id) ?? 0;
      const stars = "★".repeat(count) + "☆".repeat(CONFIG.winsToWinMatch - count);
      return `<span class="score-pill ${out ? "out" : ""}" style="border-color: ${color.body};">
        <span style="color: ${color.light};">${escapeHtml(name)}</span>
        <span style="color: #fde047;">${stars}</span>
      </span>`;
    })
    .join("");
}

function startMatch() {
  const readyIds = getReadyPlayerIds();
  if (readyIds.length < 2) return;

  activePlayerIds = [...readyIds];
  wins = new Map(activePlayerIds.map((id) => [id, 0]));
  roundNumber = 0;
  consoleClient.setQueuePolicy("locked");

  for (const id of consoleClient.getPlayers()) {
    if (!activePlayerIds.includes(id)) {
      consoleClient.send(id, { type: "waiting_next_game" });
    }
  }

  lobbyOverlay.classList.add("hidden");
  endOverlay.classList.add("hidden");
  audio.unlock();
  startNextRound();
}

function startNextRound() {
  roundNumber++;
  currentMap = MAPS[(roundNumber - 1) % MAPS.length];

  /** @type {Point[]} */
  const placedSpots = [];
  characters = [];

  // Spawn players mixed seamlessly among random deck spots
  for (const playerId of activePlayerIds) {
    const spot = findOpenDeckSpot(currentMap, placedSpots, 72);
    placedSpots.push(spot);
    characters.push({
      id: playerId,
      playerId,
      name: consoleClient.getPlayerName(playerId) || playerId,
      isNpc: false,
      x: spot.x,
      y: spot.y,
      facing: Math.random() * Math.PI * 2,
      walkPhase: Math.random() * 6,
      posing: false,
      throwAnim: 0,
      alive: true,
      balloonsLeft: CONFIG.maxBalloons,
      reloadTimer: 0,
      throwCooldown: 0,
      exposedTimer: 0,
      streak: 0,
      personalBanner: "",
      personalBannerTimer: 0,
    });
  }

  // Spawn identical big-headed NPC bots!
  for (let i = 0; i < CONFIG.npcCount; i++) {
    const spot = findOpenDeckSpot(currentMap, placedSpots, 44);
    placedSpots.push(spot);
    characters.push({
      id: `npc_${i}`,
      playerId: null,
      name: "Bot",
      isNpc: true,
      x: spot.x,
      y: spot.y,
      facing: Math.random() * Math.PI * 2,
      walkPhase: Math.random() * 6,
      posing: Math.random() < 0.25,
      throwAnim: 0,
      alive: true,
      aiTimer: 0.6 + Math.random() * 2.2,
      aiAngle: Math.random() * Math.PI * 2,
    });
  }

  // Shuffle array order so players aren't grouped in memory or draw order
  for (let i = characters.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [characters[i], characters[j]] = [characters[j], characters[i]];
  }

  balloons = [];
  puddles = [];
  splashes = [];
  popups = [];
  screenShake = 0;
  roundElapsed = 0;
  whistleBlown = false;
  whistleElapsed = 0;
  crowdThinTimer = CONFIG.crowdThinStartSeconds;
  crowdThinAnnounced = false;
  umbrellasBlown = false;
  umbrellaBlowProgress = 0;
  safeRadius = null;
  arcadeTicker.style.display = "none";
  tickerTimer = 0;

  phase = "countdown";
  countdownTimer = CONFIG.countdownSeconds;
  lastCountdownNum = -1;
  updateRoundHud();
  renderHudScores();
  showBanner(String(CONFIG.countdownSeconds), "Spot YOU on your phone & blend in!");
  broadcastControllers();
}

function updateRoundHud() {
  const remainingBots = characters.filter((c) => c.isNpc && c.alive).length;
  roundInfoElement.textContent = `ROUND ${roundNumber} · ${currentMap.name.toUpperCase()} · ${remainingBots} BOTS LEFT`;
}

/**
 * @param {PlayerCharacter} character
 * @param {string} text
 * @param {number} [duration]
 */
function setPersonalBanner(character, text, duration = 2.0) {
  character.personalBanner = text;
  character.personalBannerTimer = duration;
}

/** @param {ArenaCharacter} character */
function throwBalloon(character) {
  if (!character.alive || character.isNpc) return;
  if (character.throwCooldown > 0 || character.balloonsLeft <= 0) return;

  const isMega = character.streak >= 3;
  const speed = isMega ? CONFIG.megaBalloonSpeed : CONFIG.balloonSpeed;
  const maxDistance = isMega ? CONFIG.megaBalloonRange : CONFIG.balloonRange;

  character.posing = false;
  character.throwAnim = 0.28;
  character.balloonsLeft--;
  character.throwCooldown = CONFIG.throwCooldownSeconds;
  if (character.reloadTimer <= 0) {
    character.reloadTimer = CONFIG.balloonReloadSeconds;
  }

  balloons.push({
    ownerId: character.id,
    x: character.x + Math.cos(character.facing) * 18,
    y: character.y + Math.sin(character.facing) * 18,
    vx: Math.cos(character.facing) * speed,
    vy: Math.sin(character.facing) * speed,
    distance: 0,
    maxDistance,
    mega: isMega,
    done: false,
  });
  audio.playThrow(isMega);
}

/** @param {WaterBalloon} balloon */
function burstBalloon(balloon) {
  if (balloon.done) return;
  balloon.done = true;

  const splashRadius = balloon.mega
    ? CONFIG.megaBalloonSplashRadius
    : CONFIG.balloonSplashRadius;

  splashes.push({
    x: balloon.x,
    y: balloon.y,
    radius: splashRadius,
    mega: balloon.mega,
    age: 0,
    life: 0.42,
  });
  puddles.push({
    x: balloon.x,
    y: balloon.y,
    radius: splashRadius * 0.72,
    rot: Math.random() * Math.PI,
    color: balloon.mega ? "#fb923c" : "#38bdf8",
    alpha: 1,
  });

  const thrower = characters.find((c) => c.id === balloon.ownerId);
  let hitRealPlayer = false;
  /** @type {NonPlayerCharacter | null} */
  let hitNpc = null;

  for (const target of characters) {
    if (!target.alive || target.id === balloon.ownerId) continue;
    const dist = Math.hypot(target.x - balloon.x, target.y - balloon.y);
    if (dist <= splashRadius + CONFIG.characterRadius * 0.5) {
      if (!target.isNpc) {
        // Tagged a REAL rival player!
        target.alive = false;
        hitRealPlayer = true;
        popups.push({
          x: target.x,
          y: target.y,
          text: "SPLASH!",
          color: "#38bdf8",
          tilt: (Math.random() - 0.5) * 0.25,
          age: 0,
          life: 1.0,
        });
        screenShake = Math.max(screenShake, 9);
        renderHudScores();
        showTicker(`SPLASH! ${target.name.toUpperCase()} IS SOAKED!`, 2.4);

        if (thrower && !thrower.isNpc && thrower.alive) {
          thrower.streak++;
          // Instant balloon refill on real player elimination!
          thrower.balloonsLeft = CONFIG.maxBalloons;
          thrower.reloadTimer = 0;
          if (thrower.streak === 2) {
            showTicker("SOMEONE'S HEATING UP!", 2.2);
            setPersonalBanner(thrower, "🔥 HEATING UP! (2 STREAK)", 2.4);
            audio.playOnFire();
          } else if (thrower.streak >= 3) {
            showTicker("SOMEONE'S ON FIRE!! 🔥", 2.6);
            setPersonalBanner(thrower, "🔥 YOU'RE ON FIRE! MEGA BALLOONS!", 3.0);
            audio.playOnFire();
          } else {
            setPersonalBanner(thrower, `SPLASH! SOAKED ${target.name.toUpperCase()}!`, 2.0);
          }
        }
      } else if (!hitNpc) {
        hitNpc = target;
      }
    }
  }

  if (hitRealPlayer) {
    audio.playSplash(true);
  } else if (hitNpc) {
    // Hit an innocent NPC bot -> BRICK! pops over the HIT sprite AND blows the thrower's cover!
    hitNpc.alive = false;
    updateRoundHud();
    popups.push({
      x: hitNpc.x,
      y: hitNpc.y,
      text: "BRICK!",
      color: "#ef4444",
      tilt: (Math.random() - 0.5) * 0.28,
      age: 0,
      life: 1.1,
    });
    audio.playBrick();
    if (thrower && !thrower.isNpc && thrower.alive) {
      thrower.streak = 0;
      thrower.throwCooldown = CONFIG.brickPenaltyCooldownSeconds;
      thrower.exposedTimer = CONFIG.brickRevealSeconds;
      setPersonalBanner(
        thrower,
        "COVER BLOWN! You hit a bot — run & blend back in!",
        CONFIG.brickRevealSeconds
      );
      showTicker("FOUL! SOMEONE HIT A BOT — COVER BLOWN!", 2.2);

      // Nearby bots scatter away from the guilty thrower so they stand out in the crowd!
      for (const other of characters) {
        if (!other.isNpc || !other.alive) continue;
        const distanceToThrower = Math.hypot(
          other.x - thrower.x,
          other.y - thrower.y
        );
        if (distanceToThrower < CONFIG.brickScatterRadius) {
          other.posing = false;
          other.aiAngle =
            Math.atan2(other.y - thrower.y, other.x - thrower.x) +
            (Math.random() - 0.5) * 0.5;
          other.aiTimer = 1.4 + Math.random() * 0.6;
        }
      }
    }
  } else {
    audio.playSplash(false);
  }
}

// ======================== SDK EVENTS ========================

consoleClient.onPlayerJoin((playerId, name) => {
  if (phase !== "lobby") {
    if (activePlayerIds.includes(playerId)) {
      broadcastControllers();
    } else if (name) {
      consoleClient.send(playerId, { type: "waiting_next_game" });
    }
  }
  updateLobbyUI();
});

consoleClient.onPlayerNameChange((playerId) => {
  if (phase === "lobby") {
    updateLobbyUI();
  } else if (!activePlayerIds.includes(playerId)) {
    consoleClient.send(playerId, { type: "waiting_next_game" });
  }
});

consoleClient.onPlayerReconnect((playerId) => {
  if (phase === "lobby") {
    updateLobbyUI();
  } else if (activePlayerIds.includes(playerId)) {
    broadcastControllers();
  }
});

consoleClient.onPlayerLeave(() => {
  if (phase === "lobby") {
    updateLobbyUI();
  }
});

consoleClient.onButtonDown((playerId, button) => {
  if (phase !== "playing") return;
  const character = findPlayerCharacter(playerId);
  if (!character || !character.alive) return;
  if (button === "a") throwBalloon(character);
  if (button === "b") character.posing = !character.posing;
});

function returnToLobby() {
  audio.stopMusic();
  consoleClient.setQueuePolicy("open");
  phase = "lobby";
  activePlayerIds = [];
  characters = [];
  balloons = [];
  puddles = [];
  splashes = [];
  popups = [];
  hideBanner();
  arcadeTicker.style.display = "none";
  endOverlay.classList.add("hidden");
  lobbyOverlay.classList.remove("hidden");
  updateLobbyUI();
}

consoleClient.onMainControllerMessage((message) => {
  if (!message || typeof message !== "object") return;
  if (message.type === "host_start_match") {
    if (phase === "lobby") {
      startMatch();
    } else if (phase === "match_end") {
      if (getReadyPlayerIds().length >= 2) {
        startMatch();
      } else {
        returnToLobby();
      }
    }
    return;
  }
  if (message.type === "host_return_to_lobby") {
    if (phase !== "lobby") {
      returnToLobby();
    }
    return;
  }
});

consoleClient.onMessage((playerId, message) => {
  if (!message || typeof message !== "object") return;
  if (message.type === "snap_aim") {
    const character = findPlayerCharacter(playerId);
    if (character && character.alive) {
      character.posing = false;
    }
    return;
  }
  if (message.type === "toss_balloon") {
    if (phase !== "playing") return;
    const character = findPlayerCharacter(playerId);
    if (!character || !character.alive) return;
    if (typeof message.angle === "number" && Number.isFinite(message.angle)) {
      character.facing = message.angle;
    }
    throwBalloon(character);
  }
});

startButton.addEventListener("click", startMatch);
restartButton.addEventListener("click", returnToLobby);

// ======================== SIMULATION LOOP ========================

/** @param {number} deltaSeconds */
function update(deltaSeconds) {
  screenShake = Math.max(0, screenShake - deltaSeconds * 24);
  if (tickerTimer > 0) {
    tickerTimer -= deltaSeconds;
    if (tickerTimer <= 0) arcadeTicker.style.display = "none";
  }

  for (const puddle of puddles) puddle.alpha -= deltaSeconds * 0.04;
  puddles = puddles.filter((p) => p.alpha > 0.05);

  for (const splash of splashes) splash.age += deltaSeconds;
  splashes = splashes.filter((s) => s.age < s.life);

  for (const popup of popups) popup.age += deltaSeconds;
  popups = popups.filter((p) => p.age < p.life);

  if (phase === "countdown") {
    countdownTimer = Math.max(0, countdownTimer - deltaSeconds);
    const num = Math.ceil(countdownTimer);
    if (num > 0 && num !== lastCountdownNum) {
      lastCountdownNum = num;
      showBanner(String(num), "Spot YOU on your phone & blend in!");
      audio.playCountdown(false);
    }
    if (countdownTimer <= 0) {
      phase = "playing";
      hideBanner();
      audio.playCountdown(true);
      audio.startMusic();
    }
    return;
  }

  if (phase === "round_end") {
    roundEndTimer -= deltaSeconds;
    if (roundEndTimer <= 0) {
      const champion = activePlayerIds.find(
        (id) => (wins.get(id) ?? 0) >= CONFIG.winsToWinMatch
      );
      if (champion) {
        phase = "match_end";
        consoleClient.setQueuePolicy("open");
        audio.stopMusic();
        hideBanner();
        const championName = consoleClient.getPlayerName(champion) || champion;
        matchWinnerTitle.textContent = `${championName.toUpperCase()} WINS!`;
        matchWinnerSub.textContent = `Poolside Legend (${CONFIG.winsToWinMatch} round wins)`;
        endOverlay.classList.remove("hidden");
        broadcastControllers();
      } else {
        startNextRound();
      }
    }
    return;
  }

  if (phase !== "playing") return;

  roundElapsed += deltaSeconds;

  // Gust of wind blows all beach umbrellas away after 30s!
  if (roundElapsed >= CONFIG.umbrellaBlowStartSeconds) {
    if (!umbrellasBlown) {
      umbrellasBlown = true;
      audio.playWindGust();
      showTicker("WIND GUST! UMBRELLAS BLOWING AWAY!", 2.5);
    }
    umbrellaBlowProgress = Math.min(
      1,
      (roundElapsed - CONFIG.umbrellaBlowStartSeconds) /
        CONFIG.umbrellaBlowDurationSeconds
    );
  }

  // Crowd Thinning ("Pool Closing") — bots walk off until only (alivePlayers - 1) remain,
  // then the Lifeguard Whistle closing circle activates with the remaining bots staying inside!
  const alivePlayersCount = characters.filter((c) => !c.isNpc && c.alive).length;
  const targetRemainingBots = Math.max(0, alivePlayersCount - 1);
  const aliveBots = characters.filter((c) => c.isNpc && c.alive);

  crowdThinTimer -= deltaSeconds;
  if (crowdThinTimer <= 0) {
    crowdThinTimer = CONFIG.crowdThinIntervalSeconds;
    const excessBots = aliveBots.length - targetRemainingBots;
    if (excessBots > 0) {
      if (!crowdThinAnnounced) {
        crowdThinAnnounced = true;
        showTicker("POOL CLOSING — CROWD THINNING!", 2.4);
      }
      const removeCount = Math.min(CONFIG.crowdThinBatchSize, excessBots);
      for (let i = 0; i < removeCount; i++) {
        const randomIndex = Math.floor(Math.random() * aliveBots.length);
        const leavingBot = aliveBots.splice(randomIndex, 1)[0];
        leavingBot.alive = false;
        popups.push({
          x: leavingBot.x,
          y: leavingBot.y,
          text: "BYE!",
          color: "#93c5fd",
          tilt: (Math.random() - 0.5) * 0.2,
          age: 0,
          life: 0.85,
        });
      }
      updateRoundHud();
    }
  }

  // Activate the Lifeguard Whistle closing circle once bots have thinned to (n - 1)
  if (!whistleBlown && aliveBots.length <= targetRemainingBots) {
    whistleBlown = true;
    whistleElapsed = 0;
    audio.playWhistle();
    showTicker("LIFEGUARD WHISTLE! POOL CLOSING IN!", 2.8);
  }
  if (whistleBlown) {
    whistleElapsed += deltaSeconds;
    const shrinkProgress = Math.min(
      1,
      whistleElapsed / CONFIG.whistleShrinkDurationSeconds
    );
    safeRadius = 660 - shrinkProgress * (660 - CONFIG.minSafeRadius);
  }

  // Update all characters (real players + NPC bots!)
  for (const character of characters) {
    if (!character.alive) continue;
    character.throwAnim = Math.max(0, character.throwAnim - deltaSeconds);

    if (character.isNpc) {
      character.aiTimer -= deltaSeconds;
      if (character.aiTimer <= 0) {
        if (!character.posing && Math.random() < 0.34) {
          character.posing = true;
          character.aiTimer = 1.1 + Math.random() * 2.0;
        } else {
          character.posing = false;
          // Bias toward center when Lifeguard Whistle closes the deck
          if (safeRadius !== null) {
            const distFromCenter = Math.hypot(
              character.x - CONFIG.width / 2,
              character.y - CONFIG.height / 2
            );
            if (distFromCenter > safeRadius - 45) {
              character.aiAngle =
                Math.atan2(
                  CONFIG.height / 2 - character.y,
                  CONFIG.width / 2 - character.x
                ) +
                (Math.random() - 0.5) * 0.6;
            } else {
              character.aiAngle = Math.random() * Math.PI * 2;
            }
          } else {
            character.aiAngle = Math.random() * Math.PI * 2;
          }
          character.aiTimer = 1.0 + Math.random() * 2.2;
        }
      }

      // Keep remaining bots actively inside the shrinking circle once it appears
      if (safeRadius !== null) {
        const distFromCenter = Math.hypot(
          character.x - CONFIG.width / 2,
          character.y - CONFIG.height / 2
        );
        if (distFromCenter > safeRadius - 36) {
          character.posing = false;
          character.aiAngle =
            Math.atan2(
              CONFIG.height / 2 - character.y,
              CONFIG.width / 2 - character.x
            ) +
            (Math.random() - 0.5) * 0.35;
          character.aiTimer = Math.min(character.aiTimer, 0.5);
        }
      }

      if (!character.posing) {
        const prevX = character.x;
        const prevY = character.y;
        character.x += Math.cos(character.aiAngle) * CONFIG.moveSpeed * deltaSeconds;
        character.y += Math.sin(character.aiAngle) * CONFIG.moveSpeed * deltaSeconds;
        resolveCircleAgainstMap(
          character,
          CONFIG.characterRadius,
          currentMap,
          umbrellasBlown
        );
        if (safeRadius !== null) {
          const offsetX = character.x - CONFIG.width / 2;
          const offsetY = character.y - CONFIG.height / 2;
          const distFromCenter = Math.hypot(offsetX, offsetY);
          const maxBotRadius = Math.max(20, safeRadius - CONFIG.characterRadius);
          if (distFromCenter > maxBotRadius && distFromCenter > 0.001) {
            character.x = CONFIG.width / 2 + (offsetX / distFromCenter) * maxBotRadius;
            character.y = CONFIG.height / 2 + (offsetY / distFromCenter) * maxBotRadius;
          }
        }
        const moved = Math.hypot(character.x - prevX, character.y - prevY);
        if (moved > 0.2) {
          character.facing = Math.atan2(character.y - prevY, character.x - prevX);
          character.walkPhase += deltaSeconds * 11;
        } else {
          character.aiTimer = 0;
        }
      }
      continue;
    }

    // Real Player update
    character.throwCooldown = Math.max(0, character.throwCooldown - deltaSeconds);
    character.exposedTimer = Math.max(0, character.exposedTimer - deltaSeconds);
    if (character.personalBannerTimer > 0) {
      character.personalBannerTimer = Math.max(
        0,
        character.personalBannerTimer - deltaSeconds
      );
      if (character.personalBannerTimer <= 0) character.personalBanner = "";
    }

    if (character.balloonsLeft < CONFIG.maxBalloons) {
      character.reloadTimer -= deltaSeconds;
      if (character.reloadTimer <= 0) {
        character.balloonsLeft++;
        character.reloadTimer =
          character.balloonsLeft < CONFIG.maxBalloons
            ? CONFIG.balloonReloadSeconds
            : 0;
      }
    }

    const move = consoleClient.getStick(character.playerId, "left");
    const mag = Math.hypot(move.x, move.y);
    if (mag > 0.14) {
      character.posing = false;
      const clamped = Math.min(1, mag);
      const nx = move.x / mag;
      const ny = move.y / mag;
      character.x += nx * clamped * CONFIG.moveSpeed * deltaSeconds;
      character.y += ny * clamped * CONFIG.moveSpeed * deltaSeconds;
      resolveCircleAgainstMap(
        character,
        CONFIG.characterRadius,
        currentMap,
        umbrellasBlown
      );
      character.walkPhase += deltaSeconds * 11 * clamped;

      const aim = consoleClient.getStick(character.playerId, "right");
      if (Math.hypot(aim.x, aim.y) <= 0.18) {
        character.facing = Math.atan2(ny, nx);
      }
    }

    const aim = consoleClient.getStick(character.playerId, "right");
    if (Math.hypot(aim.x, aim.y) > 0.18) {
      character.facing = Math.atan2(aim.y, aim.x);
    }

    // Lifeguard Whistle out-of-bounds elimination
    if (safeRadius !== null) {
      const distFromCenter = Math.hypot(
        character.x - CONFIG.width / 2,
        character.y - CONFIG.height / 2
      );
      if (distFromCenter > safeRadius + 10) {
        character.alive = false;
        popups.push({
          x: character.x,
          y: character.y,
          text: "OUT!",
          color: "#ef4444",
          tilt: 0,
          age: 0,
          life: 1.0,
        });
        audio.playSplash(true);
        renderHudScores();
        showTicker(`${character.name.toUpperCase()} CAUGHT BY LIFEGUARD!`, 2.0);
      }
    }
  }

  // Update flying water balloons
  for (const balloon of balloons) {
    if (balloon.done) continue;
    const stepX = balloon.vx * deltaSeconds;
    const stepY = balloon.vy * deltaSeconds;
    balloon.x += stepX;
    balloon.y += stepY;
    balloon.distance += Math.hypot(stepX, stepY);

    // Tall cover (cabanas) or deck edge bursts balloon early
    const outOfDeck =
      balloon.x < 12 ||
      balloon.x > CONFIG.width - 12 ||
      balloon.y < 12 ||
      balloon.y > CONFIG.height - 12;
    const hitTallCover = currentMap.obstacles.some(
      (obstacle) =>
        obstacle.kind === "cabana" && isPointInsideObstacle(balloon.x, balloon.y, obstacle, 4)
    );

    // Direct mid-flight hit on any character (after clearing thrower)
    let hitCharacter = false;
    if (balloon.distance > 28) {
      for (const target of characters) {
        if (!target.alive || target.id === balloon.ownerId) continue;
        if (Math.hypot(target.x - balloon.x, target.y - balloon.y) < CONFIG.characterRadius + 8) {
          hitCharacter = true;
          break;
        }
      }
    }

    if (outOfDeck || hitTallCover || hitCharacter || balloon.distance >= balloon.maxDistance) {
      burstBalloon(balloon);
    }
  }
  balloons = balloons.filter((b) => !b.done);

  // Check Last Player Standing
  /** @type {PlayerCharacter[]} */
  const alivePlayers = [];
  for (const character of characters) {
    if (!character.isNpc && character.alive) {
      alivePlayers.push(character);
    }
  }
  if (alivePlayers.length <= 1) {
    phase = "round_end";
    roundEndTimer = CONFIG.roundEndDelaySeconds;
    audio.stopMusic();
    if (alivePlayers.length === 1) {
      const winner = alivePlayers[0];
      wins.set(winner.playerId, (wins.get(winner.playerId) ?? 0) + 1);
      renderHudScores();
      showBanner(
        `${winner.name.toUpperCase()} WINS!`,
        `${wins.get(winner.playerId)} / ${CONFIG.winsToWinMatch} round wins`
      );
      audio.playRoundWin();
    } else {
      showBanner("DOUBLE SPLASH!", "Nobody stayed dry!");
    }
    broadcastControllers();
  }
}

function broadcastControllers() {
  const aliveCharacters = characters.filter((c) => c.alive);

  const sharedBalloons = balloons.map((b) => ({
    ownerId: b.ownerId,
    x: Math.round(b.x),
    y: Math.round(b.y),
    vx: Math.round(b.vx),
    vy: Math.round(b.vy),
    distance: Math.round(b.distance),
    maxDistance: b.maxDistance,
    mega: b.mega,
    done: b.done,
  }));

  const sharedSplashes = splashes.map((s) => ({
    x: Math.round(s.x),
    y: Math.round(s.y),
    radius: s.radius,
    mega: s.mega,
    age: s.age,
    life: s.life,
  }));

  const sharedPuddles = puddles.slice(-24).map((p) => ({
    x: Math.round(p.x),
    y: Math.round(p.y),
    radius: Math.round(p.radius),
    rot: p.rot,
    color: p.color,
    alpha: Math.round(p.alpha * 100) / 100,
  }));

  const sharedPopups = popups.map((popup) => ({
    x: Math.round(popup.x),
    y: Math.round(popup.y),
    text: popup.text,
    color: popup.color,
    tilt: popup.tilt,
    age: Math.round(popup.age * 100) / 100,
    life: popup.life,
  }));

  for (const playerId of activePlayerIds) {
    const character = findPlayerCharacter(playerId);
    const color = getPlayerColor(playerId);
    // Only show flying balloons and throwing-arm swings on the thrower's own phone
    const personalCharacters = aliveCharacters.map((c) => ({
      id: c.id,
      x: Math.round(c.x),
      y: Math.round(c.y),
      facing: Math.round(c.facing * 100) / 100,
      walkPhase: Math.round(c.walkPhase * 10) / 10,
      posing: c.posing,
      throwAnim: c.id === playerId ? c.throwAnim : 0,
      exposed: !c.isNpc && c.exposedTimer > 0,
      alive: true,
    }));
    const personalBalloons = sharedBalloons.filter(
      (balloon) => balloon.ownerId === playerId
    );
    consoleClient.send(playerId, {
      type: "brawl_state",
      phase,
      name: consoleClient.getPlayerName(playerId) || playerId,
      colorLight: color.light,
      alive: character ? character.alive : false,
      exposed: Boolean(character && character.alive && character.exposedTimer > 0),
      posing: character ? character.posing : false,
      balloonsLeft: character ? character.balloonsLeft : 0,
      maxBalloons: CONFIG.maxBalloons,
      onFire: character ? character.streak >= 3 : false,
      dryCooldown: character ? Math.ceil(character.throwCooldown) : 0,
      banner: character ? character.personalBanner : "",
      wins: wins.get(playerId) ?? 0,
      winsNeeded: CONFIG.winsToWinMatch,
      mapId: currentMap.id,
      myCharacterId: playerId,
      safeRadius,
      umbrellaBlowProgress: Math.round(umbrellaBlowProgress * 100) / 100,
      characters: personalCharacters,
      balloons: personalBalloons,
      splashes: sharedSplashes,
      puddles: sharedPuddles,
      popups: sharedPopups,
    });
  }
}

let lastTimestamp = performance.now();
let syncAccumulator = 0;

/** @param {number} timestamp */
function loop(timestamp) {
  const deltaSeconds = Math.min(0.05, (timestamp - lastTimestamp) / 1000);
  lastTimestamp = timestamp;

  update(deltaSeconds);

  const renderCharacters = characters.map((c) => ({
    id: c.id,
    x: c.x,
    y: c.y,
    facing: c.facing,
    walkPhase: c.walkPhase,
    posing: c.posing,
    throwAnim: 0,
    exposed: !c.isNpc && c.exposedTimer > 0,
    alive: c.alive,
  }));

  // Do not show thrown balloons on the TV — only splashes, puddles (water spots), and fouls!
  drawPoolArena(context, {
    map: currentMap,
    characters: renderCharacters,
    balloons: [],
    puddles,
    splashes,
    popups,
    safeRadius,
    umbrellaBlowProgress,
    time: timestamp / 1000,
    shake: screenShake,
  });

  syncAccumulator += deltaSeconds;
  if ((phase === "playing" || phase === "countdown") && syncAccumulator >= 0.04) {
    syncAccumulator = 0;
    broadcastControllers();
  }

  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);
