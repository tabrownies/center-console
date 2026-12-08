import { CONFIG } from "./config.js";

/**
 * @typedef {import("../types.js").ArenaMap} ArenaMap
 * @typedef {import("../types.js").PoolArenaRenderOptions} PoolArenaRenderOptions
 * @typedef {import("../types.js").PoolArenaRenderState} PoolArenaRenderState
 * @typedef {import("../types.js").RenderableCharacter} RenderableCharacter
 */

/** @type {Map<string, HTMLCanvasElement>} */
const staticMapCache = new Map();

/**
 * Pre-render the static deck tiles, perimeter border, pools, lounge chairs, and cabanas
 * once per map & scale so each frame only blits one cached image instead of redrawing 60+ shapes.
 *
 * @param {ArenaMap} map
 * @param {number} scale
 * @returns {HTMLCanvasElement}
 */
function getStaticMapCanvas(map, scale) {
  const cacheKey = `${map.id}:${scale}`;
  const existing = staticMapCache.get(cacheKey);
  if (existing) return existing;

  const width = CONFIG.width;
  const height = CONFIG.height;
  const offscreen = document.createElement("canvas");
  offscreen.width = Math.round(width * scale);
  offscreen.height = Math.round(height * scale);
  const context = offscreen.getContext("2d");
  if (!context) return offscreen;

  context.scale(scale, scale);

  // 1. Sun-bleached poolside concrete tile deck
  context.fillStyle = "#f4ebd8";
  context.fillRect(0, 0, width, height);

  const tile = 56;
  context.strokeStyle = "rgba(180, 155, 118, 0.25)";
  context.lineWidth = 1.5;
  for (let x = tile; x < width; x += tile) {
    context.beginPath();
    context.moveTo(x, 0);
    context.lineTo(x, height);
    context.stroke();
  }
  for (let y = tile; y < height; y += tile) {
    context.beginPath();
    context.moveTo(0, y);
    context.lineTo(width, y);
    context.stroke();
  }

  // Crisp deck perimeter coping border
  context.strokeStyle = "#f97316";
  context.lineWidth = 10;
  context.strokeRect(5, 5, width - 10, height - 10);

  // 2. Swimming pools, lounge chairs, and cabanas
  for (const obstacle of map.obstacles) {
    if (obstacle.kind === "pool") {
      context.fillStyle = "#ffffff";
      context.strokeStyle = "#cbd5e1";
      context.lineWidth = 3;
      context.beginPath();
      context.roundRect(obstacle.x - 8, obstacle.y - 8, obstacle.w + 16, obstacle.h + 16, 14);
      context.fill();
      context.stroke();

      context.fillStyle = "#06b6d4";
      context.beginPath();
      context.roundRect(obstacle.x, obstacle.y, obstacle.w, obstacle.h, 8);
      context.fill();
    } else if (obstacle.kind === "chair") {
      context.fillStyle = "rgba(15, 23, 42, 0.2)";
      context.beginPath();
      context.roundRect(obstacle.x + 4, obstacle.y + 5, obstacle.w, obstacle.h, 8);
      context.fill();

      context.fillStyle = obstacle.color || "#38bdf8";
      context.strokeStyle = "#0f172a";
      context.lineWidth = 2.5;
      context.beginPath();
      context.roundRect(obstacle.x, obstacle.y, obstacle.w, obstacle.h, 8);
      context.fill();
      context.stroke();

      context.fillStyle = "#ffffff";
      context.fillRect(obstacle.x + 10, obstacle.y + 4, 14, obstacle.h - 8);
    } else if (obstacle.kind === "cabana") {
      context.fillStyle = "rgba(15, 23, 42, 0.25)";
      context.fillRect(obstacle.x + 8, obstacle.y + 9, obstacle.w, obstacle.h);

      context.fillStyle = "#fef3c7";
      context.strokeStyle = "#92400e";
      context.lineWidth = 4;
      context.beginPath();
      context.roundRect(obstacle.x, obstacle.y, obstacle.w, obstacle.h, 10);
      context.fill();
      context.stroke();

      const stripeCount = 7;
      const stripeW = obstacle.w / stripeCount;
      for (let i = 0; i < stripeCount; i++) {
        if (i % 2 === 0) {
          context.fillStyle = "#f97316";
          context.fillRect(obstacle.x + i * stripeW, obstacle.y + 3, stripeW, obstacle.h - 6);
        }
      }
      context.strokeStyle = "#0f172a";
      context.lineWidth = 3;
      context.strokeRect(obstacle.x, obstacle.y, obstacle.w, obstacle.h);
    }
  }

  staticMapCache.set(cacheKey, offscreen);
  return offscreen;
}

/**
 * 90s poolside arcade renderer!
 * Big-headed beach characters, turquoise pools, striped umbrellas, foaming splashes,
 * and comic arcade BRICK! / SPLASH! popups.
 * @param {CanvasRenderingContext2D} context
 * @param {PoolArenaRenderState} state
 * @param {PoolArenaRenderOptions} [options]
 */
export function drawPoolArena(context, state, options = {}) {
  const {
    map,
    characters = [],
    balloons = [],
    puddles = [],
    splashes = [],
    popups = [],
    safeRadius = null,
    umbrellaBlowProgress = 0,
    time = 0,
    shake = 0,
  } = state;
  const {
    highlightCharacterId = null,
    isMiniMap = false,
    aimPreviewAngle = null,
    aimPreviewMega = false,
  } = options;

  const width = CONFIG.width;
  const height = CONFIG.height;
  // Phones draw onto a half-res 560x340 backing buffer (4x fewer pixels, still sharp on mobile!)
  const renderScale = isMiniMap ? 0.5 : 1;
  const targetCanvasWidth = Math.round(width * renderScale);
  const targetCanvasHeight = Math.round(height * renderScale);
  if (
    context.canvas.width !== targetCanvasWidth ||
    context.canvas.height !== targetCanvasHeight
  ) {
    context.canvas.width = targetCanvasWidth;
    context.canvas.height = targetCanvasHeight;
  }

  context.save();
  if (renderScale !== 1) {
    context.scale(renderScale, renderScale);
  }
  if (!isMiniMap && shake > 0.1) {
    context.translate(
      (Math.random() - 0.5) * shake * 2,
      (Math.random() - 0.5) * shake * 2
    );
  }

  // 1 & 2. Blit cached static pool deck, pools, lounge chairs & cabanas in a single draw call
  const staticCanvas = getStaticMapCanvas(map, renderScale);
  context.drawImage(staticCanvas, 0, 0, width, height);

  // Subtle animated water shimmer on TV (skipped on phone minimap to keep mobile 60 FPS)
  if (!isMiniMap) {
    for (const obstacle of map.obstacles) {
      if (obstacle.kind !== "pool") continue;
      context.save();
      context.beginPath();
      context.roundRect(obstacle.x, obstacle.y, obstacle.w, obstacle.h, 8);
      context.clip();
      context.fillStyle = "rgba(165, 243, 252, 0.36)";
      for (let i = 0; i < 4; i++) {
        const wy = obstacle.y + 22 + i * 44;
        const shift = Math.sin(time * 2.2 + i) * 16;
        context.beginPath();
        context.roundRect(obstacle.x + 14 + shift, wy, obstacle.w - 48, 10, 999);
        context.fill();
      }
      context.restore();
    }
  }

  // 3. Wet puddles left behind by balloon bursts & soaked players
  for (const puddle of puddles) {
    context.save();
    context.globalAlpha = Math.max(0, puddle.alpha) * 0.42;
    context.fillStyle = puddle.color || "#38bdf8";
    context.beginPath();
    context.ellipse(puddle.x, puddle.y, puddle.radius, puddle.radius * 0.76, puddle.rot || 0, 0, Math.PI * 2);
    context.fill();
    context.restore();
  }

  // 4. Lifeguard Whistle closing rope zone (prevents final-2 stalling!)
  if (safeRadius !== null && safeRadius < 680) {
    const cx = width / 2;
    const cy = height / 2;
    context.save();
    context.beginPath();
    context.rect(0, 0, width, height);
    context.arc(cx, cy, safeRadius, 0, Math.PI * 2, true);
    context.fillStyle = "rgba(239, 68, 68, 0.18)";
    context.fill("evenodd");

    context.beginPath();
    context.arc(cx, cy, safeRadius, 0, Math.PI * 2);
    context.setLineDash([14, 10]);
    context.strokeStyle = "#ef4444";
    context.lineWidth = 4;
    context.stroke();
    context.setLineDash([]);
    context.restore();
  }

  // 5. Big-Headed Arcade Crowd Characters (ALL identical outfit so players blend right in!)
  const sortedChars = [...characters].sort((a, b) => a.y - b.y);
  /** @type {RenderableCharacter | null} */
  let highlightedCharacter = null;
  for (const character of sortedChars) {
    if (!character.alive) continue;
    const isHighlighted = Boolean(
      highlightCharacterId && character.id === highlightCharacterId
    );
    if (isHighlighted) {
      highlightedCharacter = character;
    }

    drawArcadeCharacter(context, character, { isHighlighted, time });
  }

  // 5b. PHONE ONLY: Private drag-to-aim trajectory & splash landing preview (never shown on TV!)
  if (isMiniMap && highlightedCharacter && aimPreviewAngle !== null) {
    const range = aimPreviewMega ? CONFIG.megaBalloonRange : CONFIG.balloonRange;
    const splashRadius = aimPreviewMega
      ? CONFIG.megaBalloonSplashRadius
      : CONFIG.balloonSplashRadius;
    const startX = highlightedCharacter.x + Math.cos(aimPreviewAngle) * 18;
    const startY = highlightedCharacter.y + Math.sin(aimPreviewAngle) * 18;
    const endX = Math.max(
      24,
      Math.min(width - 24, startX + Math.cos(aimPreviewAngle) * range)
    );
    const endY = Math.max(
      24,
      Math.min(height - 24, startY + Math.sin(aimPreviewAngle) * range)
    );

    context.save();
    context.beginPath();
    context.moveTo(startX, startY);
    context.lineTo(endX, endY);
    context.setLineDash([12, 10]);
    context.strokeStyle = "rgba(15, 23, 42, 0.55)";
    context.lineWidth = 8;
    context.stroke();
    context.strokeStyle = aimPreviewMega ? "#fb923c" : "#fde047";
    context.lineWidth = 4;
    context.stroke();
    context.setLineDash([]);

    context.beginPath();
    context.arc(endX, endY, splashRadius, 0, Math.PI * 2);
    context.fillStyle = aimPreviewMega
      ? "rgba(249, 115, 22, 0.24)"
      : "rgba(56, 189, 248, 0.24)";
    context.fill();
    context.strokeStyle = aimPreviewMega ? "#f97316" : "#38bdf8";
    context.lineWidth = 3.5;
    context.stroke();
    context.restore();
  }

  // 6. Striped Beach Umbrellas (drawn ABOVE characters so you can peek underneath; blow away after 30s!)
  if (umbrellaBlowProgress < 1) {
    const blowEase = umbrellaBlowProgress * umbrellaBlowProgress;
    if (umbrellaBlowProgress > 0) {
      // Breezy white wind streaks sweeping across the deck
      context.save();
      context.strokeStyle = `rgba(255, 255, 255, ${(1 - umbrellaBlowProgress) * 0.55})`;
      context.lineWidth = 3.5;
      context.lineCap = "round";
      for (let i = 0; i < 6; i++) {
        const streakX = ((i * 210 + umbrellaBlowProgress * 950) % (width + 200)) - 100;
        const streakY = 95 + i * 105 - umbrellaBlowProgress * 140;
        context.beginPath();
        context.moveTo(streakX, streakY);
        context.lineTo(streakX + 110, streakY - 38);
        context.stroke();
      }
      context.restore();
    }

    for (const obstacle of map.obstacles) {
      if (obstacle.kind !== "umbrella") continue;
      const driftX = blowEase * 820;
      const driftY = -blowEase * 340;
      const spin = blowEase * 7.5;

      context.save();
      context.globalAlpha = Math.max(0, 1 - blowEase * 0.9);
      context.translate(obstacle.x + driftX, obstacle.y + driftY);
      context.rotate(spin);

      // Shadow on deck (detaches further as umbrella lifts into the air)
      context.fillStyle = "rgba(15, 23, 42, 0.2)";
      context.beginPath();
      context.arc(7 + blowEase * 40, 8 + blowEase * 55, obstacle.r, 0, Math.PI * 2);
      context.fill();

      // 8 alternating neon beach umbrella wedges
      const wedges = 8;
      for (let i = 0; i < wedges; i++) {
        const a0 = (i / wedges) * Math.PI * 2;
        const a1 = ((i + 1) / wedges) * Math.PI * 2;
        context.beginPath();
        context.moveTo(0, 0);
        context.arc(0, 0, obstacle.r, a0, a1);
        context.closePath();
        context.fillStyle = i % 2 === 0 ? obstacle.colorA : obstacle.colorB;
        context.fill();
      }
      context.beginPath();
      context.arc(0, 0, obstacle.r, 0, Math.PI * 2);
      context.strokeStyle = "#0f172a";
      context.lineWidth = 3;
      context.stroke();

      // Center cap
      context.fillStyle = "#fde047";
      context.beginPath();
      context.arc(0, 0, 6, 0, Math.PI * 2);
      context.fill();
      context.stroke();
      context.restore();
    }
  }

  // 7. Flying Water Balloons (parabolic arc + ground shadow!)
  for (const balloon of balloons) {
    const progress = balloon.distance / balloon.maxDistance;
    const arcHeight = Math.sin(progress * Math.PI) * (balloon.mega ? 54 : 38);

    // Shadow on concrete
    context.fillStyle = "rgba(15, 23, 42, 0.25)";
    context.beginPath();
    context.ellipse(balloon.x, balloon.y + 4, balloon.mega ? 12 : 8, balloon.mega ? 7 : 5, 0, 0, Math.PI * 2);
    context.fill();

    // Balloon body lifted by parabolic arc
    const bx = balloon.x;
    const by = balloon.y - arcHeight;
    const br = balloon.mega ? 13 : 8.5;

    context.save();
    if (balloon.mega) {
      // ON FIRE mega-balloon fiery glow!
      context.fillStyle = "rgba(249, 115, 22, 0.45)";
      context.beginPath();
      context.arc(bx, by, br + 6, 0, Math.PI * 2);
      context.fill();
    }
    context.fillStyle = balloon.mega ? "#fb923c" : "#38bdf8";
    context.strokeStyle = "#0f172a";
    context.lineWidth = 2.5;
    context.beginPath();
    context.arc(bx, by, br, 0, Math.PI * 2);
    context.fill();
    context.stroke();

    // Glossy specular bubble shine
    context.fillStyle = "rgba(255, 255, 255, 0.85)";
    context.beginPath();
    context.arc(bx - br * 0.3, by - br * 0.3, br * 0.28, 0, Math.PI * 2);
    context.fill();
    context.restore();
  }

  // 8. Foaming Splash Bursts
  for (const splash of splashes) {
    const p = splash.age / splash.life;
    const alpha = Math.max(0, 1 - p);
    const radius = 12 + p * splash.radius;
    context.save();
    context.globalAlpha = alpha;
    context.strokeStyle = splash.mega ? "#fb923c" : "#0ea5e9";
    context.lineWidth = 6 * alpha;
    context.beginPath();
    context.arc(splash.x, splash.y, radius, 0, Math.PI * 2);
    context.stroke();

    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + p * 0.5;
      const d = radius * 0.9;
      context.fillStyle = splash.mega ? "#fde047" : "#e0f2fe";
      context.beginPath();
      context.arc(splash.x + Math.cos(a) * d, splash.y + Math.sin(a) * d, Math.max(2, 6 * alpha), 0, Math.PI * 2);
      context.fill();
    }
    context.restore();
  }

  // 9. Arcade On-Map Popups ("BRICK!" over hit NPC, "SPLASH!" over soaked player!)
  if (!isMiniMap) {
    for (const popup of popups) {
      const p = popup.age / popup.life;
      const scale = p < 0.18 ? 0.5 + (p / 0.18) * 0.65 : 1.15 - p * 0.15;
      const alpha = p > 0.7 ? Math.max(0, 1 - (p - 0.7) / 0.3) : 1;
      const riseY = p * 26;

      context.save();
      context.translate(popup.x, popup.y - 26 - riseY);
      context.rotate(popup.tilt || -0.08);
      context.scale(scale, scale);
      context.globalAlpha = alpha;

      context.font = 'italic 900 28px "Arial Black", Impact, system-ui, sans-serif';
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.lineWidth = 7;
      context.strokeStyle = "#0f172a";
      context.strokeText(popup.text, 0, 0);
      context.fillStyle = popup.color || "#fde047";
      context.fillText(popup.text, 0, 0);
      context.restore();
    }
  }

  context.restore();
}

/**
 * @param {CanvasRenderingContext2D} context
 * @param {RenderableCharacter} character
 * @param {{ isHighlighted: boolean, time: number }} options
 */
function drawArcadeCharacter(context, character, { isHighlighted, time }) {
  const { x, y, facing = 0, walkPhase = 0, posing = false, throwAnim = 0 } = character;
  const bounce = posing ? 0 : Math.abs(Math.sin(walkPhase)) * 3.5;

  context.save();
  context.translate(x, y);

  // Public red "FOUL!" spotlight when a player blows their cover by hitting an NPC bot!
  if (character.exposed) {
    const pulse = 0.5 + 0.5 * Math.sin(time * 12);
    context.beginPath();
    context.arc(0, 0, 27 + pulse * 5, 0, Math.PI * 2);
    context.fillStyle = `rgba(239, 68, 68, ${0.22 + pulse * 0.14})`;
    context.fill();
    context.lineWidth = 4.5;
    context.strokeStyle = "#ef4444";
    context.stroke();

    context.font = '900 15px "Arial Black", Impact, system-ui, sans-serif';
    context.textAlign = "center";
    context.lineWidth = 5;
    context.strokeStyle = "#0f172a";
    context.strokeText("FOUL!", 0, -35);
    context.fillStyle = "#fca5a5";
    context.fillText("FOUL!", 0, -35);
  }

  // Private glowing "YOU" ring ONLY on the player's own phone mini-map!
  if (isHighlighted) {
    const pulse = 0.5 + 0.5 * Math.sin(time * 7);
    context.beginPath();
    context.arc(0, 0, 26 + pulse * 5, 0, Math.PI * 2);
    context.fillStyle = "rgba(250, 204, 21, 0.28)";
    context.fill();
    context.lineWidth = 4.5;
    context.strokeStyle = "#fde047";
    context.stroke();

    // Crisp YOU pill right above head on phone
    context.font = '900 16px system-ui, sans-serif';
    context.textAlign = "center";
    context.lineWidth = 5;
    context.strokeStyle = "#0f172a";
    const labelY = character.exposed ? -52 : -34;
    context.strokeText("YOU", 0, labelY);
    context.fillStyle = "#fde047";
    context.fillText("YOU", 0, labelY);
  }

  // Ground shadow
  context.fillStyle = "rgba(15, 23, 42, 0.26)";
  context.beginPath();
  context.ellipse(0, 10, 14, 7, 0, 0, Math.PI * 2);
  context.fill();

  // Compact arcade jersey / swim tank body
  context.fillStyle = "#0ea5e9";
  context.strokeStyle = "#0f172a";
  context.lineWidth = 2.5;
  context.beginPath();
  context.roundRect(-10, -3 - bounce, 20, 14, 5);
  context.fill();
  context.stroke();

  // Horizontal 90s jersey stripe
  context.fillStyle = "#fde047";
  context.fillRect(-8, 2 - bounce, 16, 4);

  // Throwing arm swing (subtle natural visual clue when someone chucks a balloon!)
  if (throwAnim > 0) {
    context.save();
    context.rotate(facing);
    context.fillStyle = "#fdba74";
    context.strokeStyle = "#0f172a";
    context.lineWidth = 2;
    context.beginPath();
    context.roundRect(6, -4, 14, 7, 3);
    context.fill();
    context.stroke();
    context.restore();
  }

  // Oversized Arcade Big Head!
  const headY = -12 - bounce;
  context.fillStyle = "#fdba74";
  context.strokeStyle = "#0f172a";
  context.lineWidth = 2.6;
  context.beginPath();
  context.arc(0, headY, 12.5, 0, Math.PI * 2);
  context.fill();
  context.stroke();

  // Neon 90s visor / sweatband across forehead
  context.fillStyle = "#f97316";
  context.beginPath();
  context.roundRect(-12, headY - 10, 24, 6, 3);
  context.fill();
  context.stroke();

  // Cool dark arcade sunglasses shifted slightly toward facing direction
  const lookX = Math.cos(facing) * 3.5;
  const lookY = Math.sin(facing) * 2;
  context.fillStyle = "#0f172a";
  context.beginPath();
  context.roundRect(-9 + lookX, headY - 3 + lookY, 8, 5.5, 2);
  context.roundRect(1 + lookX, headY - 3 + lookY, 8, 5.5, 2);
  context.fill();

  // Little tropical drink cup when doing the POSE / Act Natural idle!
  if (posing) {
    context.fillStyle = "#ec4899";
    context.strokeStyle = "#0f172a";
    context.lineWidth = 2;
    context.beginPath();
    context.roundRect(10, -8, 7, 10, 2);
    context.fill();
    context.stroke();
    context.strokeStyle = "#fde047";
    context.beginPath();
    context.moveTo(13, -8);
    context.lineTo(16, -15);
    context.stroke();
  }

  context.restore();
}
