import { CONFIG, POWER_UPS } from "./config.js";

/**
 * @typedef {import("../types.js").MapGridSource} MapGridSource
 * @typedef {import("../types.js").MapTile} MapTile
 * @typedef {import("../types.js").ParsedMap} ParsedMap
 * @typedef {import("../types.js").PlayerTank} PlayerTank
 * @typedef {import("../types.js").Point} Point
 * @typedef {import("../types.js").TabletopRenderState} TabletopRenderState
 */

/**
 * @param {CanvasRenderingContext2D} context
 * @param {number} x
 * @param {number} y
 * @param {number} [scale]
 * @param {number} [glowPulse]
 */
function drawMysteryCrate(context, x, y, scale = 1, glowPulse = 0) {
  context.save();
  context.translate(x, y);
  context.scale(scale, scale);

  if (glowPulse > 0) {
    context.beginPath();
    context.arc(0, 0, 18 + glowPulse * 4, 0, Math.PI * 2);
    context.fillStyle = `rgba(253, 224, 71, ${0.18 + glowPulse * 0.16})`;
    context.fill();
  }

  // Wooden supply crate body
  const half = 13;
  context.fillStyle = "#d97706";
  context.strokeStyle = "#5c3918";
  context.lineWidth = 2.5;
  context.beginPath();
  context.roundRect(-half, -half, half * 2, half * 2, 4);
  context.fill();
  context.stroke();

  // Inner lighter panel
  context.fillStyle = "#f59e0b";
  context.fillRect(-half + 3, -half + 3, (half - 3) * 2, (half - 3) * 2);

  // Diagonal slat trim
  context.strokeStyle = "rgba(92, 57, 24, 0.35)";
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(-half + 3, half - 3);
  context.lineTo(half - 3, -half + 3);
  context.stroke();

  // Corner rivets
  context.fillStyle = "#5c3918";
  for (const [rx, ry] of [
    [-half + 4, -half + 4],
    [half - 4, -half + 4],
    [-half + 4, half - 4],
    [half - 4, half - 4],
  ]) {
    context.beginPath();
    context.arc(rx, ry, 1.5, 0, Math.PI * 2);
    context.fill();
  }

  // Bold mystery '?' mark
  context.font = '900 18px "Arial Black", Impact, system-ui, sans-serif';
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.lineWidth = 4;
  context.strokeStyle = "#1c1917";
  context.strokeText("?", 0, 1);
  context.fillStyle = "#fef9c3";
  context.fillText("?", 0, 1);

  context.restore();
}

/** @type {Map<string, HTMLCanvasElement>} */
const floorCache = new Map();

/**
 * @param {number} width
 * @param {number} height
 * @returns {HTMLCanvasElement}
 */
function getFloorCanvas(width, height) {
  const key = `${width}x${height}`;
  const cached = floorCache.get(key);
  if (cached) return cached;

  const offscreen = document.createElement("canvas");
  offscreen.width = width;
  offscreen.height = height;
  const offContext = offscreen.getContext("2d");
  if (!offContext) return offscreen;

  // Warm birchwood tabletop floor with subtle wood planks
  offContext.fillStyle = "#e8cfa6";
  offContext.fillRect(0, 0, width, height);

  const plankHeight = 68;
  offContext.strokeStyle = "rgba(138, 97, 50, 0.16)";
  offContext.lineWidth = 1.5;
  for (let y = 0; y < height; y += plankHeight) {
    offContext.fillStyle =
      Math.floor(y / plankHeight) % 2 === 0
        ? "rgba(255, 245, 224, 0.25)"
        : "rgba(180, 130, 74, 0.08)";
    offContext.fillRect(0, y, width, plankHeight);
    offContext.beginPath();
    offContext.moveTo(0, y);
    offContext.lineTo(width, y);
    offContext.stroke();
  }

  // Subtle tile alignment dots
  offContext.fillStyle = "rgba(120, 82, 42, 0.12)";
  for (let x = CONFIG.tileSize; x < width; x += CONFIG.tileSize) {
    for (let y = CONFIG.tileSize; y < height; y += CONFIG.tileSize) {
      offContext.fillRect(x - 1, y - 1, 2, 2);
    }
  }

  floorCache.set(key, offscreen);
  return offscreen;
}

/**
 * @param {ParsedMap} map
 * @param {number} x
 * @param {number} y
 * @returns {MapTile | null}
 */
function tileAt(map, x, y) {
  const col = Math.floor(x / CONFIG.tileSize);
  const row = Math.floor(y / CONFIG.tileSize);
  if (row < 0 || row >= map.rows || col < 0 || col >= map.cols) return null;
  const tile = map.tileGrid[row][col];
  return tile && tile.alive ? tile : null;
}

/**
 * Traces an aim ray from muzzle up to maxLen, plus one short ricochet preview.
 * @param {ParsedMap} map
 * @param {number} startX
 * @param {number} startY
 * @param {number} angle
 * @param {number} [maxLen]
 * @param {number} [bounceLen]
 * @returns {{ primary: Point[], bounce: Point[] | null }}
 */
function traceAimSightline(map, startX, startY, angle, maxLen = 290, bounceLen = 95) {
  let x = startX;
  let y = startY;
  let vx = Math.cos(angle);
  let vy = Math.sin(angle);
  const step = 6;
  /** @type {Point[]} */
  const primary = [{ x, y }];
  let bounced = false;
  /** @type {Point[] | null} */
  let bouncePoints = null;

  const maxSteps = Math.ceil(maxLen / step);
  for (let i = 0; i < maxSteps; i++) {
    const nx = x + vx * step;
    const ny = y + vy * step;
    const hitX = tileAt(map, nx, y);
    const hitY = tileAt(map, x, ny);
    if (hitX || hitY) {
      primary.push({ x, y });
      if (hitX) vx = -vx;
      if (hitY) vy = -vy;
      bounced = true;
      break;
    }
    x = nx;
    y = ny;
  }
  if (!bounced) {
    primary.push({ x, y });
    return { primary, bounce: null };
  }

  bouncePoints = [{ x, y }];
  const bounceSteps = Math.ceil(bounceLen / step);
  for (let i = 0; i < bounceSteps; i++) {
    const nx = x + vx * step;
    const ny = y + vy * step;
    if (tileAt(map, nx, y) || tileAt(map, x, ny)) {
      break;
    }
    x = nx;
    y = ny;
  }
  bouncePoints.push({ x, y });
  return { primary, bounce: bouncePoints };
}

/**
 * @param {CanvasRenderingContext2D} context
 * @param {ParsedMap} map
 * @param {PlayerTank} tank
 */
function drawActiveAimBeam(context, map, tank) {
  const muzzleDist = CONFIG.tankRadius + 10;
  const offsets =
    tank.powerUp?.type === "triple"
      ? [0, -CONFIG.tripleShotSpreadRadians, CONFIG.tripleShotSpreadRadians]
      : [0];

  context.save();
  context.lineCap = "round";
  for (const offset of offsets) {
    const angle = tank.turretAngle + offset;
    const sx = tank.x + Math.cos(angle) * muzzleDist;
    const sy = tank.y + Math.sin(angle) * muzzleDist;
    if (tileAt(map, sx, sy)) continue;

    const ray = traceAimSightline(map, sx, sy, angle, offset === 0 ? 290 : 210, offset === 0 ? 95 : 55);
    const [p0, p1] = ray.primary;

    // Outer translucent aim corridor
    context.strokeStyle = tank.color.light;
    context.globalAlpha = offset === 0 ? 0.34 : 0.22;
    context.lineWidth = offset === 0 ? 11 : 7;
    context.beginPath();
    context.moveTo(p0.x, p0.y);
    context.lineTo(p1.x, p1.y);
    context.stroke();

    // Crisp white inner laser
    context.strokeStyle = "#ffffff";
    context.globalAlpha = offset === 0 ? 0.85 : 0.6;
    context.lineWidth = offset === 0 ? 2.6 : 1.8;
    context.beginPath();
    context.moveTo(p0.x, p0.y);
    context.lineTo(p1.x, p1.y);
    context.stroke();

    // Wall impact / tip dot
    context.fillStyle = "#fef08a";
    context.globalAlpha = offset === 0 ? 0.92 : 0.65;
    context.beginPath();
    context.arc(p1.x, p1.y, offset === 0 ? 4.2 : 3, 0, Math.PI * 2);
    context.fill();

    // Short dashed ricochet bounce preview!
    if (ray.bounce) {
      const [b0, b1] = ray.bounce;
      context.strokeStyle = "#fef08a";
      context.globalAlpha = offset === 0 ? 0.68 : 0.42;
      context.lineWidth = offset === 0 ? 2.4 : 1.6;
      context.setLineDash([6, 6]);
      context.beginPath();
      context.moveTo(b0.x, b0.y);
      context.lineTo(b1.x, b1.y);
      context.stroke();
      context.setLineDash([]);
    }
  }
  context.restore();
}

/**
 * Toy Woodblock Tabletop renderer with comic-book "POW!" & "BOOM!" explosions.
 * @param {CanvasRenderingContext2D} context
 * @param {TabletopRenderState} state
 */
export function drawTabletop(context, state) {
  const { map, tanks, shells, mines, crates = [], tracks, puffs, bursts, shake } = state;
  const width = map.width;
  const height = map.height;

  if (context.canvas.width !== width || context.canvas.height !== height) {
    context.canvas.width = width;
    context.canvas.height = height;
  }

  context.save();
  if (shake > 0.1) {
    const sx = (Math.random() - 0.5) * shake * 2;
    const sy = (Math.random() - 0.5) * shake * 2;
    context.translate(sx, sy);
  }

  // 1. Cached warm birchwood tabletop floor with wood planks & alignment dots
  context.drawImage(getFloorCanvas(width, height), 0, 0);

  // 2. Tank tread tracks (fading impressions on the tabletop)
  for (const track of tracks) {
    context.save();
    context.translate(track.x, track.y);
    context.rotate(track.angle);
    context.fillStyle = `rgba(92, 62, 34, ${track.alpha * 0.28})`;
    context.fillRect(-3, -12, 6, 4);
    context.fillRect(-3, 8, 6, 4);
    context.restore();
  }

  // 3. Soft drop shadows for wood & cork blocks
  context.fillStyle = "rgba(58, 36, 16, 0.24)";
  for (const tile of map.tiles) {
    if (!tile.alive) continue;
    context.fillRect(tile.x + 5, tile.y + 6, tile.size, tile.size);
  }

  // 4. Beveled wood blocks & cracked cork blocks
  for (const tile of map.tiles) {
    if (!tile.alive) continue;
    const { x, y, size } = tile;

    if (tile.kind === "wood") {
      // Base timber
      context.fillStyle = "#c08a52";
      context.fillRect(x, y, size, size);
      // Top-left bevel highlight
      context.fillStyle = "#dba870";
      context.fillRect(x, y, size, 5);
      context.fillRect(x, y, 5, size);
      // Bottom-right bevel shade
      context.fillStyle = "#8c5b2b";
      context.fillRect(x, y + size - 5, size, 5);
      context.fillRect(x + size - 5, y, 5, size);
      // Crisp wooden outline
      context.strokeStyle = "#6e441e";
      context.lineWidth = 1.5;
      context.strokeRect(x + 0.5, y + 0.5, size - 1, size - 1);
    } else {
      // Cracked destructible cork block
      context.fillStyle = "#a67546";
      context.fillRect(x, y, size, size);
      context.fillStyle = "#c29263";
      context.fillRect(x + 2, y + 2, size - 4, size - 4);
      // Cork speckles + X cracks
      context.strokeStyle = "#5c3918";
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(x + 6, y + 7);
      context.lineTo(x + 17, y + 18);
      context.lineTo(x + 12, y + 31);
      context.moveTo(x + 33, y + 10);
      context.lineTo(x + 23, y + 21);
      context.lineTo(x + 31, y + 33);
      context.stroke();
      context.strokeStyle = "#5c3918";
      context.lineWidth = 1.5;
      context.strokeRect(x + 0.5, y + 0.5, size - 1, size - 1);
    }
  }

  // 5. Landmines / Bombs
  for (const mine of mines) {
    const pulseRate = mine.fuseRemaining < 2.0 ? 18 : 6;
    const blinkOn = Math.sin(mine.age * pulseRate) > 0;

    context.save();
    context.translate(mine.x, mine.y);

    // Subtle blast warning ring right before explosion
    if (mine.fuseRemaining < 1.5) {
      context.beginPath();
      context.arc(0, 0, CONFIG.mineBlastRadius, 0, Math.PI * 2);
      context.strokeStyle = "rgba(239, 68, 68, 0.35)";
      context.setLineDash([6, 6]);
      context.lineWidth = 2;
      context.stroke();
      context.setLineDash([]);
    }

    // Shadow
    context.fillStyle = "rgba(0, 0, 0, 0.25)";
    context.beginPath();
    context.arc(2, 3, 11, 0, Math.PI * 2);
    context.fill();

    // Mine body
    context.fillStyle = blinkOn && mine.armed ? "#dc2626" : "#374151";
    context.strokeStyle = "#111827";
    context.lineWidth = 2.5;
    context.beginPath();
    context.arc(0, 0, 10, 0, Math.PI * 2);
    context.fill();
    context.stroke();

    // Center blinking LED
    context.fillStyle = blinkOn ? "#fef08a" : "#ef4444";
    context.beginPath();
    context.arc(0, 0, 4, 0, Math.PI * 2);
    context.fill();
    context.restore();
  }

  // 5b. Landed Mystery Power-Up Crates
  for (const crate of crates) {
    if (!crate.landed || crate.destroyed) continue;
    const pulse = 0.5 + 0.5 * Math.sin(crate.age * 5);

    // Ground drop shadow
    context.fillStyle = "rgba(40, 24, 10, 0.28)";
    context.beginPath();
    context.roundRect(crate.x - 11, crate.y - 10, 26, 26, 4);
    context.fill();

    drawMysteryCrate(context, crate.x, crate.y, 1, pulse);
  }

  // 6. Toy Tanks (Players & Campaign Enemy Tanks)
  for (const tank of tanks) {
    if (!tank.alive) continue;

    // White Invisible Ninja tanks stay ghostly until they fire!
    const stealthAlpha =
      tank.isEnemy && tank.invisible && !(tank.revealTimer > 0) ? 0.08 : 1;

    // Active Power-Up draining radial timer ring around tank
    if (tank.powerUp) {
      const powerMeta = POWER_UPS[tank.powerUp.type];
      if (powerMeta) {
        const fraction = Math.max(
          0,
          Math.min(1, tank.powerUp.remaining / CONFIG.powerUpDurationSeconds)
        );
        const lowTimeBlink =
          tank.powerUp.remaining > 3 || Math.floor(tank.powerUp.remaining * 8) % 2 === 0;
        if (lowTimeBlink) {
          context.save();
          context.beginPath();
          context.arc(tank.x, tank.y, 23, 0, Math.PI * 2);
          context.strokeStyle = "rgba(28, 25, 23, 0.35)";
          context.lineWidth = 4.5;
          context.stroke();

          context.beginPath();
          context.arc(
            tank.x,
            tank.y,
            23,
            -Math.PI / 2,
            -Math.PI / 2 + fraction * Math.PI * 2
          );
          context.strokeStyle = powerMeta.color;
          context.lineWidth = 4;
          context.lineCap = "round";
          context.stroke();
          context.restore();
        }
      }
    }

    // Subtle friendly team halo in Campaign so human players pop immediately
    if (state.mode === "campaign" && !tank.isEnemy) {
      context.save();
      context.beginPath();
      context.arc(tank.x, tank.y, 20, 0, Math.PI * 2);
      context.strokeStyle = "rgba(255, 255, 255, 0.55)";
      context.lineWidth = 2.5;
      context.stroke();
      context.restore();
    }

    // Active aim sightline (with bounce preview) when dragging Aim stick; subtle barrel line otherwise
    if (!tank.isEnemy && tank.isAiming) {
      drawActiveAimBeam(context, map, tank);
    } else if (!tank.isEnemy || !tank.invisible || tank.revealTimer > 0) {
      context.save();
      context.strokeStyle = tank.isEnemy
        ? "rgba(28, 25, 23, 0.22)"
        : "rgba(255, 255, 255, 0.35)";
      context.lineWidth = tank.isEnemy ? 1.5 : 2;
      context.setLineDash([5, 7]);
      context.beginPath();
      context.moveTo(
        tank.x + Math.cos(tank.turretAngle) * 20,
        tank.y + Math.sin(tank.turretAngle) * 20
      );
      context.lineTo(
        tank.x + Math.cos(tank.turretAngle) * (tank.isEnemy ? 75 : 85),
        tank.y + Math.sin(tank.turretAngle) * (tank.isEnemy ? 75 : 85)
      );
      context.stroke();
      context.setLineDash([]);
      context.restore();
    }

    // Chassis + treads
    context.save();
    context.globalAlpha = stealthAlpha;
    context.translate(tank.x, tank.y);
    context.rotate(tank.bodyAngle);

    // Drop shadow
    context.fillStyle = "rgba(40, 24, 10, 0.28)";
    context.fillRect(-14, -12, 32, 28);

    // Treads
    context.fillStyle = "#292524";
    context.fillRect(-16, -15, 32, 6);
    context.fillRect(-16, 9, 32, 6);

    // Painted wooden hull
    context.fillStyle = tank.color.body;
    context.strokeStyle =
      tank.isEnemy && tank.enemyType === "black" ? "#ef4444" : tank.color.dark;
    context.lineWidth = tank.isEnemy && tank.enemyType === "black" ? 3 : 2.5;
    context.beginPath();
    context.roundRect(-14, -11, 28, 22, 4);
    context.fill();
    context.stroke();

    // Front hull bumper indicator
    context.fillStyle = tank.color.light;
    context.fillRect(10, -7, 3, 14);
    context.restore();

    // Rotating Turret & Barrel
    context.save();
    context.globalAlpha = stealthAlpha;
    context.translate(tank.x, tank.y);
    context.rotate(tank.turretAngle);

    // Cannon barrel
    context.fillStyle = tank.color.dark;
    context.strokeStyle = "#1c1917";
    context.lineWidth = 2;
    context.beginPath();
    context.roundRect(4, -3.5, 19, 7, 2);
    context.fill();
    context.stroke();

    // Turret dome
    context.fillStyle = tank.color.body;
    context.strokeStyle = "#1c1917";
    context.lineWidth = 2.5;
    context.beginPath();
    context.arc(0, 0, 9.5, 0, Math.PI * 2);
    context.fill();
    context.stroke();

    // Hatch emblem: enemies wear a sharp chevron stripe; players wear a round dot
    if (tank.isEnemy) {
      context.strokeStyle = tank.color.light;
      context.lineWidth = 2.2;
      context.beginPath();
      context.moveTo(-4, -3.5);
      context.lineTo(1, 0);
      context.lineTo(-4, 3.5);
      context.stroke();
    } else {
      context.fillStyle = tank.color.light;
      context.beginPath();
      context.arc(-2, 0, 3, 0, Math.PI * 2);
      context.fill();
    }
    context.restore();

    // Tiny crisp name tag under player tanks only (keeps 10-enemy campaign boards clean!)
    if (!tank.isEnemy) {
      const uiScale = map.size === "large" ? 1.38 : 1;
      context.save();
      context.font = `800 ${Math.round(11 * uiScale)}px system-ui, sans-serif`;
      context.textAlign = "center";
      context.fillStyle = "rgba(28, 25, 23, 0.88)";
      context.fillText(tank.name, tank.x, tank.y + 24 * uiScale);
      context.restore();
    }
  }

  // 7. Shells
  for (const shell of shells) {
    context.save();
    context.translate(shell.x, shell.y);
    context.rotate(Math.atan2(shell.vy, shell.vx));

    if (shell.kind === "fast") {
      // Fast rocket shell
      context.fillStyle = "rgba(249, 115, 22, 0.35)";
      context.beginPath();
      context.ellipse(-3, 0, 12, 6, 0, 0, Math.PI * 2);
      context.fill();

      context.fillStyle = "#1c1917";
      context.beginPath();
      context.ellipse(0, 0, 10, 4.2, 0, 0, Math.PI * 2);
      context.fill();

      context.fillStyle = "#fb923c";
      context.beginPath();
      context.ellipse(3, 0, 5, 2.5, 0, 0, Math.PI * 2);
      context.fill();
    } else if (shell.kind === "ricochet") {
      // Glowing electric-cyan multi-bounce shell
      context.fillStyle = "rgba(6, 182, 212, 0.35)";
      context.beginPath();
      context.arc(0, 0, 8.5, 0, Math.PI * 2);
      context.fill();

      context.fillStyle = "#083344";
      context.beginPath();
      context.ellipse(0, 0, 7.5, 4.8, 0, 0, Math.PI * 2);
      context.fill();

      context.fillStyle = "#67e8f9";
      context.beginPath();
      context.ellipse(2, 0, 4, 2.8, 0, 0, Math.PI * 2);
      context.fill();
    } else {
      context.fillStyle = "#1c1917";
      context.beginPath();
      context.ellipse(0, 0, 7, 4.5, 0, 0, Math.PI * 2);
      context.fill();

      context.fillStyle =
        shell.kind === "triple"
          ? "#c084fc"
          : shell.bounces > 0
            ? "#fde047"
            : "#f97316";
      context.beginPath();
      context.ellipse(2, 0, 3.5, 2.5, 0, 0, Math.PI * 2);
      context.fill();
    }
    context.restore();
  }

  // 8. Cartoon smoke puffs
  for (const puff of puffs) {
    const progress = puff.age / puff.life;
    const alpha = Math.max(0, 1 - progress);
    const radius = puff.startRadius + progress * puff.growRadius;
    context.save();
    context.globalAlpha = alpha;
    context.fillStyle = puff.color;
    context.beginPath();
    context.arc(puff.x, puff.y, radius, 0, Math.PI * 2);
    context.fill();
    context.restore();
  }

  // 8b. Airborne Parachuting Mystery Crates (drawn above tanks & shells!)
  for (const crate of crates) {
    if (crate.landed || crate.destroyed) continue;
    const altitude = crate.altitude; // 1 -> 0
    const swayX = Math.sin(crate.swayPhase) * 14 * altitude;
    const liftY = altitude * 155;
    const crateX = crate.x + swayX;
    const crateY = crate.y - liftY;
    const scale = 1 + altitude * 0.28;

    // Landing target ring + shrinking dark shadow on the tabletop
    context.save();
    context.beginPath();
    context.arc(crate.x, crate.y, CONFIG.powerUpRadius + 6, 0, Math.PI * 2);
    context.strokeStyle = `rgba(217, 119, 6, ${0.45 + (1 - altitude) * 0.45})`;
    context.lineWidth = 2.5;
    context.setLineDash([5, 5]);
    context.stroke();
    context.setLineDash([]);

    const shadowRadius = 11 + altitude * 10;
    context.fillStyle = `rgba(40, 24, 10, ${0.14 + (1 - altitude) * 0.22})`;
    context.beginPath();
    context.ellipse(crate.x, crate.y, shadowRadius, shadowRadius * 0.72, 0, 0, Math.PI * 2);
    context.fill();
    context.restore();

    // Parachute canopy + taut cords above the floating crate
    const canopyY = crateY - 34 * scale;
    const canopyRadius = 22 * scale;
    context.save();
    context.strokeStyle = "#fef3c7";
    context.lineWidth = 1.6;
    context.beginPath();
    context.moveTo(crateX - 9 * scale, crateY - 10 * scale);
    context.lineTo(crateX - canopyRadius * 0.85, canopyY);
    context.moveTo(crateX + 9 * scale, crateY - 10 * scale);
    context.lineTo(crateX + canopyRadius * 0.85, canopyY);
    context.moveTo(crateX, crateY - 11 * scale);
    context.lineTo(crateX, canopyY - 2);
    context.stroke();

    // Striped toy fabric canopy
    context.beginPath();
    context.arc(crateX, canopyY, canopyRadius, Math.PI, 0, false);
    context.closePath();
    context.fillStyle = "#dc2626";
    context.fill();

    // Cream center stripe
    context.beginPath();
    context.arc(crateX, canopyY, canopyRadius, Math.PI * 1.32, Math.PI * 1.68, false);
    context.lineTo(crateX, canopyY);
    context.closePath();
    context.fillStyle = "#fef3c7";
    context.fill();

    context.beginPath();
    context.arc(crateX, canopyY, canopyRadius, Math.PI, 0, false);
    context.closePath();
    context.strokeStyle = "#7f1d1d";
    context.lineWidth = 2;
    context.stroke();
    context.restore();

    drawMysteryCrate(context, crateX, crateY, scale, 0);
  }

  // 9. Comic-book "POW!", "BOOM!", & Power-Up starburst popups
  const burstScale = map.size === "large" ? 1.32 : 1;
  for (const burst of bursts) {
    const progress = burst.age / burst.life;
    const popScale =
      progress < 0.2
        ? 0.4 + (progress / 0.2) * 0.72
        : progress < 0.75
          ? 1.12 - ((progress - 0.2) / 0.55) * 0.12
          : 1.0 - ((progress - 0.75) / 0.25) * 0.2;
    const alpha = progress > 0.72 ? Math.max(0, 1 - (progress - 0.72) / 0.28) : 1;

    context.save();
    context.translate(burst.x, burst.y);
    context.rotate(burst.tilt);
    context.scale(popScale * burstScale, popScale * burstScale);
    context.globalAlpha = alpha;

    const isBoom = burst.word === "BOOM!";
    const isCompact = Boolean(burst.compact);
    const spikes = isBoom ? 14 : isCompact ? 10 : 11;
    const outerR = isBoom ? 64 : isCompact ? 38 : 44;
    const innerR = isBoom ? 38 : isCompact ? 24 : 26;

    // Outer comic starburst
    context.beginPath();
    for (let i = 0; i < spikes * 2; i++) {
      const angle = (i * Math.PI) / spikes;
      const r = i % 2 === 0 ? outerR : innerR;
      const px = Math.cos(angle) * r;
      const py = Math.sin(angle) * r;
      if (i === 0) context.moveTo(px, py);
      else context.lineTo(px, py);
    }
    context.closePath();
    context.fillStyle = burst.fill || (isBoom ? "#f97316" : "#ef4444");
    context.fill();
    context.lineWidth = 4;
    context.strokeStyle = "#111827";
    context.stroke();

    // Inner bright yellow starburst
    context.beginPath();
    for (let i = 0; i < spikes * 2; i++) {
      const angle = (i * Math.PI) / spikes + 0.14;
      const r = (i % 2 === 0 ? outerR : innerR) * 0.66;
      const px = Math.cos(angle) * r;
      const py = Math.sin(angle) * r;
      if (i === 0) context.moveTo(px, py);
      else context.lineTo(px, py);
    }
    context.closePath();
    context.fillStyle = "#fde047";
    context.fill();

    // Bold comic lettering
    const fontSize = isBoom ? 28 : isCompact ? 16 : 22;
    context.font = `900 ${fontSize}px "Arial Black", Impact, system-ui, sans-serif`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.lineWidth = isCompact ? 5 : 6;
    context.strokeStyle = "#111827";
    context.strokeText(burst.word, 0, 1);
    context.fillStyle = "#ffffff";
    context.fillText(burst.word, 0, 1);

    context.restore();
  }

  context.restore();
}

/**
 * Draws a crisp miniature tabletop preview of a map definition onto a thumbnail canvas.
 * @param {HTMLCanvasElement} canvas
 * @param {MapGridSource} mapDefinition
 */
export function drawMapPreview(canvas, mapDefinition) {
  const context = canvas.getContext("2d");
  if (!context) return;
  const rows = mapDefinition.grid.length;
  const cols = mapDefinition.grid[0].length;
  const width = canvas.width;
  const height = canvas.height;
  const cellWidth = width / cols;
  const cellHeight = height / rows;

  context.fillStyle = "#e8cfa6";
  context.fillRect(0, 0, width, height);

  for (let row = 0; row < rows; row++) {
    const line = mapDefinition.grid[row];
    for (let col = 0; col < cols; col++) {
      const char = line[col];
      if (char === "#") {
        context.fillStyle = "#9a6332";
        context.fillRect(
          col * cellWidth,
          row * cellHeight,
          Math.ceil(cellWidth),
          Math.ceil(cellHeight)
        );
      } else if (char === "C") {
        context.fillStyle = "#d97706";
        context.fillRect(
          col * cellWidth,
          row * cellHeight,
          Math.ceil(cellWidth),
          Math.ceil(cellHeight)
        );
      }
    }
  }
}
