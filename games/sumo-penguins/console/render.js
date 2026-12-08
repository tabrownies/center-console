import {
  CONFIG,
  getInitialIceState,
  getNextIceState,
  isPointOnIce,
  predictSlideDistance,
} from "./config.js";

/**
 * @typedef {import("../types.js").AimVector} AimVector
 * @typedef {import("../types.js").DrawArenaOptions} DrawArenaOptions
 * @typedef {import("../types.js").MapId} MapId
 * @typedef {import("../types.js").PublicArenaState} PublicArenaState
 * @typedef {import("../types.js").PublicPenguin} PublicPenguin
 * @typedef {import("../types.js").RenderIceBounds} RenderIceBounds
 */

// Deterministic decorative elements (drifting mini-floes & snowflakes)
const BG_FLOES = [
  { x: 78, y: 92, r: 34, sides: 6, rot: 0.4, speed: 0.35 },
  { x: 816, y: 112, r: 40, sides: 7, rot: 1.1, speed: 0.28 },
  { x: 96, y: 796, r: 42, sides: 6, rot: 2.0, speed: 0.32 },
  { x: 810, y: 810, r: 32, sides: 5, rot: 0.8, speed: 0.4 },
  { x: 455, y: 42, r: 22, sides: 6, rot: 1.7, speed: 0.45 },
];

const SNOWFLAKES = Array.from({ length: 28 }, (_, i) => ({
  x: (i * 173 + 41) % CONFIG.arenaSize,
  y: (i * 257 + 19) % CONFIG.arenaSize,
  r: 2 + (i % 3),
  speedY: 16 + (i % 5) * 6,
  drift: 10 + (i % 4) * 5,
  phase: i * 0.9,
}));

// Deterministic 18-sided slightly faceted iceberg shape for Classic & Donut
const ICE_SIDES = 18;
const ICE_JITTER = Array.from(
  { length: ICE_SIDES },
  (_, i) => 0.97 + 0.045 * Math.sin(i * 2.7 + 0.6)
);

/**
 * @param {CanvasRenderingContext2D} context
 * @param {number} cx
 * @param {number} cy
 * @param {number} radius
 * @param {boolean} [counterclockwise]
 */
function appendFacetedCircleSubpath(
  context,
  cx,
  cy,
  radius,
  counterclockwise = false
) {
  for (let step = 0; step < ICE_SIDES; step++) {
    const i = counterclockwise ? (ICE_SIDES - step) % ICE_SIDES : step;
    const angle = (i / ICE_SIDES) * Math.PI * 2;
    const r = radius * ICE_JITTER[i];
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    if (step === 0) context.moveTo(x, y);
    else context.lineTo(x, y);
  }
  context.closePath();
}

/**
 * @param {CanvasRenderingContext2D} context
 * @param {number} cx
 * @param {number} cy
 * @param {number} outerRadius
 * @param {boolean} [counterclockwise]
 */
function appendStarSubpath(context, cx, cy, outerRadius, counterclockwise = false) {
  const vertices = 16;
  const tipRadius = outerRadius * CONFIG.starTipMultiplier;
  const valleyRadius = outerRadius * CONFIG.starValleyMultiplier;
  for (let step = 0; step < vertices; step++) {
    const i = counterclockwise ? (vertices - step) % vertices : step;
    const angle = (i / vertices) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 === 0 ? tipRadius : valleyRadius;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    if (step === 0) context.moveTo(x, y);
    else context.lineTo(x, y);
  }
  context.closePath();
}

/**
 * @param {CanvasRenderingContext2D} context
 * @param {MapId} mapId
 * @param {number} cx
 * @param {number} cy
 * @param {number} radius
 */
function traceOuterShape(context, mapId, cx, cy, radius) {
  context.beginPath();
  if (mapId === "star") {
    appendStarSubpath(context, cx, cy, radius, false);
  } else {
    appendFacetedCircleSubpath(context, cx, cy, radius, false);
  }
}

/**
 * @param {CanvasRenderingContext2D} context
 * @param {MapId} mapId
 * @param {number} cx
 * @param {number} cy
 * @param {number} outerRadius
 * @param {number} innerHoleRadius
 */
function traceIceSurface(context, mapId, cx, cy, outerRadius, innerHoleRadius) {
  context.beginPath();
  if (mapId === "star") {
    appendStarSubpath(context, cx, cy, outerRadius, false);
  } else {
    appendFacetedCircleSubpath(context, cx, cy, outerRadius, false);
  }
  if (innerHoleRadius > 1) {
    appendFacetedCircleSubpath(context, cx, cy, innerHoleRadius, true);
  }
}

/**
 * @param {CanvasRenderingContext2D} context
 * @param {number} cx
 * @param {number} cy
 * @param {number} r
 * @param {number} sides
 * @param {number} rot
 */
function traceMiniFloe(context, cx, cy, r, sides, rot) {
  context.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = rot + (i / sides) * Math.PI * 2;
    const rr = r * (0.88 + 0.16 * Math.sin(i * 2.1));
    const x = cx + Math.cos(a) * rr;
    const y = cy + Math.sin(a) * rr;
    if (i === 0) context.moveTo(x, y);
    else context.lineTo(x, y);
  }
  context.closePath();
}

/**
 * Toy Arctic renderer: supports Classic, Frosty Donut, and 8-Point Star maps,
 * plus exact dotted glide-distance preview on player phones!
 * @param {CanvasRenderingContext2D} context
 * @param {PublicArenaState} state
 * @param {DrawArenaOptions} [options]
 */
export function drawArena(context, state, options = {}) {
  const {
    ownerPlayerId = null,
    localAims = null,
    touchedPenguinIds = null,
    showAllArrows = false,
    time = 0,
    shakeOffset = { x: 0, y: 0 },
  } = options;

  const size = CONFIG.arenaSize;
  const center = size / 2;
  const mapId = state.mapId ?? "classic";
  const iceRadius = state.iceRadius ?? CONFIG.initialIceRadius;
  const nextIceRadius = state.nextIceRadius ?? iceRadius;
  const innerHoleRadius = state.innerHoleRadius ?? 0;
  const nextInnerHoleRadius = state.nextInnerHoleRadius ?? innerHoleRadius;

  context.save();
  context.translate(shakeOffset.x, shakeOffset.y);

  // 1. Bright toy arctic turquoise ocean
  context.fillStyle = "#0284c7";
  context.fillRect(-20, -20, size + 40, size + 40);

  // Subtle flat water shimmer bands
  context.fillStyle = "#0ea5e9";
  for (let row = 0; row < 6; row++) {
    const y = 70 + row * 150;
    const xShift = Math.sin(time * 0.8 + row) * 28;
    context.beginPath();
    context.roundRect(40 + xShift, y, 220, 12, 999);
    context.roundRect(560 - xShift, y + 65, 250, 12, 999);
    context.fill();
  }

  // 2. Cute drifting decorative mini ice floes in corners
  for (const floe of BG_FLOES) {
    const fx = floe.x + Math.sin(time * floe.speed + floe.rot) * 10;
    const fy = floe.y + Math.cos(time * floe.speed + floe.rot) * 8;
    traceMiniFloe(context, fx, fy + 6, floe.r, floe.sides, floe.rot);
    context.fillStyle = "#38bdf8";
    context.fill();
    traceMiniFloe(context, fx, fy, floe.r, floe.sides, floe.rot);
    context.fillStyle = "#e0f2fe";
    context.fill();
    context.strokeStyle = "#0369a1";
    context.lineWidth = 2.5;
    context.stroke();
  }

  // 3. Animated white sea-foam ripples lapping around the main iceberg
  context.save();
  context.strokeStyle = "#bae6fd";
  context.lineWidth = 3;
  for (let i = 0; i < 3; i++) {
    const wave = (time * 22 + i * 28) % 84;
    context.globalAlpha = Math.max(0, 1 - wave / 84) * 0.52;
    traceOuterShape(context, mapId, center, center + 6, iceRadius + 8 + wave);
    context.stroke();
  }
  context.restore();

  // 4. Breaking / drifting ice chunks from previous shrink
  for (const chunk of state.iceChunks ?? []) {
    context.save();
    context.translate(chunk.x, chunk.y);
    context.rotate(chunk.rot);
    const scale = Math.max(0.05, 1 - chunk.progress);
    context.scale(scale, scale);
    context.globalAlpha = Math.max(0, 1 - chunk.progress);

    traceMiniFloe(context, 0, 5, chunk.size, 5, 0);
    context.fillStyle = "#38bdf8";
    context.fill();

    traceMiniFloe(context, 0, 0, chunk.size, 5, 0);
    context.fillStyle = "#f0f9ff";
    context.fill();
    context.strokeStyle = "#0369a1";
    context.lineWidth = 2.5;
    context.stroke();
    context.restore();
  }

  // 5. Main faceted toy iceberg (3D cyan cliff + snow-white top, with optional Donut hole!)
  context.save();
  // 3D cliff shadow underneath
  traceIceSurface(context, mapId, center, center + 18, iceRadius, innerHoleRadius);
  context.fillStyle = "#38bdf8";
  context.fill("evenodd");
  context.lineWidth = 4;
  context.strokeStyle = "#0c4a6e";
  context.stroke();

  // Snow-white walkable top surface
  traceIceSurface(context, mapId, center, center, iceRadius, innerHoleRadius);
  context.fillStyle = "#f0f9ff";
  context.fill("evenodd");

  // Clip interior details to the walkable iceberg surface
  context.save();
  traceIceSurface(context, mapId, center, center, iceRadius - 1, innerHoleRadius);
  context.clip("evenodd");

  // Flat pale-blue diagonal ice shine bands
  context.fillStyle = "rgba(186, 230, 253, 0.35)";
  context.save();
  context.translate(center, center);
  context.rotate(-0.45);
  context.fillRect(-iceRadius * 1.2, -120, iceRadius * 2.4, 46);
  context.fillRect(-iceRadius * 1.2, 60, iceRadius * 2.4, 26);
  context.restore();

  // Cracking outer danger zone (what breaks off after this turn)
  if (nextIceRadius < iceRadius - 1) {
    context.beginPath();
    if (mapId === "star") {
      appendStarSubpath(context, center, center, iceRadius + 24, false);
      appendStarSubpath(context, center, center, nextIceRadius, true);
    } else {
      context.arc(center, center, iceRadius + 24, 0, Math.PI * 2);
      context.arc(center, center, nextIceRadius, 0, Math.PI * 2, true);
    }
    context.fillStyle = "rgba(244, 63, 94, 0.22)";
    context.fill("evenodd");

    // Jagged fracture crack lines across the outer danger band
    context.strokeStyle = "rgba(190, 18, 60, 0.55)";
    context.lineWidth = 2.5;
    const crackCount = mapId === "star" ? 16 : 12;
    for (let i = 0; i < crackCount; i++) {
      const a =
        mapId === "star"
          ? (i / crackCount) * Math.PI * 2 - Math.PI / 2
          : (i / crackCount) * Math.PI * 2 + 0.2;
      const mult =
        mapId === "star"
          ? i % 2 === 0
            ? CONFIG.starTipMultiplier
            : CONFIG.starValleyMultiplier
          : 1;
      const rIn = nextIceRadius * mult;
      const rOut = iceRadius * mult;
      const rMid = (rIn + rOut) / 2;
      context.beginPath();
      context.moveTo(center + Math.cos(a) * rIn, center + Math.sin(a) * rIn);
      context.lineTo(
        center + Math.cos(a + 0.05) * rMid,
        center + Math.sin(a + 0.05) * rMid
      );
      context.lineTo(
        center + Math.cos(a - 0.04) * rOut,
        center + Math.sin(a - 0.04) * rOut
      );
      context.stroke();
    }

    // Crisp dashed crack line at the safe outer boundary
    context.beginPath();
    if (mapId === "star") {
      appendStarSubpath(context, center, center, nextIceRadius, false);
    } else {
      context.arc(center, center, nextIceRadius, 0, Math.PI * 2);
    }
    context.setLineDash([12, 8]);
    context.strokeStyle = "#e11d48";
    context.lineWidth = 3.5;
    context.stroke();
    context.setLineDash([]);
  }

  // Cracking INNER hole danger zone (for Frosty Donut!)
  if (innerHoleRadius > 1 && nextInnerHoleRadius > innerHoleRadius + 0.5) {
    context.beginPath();
    context.arc(center, center, nextInnerHoleRadius, 0, Math.PI * 2);
    context.arc(center, center, innerHoleRadius, 0, Math.PI * 2, true);
    context.fillStyle = "rgba(244, 63, 94, 0.24)";
    context.fill("evenodd");

    context.beginPath();
    context.arc(center, center, nextInnerHoleRadius, 0, Math.PI * 2);
    context.setLineDash([10, 7]);
    context.strokeStyle = "#e11d48";
    context.lineWidth = 3.5;
    context.stroke();
    context.setLineDash([]);
  }

  // Subtle center snow ring (only on solid-center maps)
  if (innerHoleRadius <= 1) {
    context.beginPath();
    context.arc(
      center,
      center,
      Math.min(44, nextIceRadius * 0.34),
      0,
      Math.PI * 2
    );
    context.strokeStyle = "rgba(56, 189, 248, 0.35)";
    context.lineWidth = 2.5;
    context.stroke();
  }
  context.restore();

  // Crisp iceberg outline
  traceIceSurface(context, mapId, center, center, iceRadius, innerHoleRadius);
  context.lineWidth = 4;
  context.strokeStyle = "#0369a1";
  context.stroke();

  // For Frosty Donut: draw deep arctic water + inner cliff edge + ripples inside the hole
  if (innerHoleRadius > 1) {
    context.save();
    context.beginPath();
    appendFacetedCircleSubpath(context, center, center, innerHoleRadius - 1, false);
    context.clip();

    context.fillStyle = "#0369a1";
    context.fillRect(
      center - innerHoleRadius - 4,
      center - innerHoleRadius - 4,
      (innerHoleRadius + 4) * 2,
      (innerHoleRadius + 4) * 2
    );

    // 3D inner ice cliff visible along the top curve of the hole
    context.beginPath();
    appendFacetedCircleSubpath(context, center, center + 16, innerHoleRadius, false);
    context.strokeStyle = "#38bdf8";
    context.lineWidth = 18;
    context.stroke();

    // Gentle inward sea-foam ring inside the donut hole
    const holeWave = (time * 16) % Math.max(24, innerHoleRadius * 0.75);
    context.beginPath();
    context.arc(
      center,
      center + 4,
      Math.max(6, innerHoleRadius - 10 - holeWave),
      0,
      Math.PI * 2
    );
    context.strokeStyle = `rgba(186, 230, 253, ${Math.max(0, 1 - holeWave / (innerHoleRadius * 0.75)) * 0.45})`;
    context.lineWidth = 2.5;
    context.stroke();
    context.restore();

    // Clean rim stroke around the center hole
    context.beginPath();
    appendFacetedCircleSubpath(context, center, center, innerHoleRadius, false);
    context.lineWidth = 4;
    context.strokeStyle = "#0c4a6e";
    context.stroke();
  }
  context.restore();

  // 6. Snow dust puffs left by sliding penguins
  for (const puff of state.snowPuffs ?? []) {
    context.save();
    const alpha = Math.max(0, 1 - puff.progress) * 0.85;
    const r = 4 + puff.progress * 10;
    context.fillStyle = `rgba(255, 255, 255, ${alpha})`;
    context.beginPath();
    context.arc(puff.x, puff.y, r, 0, Math.PI * 2);
    context.fill();
    context.restore();
  }

  // 7. Water splashes
  for (const splash of state.splashes ?? []) {
    context.save();
    const alpha = Math.max(0, 1 - splash.progress);
    const radius = 14 + splash.progress * 56;
    context.beginPath();
    context.arc(splash.x, splash.y, radius, 0, Math.PI * 2);
    context.strokeStyle = `rgba(255, 255, 255, ${alpha})`;
    context.lineWidth = 6 * alpha;
    context.stroke();

    for (let d = 0; d < 6; d++) {
      const a = (d / 6) * Math.PI * 2 + 0.4;
      const dist = 10 + splash.progress * 48;
      context.fillStyle = `rgba(224, 242, 254, ${alpha})`;
      context.beginPath();
      context.arc(
        splash.x + Math.cos(a) * dist,
        splash.y + Math.sin(a) * dist,
        Math.max(1, 5 * alpha),
        0,
        Math.PI * 2
      );
      context.fill();
    }
    context.restore();
  }

  // 8. Slingshot aim arrows & exact dotted glide-distance preview (on player's phone!)
  for (const penguin of state.penguins ?? []) {
    if (!penguin.alive) continue;
    let aim = null;
    let isLocalPreview = false;
    if (localAims && penguin.playerId === ownerPlayerId) {
      aim = localAims.get(penguin.id) ?? null;
      isLocalPreview = true;
    } else if (
      showAllArrows &&
      penguin.aim &&
      penguin.aim.power > CONFIG.minLaunchPower
    ) {
      aim = penguin.aim;
    }
    if (aim && aim.power > CONFIG.minLaunchPower) {
      if (isLocalPreview) {
        drawGlidePreview(context, penguin, aim, {
          mapId,
          iceRadius,
          nextIceRadius,
          innerHoleRadius,
          nextInnerHoleRadius,
        });
      }
      drawAimArrow(context, penguin.x, penguin.y, aim.dx, aim.dy, aim.power);
    }
  }

  // 9. Toy penguins wearing colored pom-pom beanies
  const isControllerView = Boolean(ownerPlayerId);
  const isAimingView = Boolean(localAims);
  for (const penguin of state.penguins ?? []) {
    if (!penguin.alive && (penguin.fallProgress ?? 1) >= 1) continue;
    const isMine = isControllerView && penguin.playerId === ownerPlayerId;
    const scale = penguin.alive
      ? 1
      : Math.max(0.05, 1 - (penguin.fallProgress ?? 0));
    const dimmed = isAimingView && !isMine && penguin.alive;
    const showYouIndicator =
      isMine && penguin.alive && !(touchedPenguinIds?.has(penguin.id));
    drawToyPenguin(context, penguin, {
      showYouIndicator,
      dimmed,
      scale,
      time,
    });
  }

  // 10. Cartoon impact stars on collisions ("BONK!")
  for (const bonk of state.bonks ?? []) {
    drawImpactStar(context, bonk.x, bonk.y, bonk.progress);
  }

  // 11. Gentle drifting snowflakes across the top
  context.save();
  context.fillStyle = "rgba(255, 255, 255, 0.55)";
  for (const flake of SNOWFLAKES) {
    const x =
      (flake.x + Math.sin(time * 1.1 + flake.phase) * flake.drift + size) %
      size;
    const y = (flake.y + time * flake.speedY) % size;
    context.beginPath();
    context.arc(x, y, flake.r, 0, Math.PI * 2);
    context.fill();
  }
  context.restore();

  context.restore();
}

/**
 * Draws the exact unobstructed glide path + color-coded landing marker on the player's phone:
 * - Green = stops safely inside next turn's ice
 * - Amber = stops in the red cracking zone
 * - Red = slides off into the ocean!
 * @param {CanvasRenderingContext2D} context
 * @param {PublicPenguin} penguin
 * @param {AimVector} aim
 * @param {RenderIceBounds} iceState
 */
function drawGlidePreview(context, penguin, aim, iceState) {
  const slideDist = predictSlideDistance(aim.power);
  if (slideDist < 4) return;

  const angle = Math.atan2(aim.dy, aim.dx);
  const ux = Math.cos(angle);
  const uy = Math.sin(angle);

  // Sample along the path so we catch crossing the Donut center hole too!
  const samples = Math.max(6, Math.ceil(slideDist / 14));
  let splashesAlongPath = false;
  let splashDistance = slideDist;
  for (let i = 1; i <= samples; i++) {
    const d = (slideDist * i) / samples;
    const px = penguin.x + ux * d;
    const py = penguin.y + uy * d;
    if (
      !isPointOnIce(
        px,
        py,
        iceState.mapId,
        iceState.iceRadius,
        iceState.innerHoleRadius
      )
    ) {
      splashesAlongPath = true;
      splashDistance = d;
      break;
    }
  }

  const endX = penguin.x + ux * splashDistance;
  const endY = penguin.y + uy * splashDistance;
  const safeNextTurn =
    !splashesAlongPath &&
    isPointOnIce(
      endX,
      endY,
      iceState.mapId,
      iceState.nextIceRadius,
      iceState.nextInnerHoleRadius
    );

  const previewColor = splashesAlongPath
    ? "#ef4444"
    : safeNextTurn
      ? "#16a34a"
      : "#f59e0b";

  context.save();
  context.strokeStyle = previewColor;
  context.lineWidth = 4;
  context.lineCap = "round";
  context.setLineDash([7, 10]);
  context.beginPath();
  context.moveTo(penguin.x, penguin.y);
  context.lineTo(endX, endY);
  context.stroke();
  context.setLineDash([]);

  // Target landing ring (or X if splashing!)
  if (splashesAlongPath) {
    context.lineWidth = 4.5;
    context.beginPath();
    context.moveTo(endX - 11, endY - 11);
    context.lineTo(endX + 11, endY + 11);
    context.moveTo(endX + 11, endY - 11);
    context.lineTo(endX - 11, endY + 11);
    context.stroke();
  } else {
    context.beginPath();
    context.arc(endX, endY, CONFIG.penguinRadius * 0.82, 0, Math.PI * 2);
    context.fillStyle = `${previewColor}28`;
    context.fill();
    context.lineWidth = 3;
    context.setLineDash([6, 5]);
    context.stroke();
    context.setLineDash([]);
  }
  context.restore();
}

/**
 * @param {CanvasRenderingContext2D} context
 * @param {number} x
 * @param {number} y
 * @param {number} dx
 * @param {number} dy
 * @param {number} power
 */
function drawAimArrow(context, x, y, dx, dy, power) {
  const length = 28 + power * 115;
  const angle = Math.atan2(dy, dx);
  const endX = x + Math.cos(angle) * length;
  const endY = y + Math.sin(angle) * length;

  context.save();
  context.strokeStyle = "#ffffff";
  context.lineWidth = 10;
  context.lineCap = "round";
  context.beginPath();
  context.moveTo(x, y);
  context.lineTo(endX, endY);
  context.stroke();

  context.strokeStyle = "#0f172a";
  context.lineWidth = 6;
  context.beginPath();
  context.moveTo(x, y);
  context.lineTo(endX, endY);
  context.stroke();

  const headSize = 16;
  context.fillStyle = "#0f172a";
  context.strokeStyle = "#ffffff";
  context.lineWidth = 2.5;
  context.beginPath();
  context.moveTo(endX + Math.cos(angle) * 8, endY + Math.sin(angle) * 8);
  context.lineTo(
    endX - Math.cos(angle - 0.55) * headSize,
    endY - Math.sin(angle - 0.55) * headSize
  );
  context.lineTo(
    endX - Math.cos(angle + 0.55) * headSize,
    endY - Math.sin(angle + 0.55) * headSize
  );
  context.closePath();
  context.fill();
  context.stroke();
  context.restore();
}

/**
 * @param {CanvasRenderingContext2D} context
 * @param {PublicPenguin} penguin
 * @param {{ showYouIndicator: boolean, dimmed: boolean, scale: number, time: number }} options
 */
function drawToyPenguin(
  context,
  penguin,
  { showYouIndicator, dimmed, scale, time }
) {
  const r = CONFIG.penguinRadius;

  context.save();
  context.translate(penguin.x, penguin.y);
  context.scale(scale, scale);
  if (dimmed) {
    context.globalAlpha = 0.58;
  }

  if (showYouIndicator) {
    const pulse = 0.5 + 0.5 * Math.sin(time * 6);
    const ringR = r + 11 + pulse * 4;

    context.beginPath();
    context.arc(0, 0, ringR, 0, Math.PI * 2);
    context.fillStyle = `${penguin.color}33`;
    context.fill();

    context.beginPath();
    context.arc(0, 0, ringR, 0, Math.PI * 2);
    context.strokeStyle = "#0f172a";
    context.lineWidth = 7;
    context.stroke();

    context.beginPath();
    context.arc(0, 0, ringR, 0, Math.PI * 2);
    context.strokeStyle = penguin.color;
    context.lineWidth = 3.5;
    context.stroke();
  }

  // Soft snow shadow
  context.beginPath();
  context.arc(0, 5, r, 0, Math.PI * 2);
  context.fillStyle = "rgba(12, 74, 110, 0.25)";
  context.fill();

  context.rotate(penguin.angle ?? 0);

  // Cute orange feet
  context.fillStyle = "#fb923c";
  context.strokeStyle = "#0f172a";
  context.lineWidth = 2.5;
  context.beginPath();
  context.ellipse(-r + 4, -8, 6, 4.5, 0.2, 0, Math.PI * 2);
  context.ellipse(-r + 4, 8, 6, 4.5, -0.2, 0, Math.PI * 2);
  context.fill();
  context.stroke();

  // Chunky flippers
  context.fillStyle = "#1e293b";
  context.strokeStyle = "#0f172a";
  context.lineWidth = 2.5;
  context.beginPath();
  context.ellipse(1, -r + 1, 11, 5.5, -0.25, 0, Math.PI * 2);
  context.fill();
  context.stroke();
  context.beginPath();
  context.ellipse(1, r - 1, 11, 5.5, 0.25, 0, Math.PI * 2);
  context.fill();
  context.stroke();

  // Plump penguin body
  context.beginPath();
  context.arc(0, 0, r, 0, Math.PI * 2);
  context.fillStyle = "#1e293b";
  context.fill();
  context.lineWidth = 3.5;
  context.strokeStyle = "#0f172a";
  context.stroke();

  // Player-colored scarf ring
  context.beginPath();
  context.arc(0, 0, r - 2.5, 0, Math.PI * 2);
  context.strokeStyle = penguin.color;
  context.lineWidth = 5;
  context.stroke();

  // Round orange beak
  context.fillStyle = "#fb923c";
  context.strokeStyle = "#0f172a";
  context.lineWidth = 2.5;
  context.beginPath();
  context.moveTo(r - 4, -7);
  context.quadraticCurveTo(r + 13, 0, r - 4, 7);
  context.closePath();
  context.fill();
  context.stroke();

  // Bright white face patch
  context.beginPath();
  context.arc(6, 0, r * 0.5, 0, Math.PI * 2);
  context.fillStyle = "#ffffff";
  context.fill();

  // Rosy pink cheeks
  context.fillStyle = "#fda4af";
  context.beginPath();
  context.arc(10, -9, 3, 0, Math.PI * 2);
  context.arc(10, 9, 3, 0, Math.PI * 2);
  context.fill();

  // Expressive eyes
  context.fillStyle = "#0f172a";
  context.beginPath();
  context.arc(11.5, -5, 2.8, 0, Math.PI * 2);
  context.arc(11.5, 5, 2.8, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = "#ffffff";
  context.beginPath();
  context.arc(12.4, -5.8, 1, 0, Math.PI * 2);
  context.arc(12.4, 4.2, 1, 0, Math.PI * 2);
  context.fill();

  // Knit beanie + fluffy white pom-pom
  context.beginPath();
  context.arc(-3, 0, r * 0.56, 0, Math.PI * 2);
  context.fillStyle = penguin.color;
  context.fill();
  context.lineWidth = 2.5;
  context.strokeStyle = "#0f172a";
  context.stroke();

  context.beginPath();
  context.arc(-8, 0, 5.5, 0, Math.PI * 2);
  context.fillStyle = "#ffffff";
  context.fill();
  context.lineWidth = 2;
  context.strokeStyle = "#0f172a";
  context.stroke();

  context.restore();

  if (showYouIndicator) {
    const bob = Math.sin(time * 5.5) * 3;
    const tagY = penguin.y - r - 28 + bob;
    const label = "YOU";

    context.save();
    context.font = "900 15px system-ui, sans-serif";
    const textW = context.measureText(label).width;
    const boxW = textW + 16;
    const boxH = 24;

    context.fillStyle = "#0f172a";
    context.beginPath();
    context.moveTo(penguin.x - 7, tagY + boxH / 2 - 2);
    context.lineTo(penguin.x + 7, tagY + boxH / 2 - 2);
    context.lineTo(penguin.x, tagY + boxH / 2 + 7);
    context.closePath();
    context.fill();

    context.fillStyle = penguin.color;
    context.strokeStyle = "#0f172a";
    context.lineWidth = 3;
    context.beginPath();
    context.roundRect(
      penguin.x - boxW / 2,
      tagY - boxH / 2,
      boxW,
      boxH,
      999
    );
    context.fill();
    context.stroke();

    context.fillStyle = "#ffffff";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(label, penguin.x, tagY + 0.5);
    context.restore();
  }
}

/**
 * @param {CanvasRenderingContext2D} context
 * @param {number} x
 * @param {number} y
 * @param {number} progress
 */
function drawImpactStar(context, x, y, progress) {
  const alpha = Math.max(0, 1 - progress);
  const outerR = 10 + progress * 24;
  const innerR = outerR * 0.45;
  const points = 6;

  context.save();
  context.translate(x, y);
  context.rotate(progress * 1.4);
  context.globalAlpha = alpha;
  context.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = (i / (points * 2)) * Math.PI * 2;
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    if (i === 0) context.moveTo(px, py);
    else context.lineTo(px, py);
  }
  context.closePath();
  context.fillStyle = "#fde047";
  context.fill();
  context.strokeStyle = "#0f172a";
  context.lineWidth = 2.5;
  context.stroke();
  context.restore();
}

/**
 * Draws a clean miniature preview of any SUMO Penguins map onto a lobby thumbnail canvas.
 * @param {HTMLCanvasElement} canvas
 * @param {MapId} mapId
 */
export function drawMapPreview(canvas, mapId) {
  const context = canvas.getContext("2d");
  if (!context) return;
  const scale = canvas.width / CONFIG.arenaSize;
  const { iceRadius, innerHoleRadius } = getInitialIceState(mapId);
  const { nextIceRadius, nextInnerHoleRadius } = getNextIceState(
    mapId,
    iceRadius,
    innerHoleRadius
  );
  context.save();
  context.scale(scale, scale);
  drawArena(context, {
    mapId,
    iceRadius,
    nextIceRadius,
    innerHoleRadius,
    nextInnerHoleRadius,
    penguins: [],
    splashes: [],
    bonks: [],
    snowPuffs: [],
    iceChunks: [],
  });
  context.restore();
}
