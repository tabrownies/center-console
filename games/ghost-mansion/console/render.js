import { CONFIG, LEVEL, castRay } from "./config.js";

/**
 * @typedef {import("../types.js").DrawArenaOptions} DrawArenaOptions
 * @typedef {import("../types.js").MapDefinition} MapDefinition
 * @typedef {import("../types.js").RenderState} RenderState
 */

/**
 * @param {string} src
 * @returns {HTMLImageElement}
 */
function loadSprite(src) {
  const image = new Image();
  image.src = src;
  return image;
}

const SPRITES = {
  ghost: loadSprite("/assets/ghost.svg"),
  ghostBurned: loadSprite("/assets/ghost-burned.svg"),
  seeker: loadSprite("/assets/seeker.svg"),
};

// Cache tinted seeker sprites so each seeker's cap matches their player color
/** @type {string | null} */
let seekerSvgTemplate = null;
/** @type {Map<string, HTMLImageElement>} */
const tintedSeekerSprites = new Map();

fetch("/assets/seeker.svg")
  .then((response) => response.text())
  .then((svgText) => {
    seekerSvgTemplate = svgText;
  })
  .catch(() => { });

/**
 * @param {string | null | undefined} color
 * @returns {HTMLImageElement}
 */
function getSeekerSprite(color) {
  if (!seekerSvgTemplate || !color) return SPRITES.seeker;
  if (!tintedSeekerSprites.has(color)) {
    const tintedSvg = seekerSvgTemplate
      .replaceAll("#22c55e", color)
      .replaceAll("#16a34a", color);
    const image = new Image();
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(tintedSvg)}`;
    tintedSeekerSprites.set(color, image);
  }
  const cached = tintedSeekerSprites.get(color);
  return cached && cached.complete && cached.naturalWidth ? cached : SPRITES.seeker;
}

// Offscreen cache for static wall & circular obstacle layers (reused every frame)
/** @type {Map<string, HTMLCanvasElement>} */
const staticWallsCache = new Map();

/**
 * @param {MapDefinition} level
 * @returns {HTMLCanvasElement}
 */
function getStaticWallsCanvas(level) {
  const cacheKey = `${level.id ?? "default"}:${level.width}x${level.height}`;
  const cachedCanvas = staticWallsCache.get(cacheKey);
  if (cachedCanvas) {
    return cachedCanvas;
  }
  const offscreen = document.createElement("canvas");
  offscreen.width = level.width;
  offscreen.height = level.height;
  const offContext = offscreen.getContext("2d");
  if (!offContext) {
    return offscreen;
  }

  offContext.fillStyle = "#2d2842";
  offContext.strokeStyle = "#4c436e";
  offContext.lineWidth = 2;
  for (const wall of level.walls) {
    offContext.fillRect(wall.x, wall.y, wall.width, wall.height);
    offContext.strokeRect(wall.x, wall.y, wall.width, wall.height);
  }
  for (const circle of level.circles ?? []) {
    offContext.beginPath();
    offContext.arc(circle.x, circle.y, circle.radius, 0, Math.PI * 2);
    offContext.fill();
    offContext.stroke();
  }

  staticWallsCache.set(cacheKey, offscreen);
  return offscreen;
}

/**
 * Renders the Ghost Mansion arena onto any 2D canvas context.
 * Used by both the Console (TV) and the Controller (Phone) screens.
 * @param {CanvasRenderingContext2D} context
 * @param {RenderState} state
 * @param {DrawArenaOptions} [options]
 * @returns {void}
 */
export function drawArena(context, state, options = {}) {
  const { showGhostAlways = false, level = LEVEL } = options;
  const { width, height } = level;

  if (context.canvas.width !== width || context.canvas.height !== height) {
    context.canvas.width = width;
    context.canvas.height = height;
  }

  // Floor
  context.fillStyle = "#161421";
  context.fillRect(0, 0, width, height);

  // Danger zones from ghost charge-up
  for (const zone of state.dangerZones ?? []) {
    context.save();
    if (zone.stage === "clearing") {
      // Harmless inward-shrinking fade-out ring showing the area is safe now
      const alpha = Math.max(0, 1 - zone.progress);
      const radius = Math.max(0, CONFIG.dangerZoneRadius * (1 - zone.progress));
      context.beginPath();
      context.arc(zone.x, zone.y, radius, 0, Math.PI * 2);
      context.strokeStyle = `rgba(216, 180, 254, ${alpha * 0.85})`;
      context.lineWidth = 3;
      context.stroke();
    } else if (zone.stage === "active") {
      // Actively dangerous zone (pulsing bright ghost purple)
      const pulse = 0.5 + 0.5 * Math.sin(zone.progress * Math.PI * 10);
      context.beginPath();
      context.arc(zone.x, zone.y, CONFIG.dangerZoneRadius, 0, Math.PI * 2);
      context.fillStyle = `rgba(168, 85, 247, ${0.42 + pulse * 0.25})`;
      context.fill();
      context.lineWidth = 4;
      context.strokeStyle = "#e9d5ff";
      context.stroke();
    } else {
      // Warning phase: expanding inner ring
      context.beginPath();
      context.arc(zone.x, zone.y, CONFIG.dangerZoneRadius, 0, Math.PI * 2);
      context.fillStyle = `rgba(168, 85, 247, ${0.15 + zone.progress * 0.3})`;
      context.fill();
      context.lineWidth = 3;
      context.strokeStyle = `rgba(216, 180, 254, ${0.5 + zone.progress * 0.5})`;
      context.stroke();

      context.beginPath();
      context.arc(
        zone.x,
        zone.y,
        CONFIG.dangerZoneRadius * zone.progress,
        0,
        Math.PI * 2
      );
      context.strokeStyle = "#f0abfc";
      context.lineWidth = 2;
      context.stroke();
    }
    context.restore();
  }

  // Flashlight cones (raycasted against walls; slightly fewer rays on small phone canvases)
  const isSmallCanvas =
    context.canvas.clientWidth > 0 && context.canvas.clientWidth < 500;
  const rays = isSmallCanvas ? 14 : 24;
  for (const seeker of state.seekers ?? []) {
    if (!seeker.flashlightOn || seeker.downed) continue;
    const startAngle = seeker.angle - CONFIG.flashlightHalfAngleRad;
    const endAngle = seeker.angle + CONFIG.flashlightHalfAngleRad;

    context.save();
    context.beginPath();
    context.moveTo(seeker.x, seeker.y);
    for (let index = 0; index <= rays; index++) {
      const angle = startAngle + ((endAngle - startAngle) * index) / rays;
      const hit = castRay(
        seeker.x,
        seeker.y,
        angle,
        CONFIG.flashlightRange,
        level
      );
      context.lineTo(hit.x, hit.y);
    }
    context.closePath();

    const gradient = context.createRadialGradient(
      seeker.x,
      seeker.y,
      8,
      seeker.x,
      seeker.y,
      CONFIG.flashlightRange
    );
    gradient.addColorStop(0, "rgba(254, 240, 138, 0.55)");
    gradient.addColorStop(1, "rgba(254, 240, 138, 0.04)");
    context.fillStyle = gradient;
    context.fill();
    context.restore();
  }

  // Ghost aura (drawn before walls so walls naturally clip it)
  const ghost = state.ghost;
  if (ghost && (showGhostAlways || ghost.visible)) {
    context.save();
    context.translate(ghost.x, ghost.y);
    const auraRadius = CONFIG.playerRadius + 7;
    const aura = context.createRadialGradient(0, 0, 4, 0, 0, auraRadius);
    aura.addColorStop(
      0,
      ghost.beingBurned ? "rgba(253, 224, 71, 0.9)" : "rgba(192, 132, 252, 0.85)"
    );
    aura.addColorStop(1, "rgba(192, 132, 252, 0)");
    context.fillStyle = aura;
    context.beginPath();
    context.arc(0, 0, auraRadius, 0, Math.PI * 2);
    context.fill();
    context.restore();
  }

  // Walls & circular obstacles (cached offscreen layer — preserves exact clip over ghost aura)
  context.drawImage(getStaticWallsCanvas(level), 0, 0);

  // Seekers (outer edge of ring matches collisionRadius 1:1 so it never clips walls)
  const ringLineWidth = 3;
  const ringRadius = CONFIG.playerRadius - ringLineWidth / 2;
  const spriteSize = (CONFIG.playerRadius - ringLineWidth) * 1.9;
  for (const seeker of state.seekers ?? []) {
    context.save();
    context.translate(seeker.x, seeker.y);

    // Player color ring (dashed red when downed, bright cyan shield when reviver/revived invulnerable)
    context.beginPath();
    context.arc(0, 0, ringRadius, 0, Math.PI * 2);
    if (seeker.downed) {
      context.setLineDash([6, 4]);
      context.strokeStyle = "#ef4444";
    } else {
      context.strokeStyle = seeker.color;
    }
    context.lineWidth = ringLineWidth;
    context.stroke();
    context.setLineDash([]);

    if (!seeker.downed && seeker.invulnerableTimer > 0) {
      context.beginPath();
      context.arc(0, 0, CONFIG.playerRadius + 5, 0, Math.PI * 2);
      context.strokeStyle = "rgba(103, 232, 249, 0.9)";
      context.lineWidth = 3;
      context.stroke();
    }

    const seekerSprite = getSeekerSprite(seeker.color);
    if (seeker.downed) {
      // Keep the seeker sprite dimmed and fallen on its side
      context.save();
      context.globalAlpha = 0.45;
      context.rotate(seeker.angle + 0.6);
      if (seekerSprite.complete && seekerSprite.naturalWidth) {
        context.drawImage(
          seekerSprite,
          -spriteSize / 2,
          -spriteSize / 2,
          spriteSize,
          spriteSize
        );
      }
      context.restore();

      // Clear red X badge over the downed seeker
      context.strokeStyle = "#ef4444";
      context.lineWidth = 4;
      context.lineCap = "round";
      context.beginPath();
      context.moveTo(-8, -8);
      context.lineTo(8, 8);
      context.moveTo(8, -8);
      context.lineTo(-8, 8);
      context.stroke();

      // Revive progress ring
      if (seeker.reviveProgress > 0) {
        context.beginPath();
        context.arc(
          0,
          0,
          CONFIG.playerRadius + 8,
          -Math.PI / 2,
          -Math.PI / 2 + Math.PI * 2 * seeker.reviveProgress
        );
        context.strokeStyle = "#4ade80";
        context.lineWidth = 4;
        context.stroke();
      }
    } else {
      context.rotate(seeker.angle);
      if (seekerSprite.complete && seekerSprite.naturalWidth) {
        context.drawImage(
          seekerSprite,
          -spriteSize / 2,
          -spriteSize / 2,
          spriteSize,
          spriteSize
        );
      }
    }

    context.restore();
  }

  // Ghost (same bounding ring as seekers, slightly scaled sprite inside)
  const ghostSpriteSize = (CONFIG.playerRadius - ringLineWidth) * 2.15;
  if (ghost && (showGhostAlways || ghost.visible)) {
    context.save();
    context.translate(ghost.x, ghost.y);

    // Matching bounding ring (outer edge matches collisionRadius 1:1)
    context.beginPath();
    context.arc(0, 0, ringRadius, 0, Math.PI * 2);
    context.strokeStyle = ghost.beingBurned ? "#fde047" : "#c084fc";
    context.lineWidth = ringLineWidth;
    context.stroke();

    const ghostSprite = ghost.beingBurned ? SPRITES.ghostBurned : SPRITES.ghost;
    if (ghostSprite.complete && ghostSprite.naturalWidth) {
      context.drawImage(
        ghostSprite,
        -ghostSpriteSize / 2,
        -ghostSpriteSize / 2,
        ghostSpriteSize,
        ghostSpriteSize
      );
    }

    // Charge-up progress ring (visible to everyone while charging)
    if (ghost.chargeProgress > 0) {
      context.beginPath();
      context.arc(
        0,
        0,
        CONFIG.playerRadius + 10,
        -Math.PI / 2,
        -Math.PI / 2 + Math.PI * 2 * ghost.chargeProgress
      );
      context.strokeStyle = ghost.chargeReady ? "#fde047" : "#c084fc";
      context.lineWidth = ghost.chargeReady ? 5 : 4;
      context.stroke();
    }

    context.restore();
  }

  // Lightning flash overlay
  if (state.lightningAlpha > 0) {
    context.fillStyle = `rgba(224, 231, 255, ${state.lightningAlpha * 0.42})`;
    context.fillRect(0, 0, width, height);
  }
}
