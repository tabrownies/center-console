import { CONFIG, castVisionRay } from "./config.js";

/**
 * @typedef {import("../types.js").RenderedMonkey} RenderedMonkey
 * @typedef {import("../types.js").ZenGardenRenderOptions} ZenGardenRenderOptions
 * @typedef {import("../types.js").ZenGardenRenderState} ZenGardenRenderState
 */

/**
 * Sunlit cartoon Zen Garden renderer!
 * Thick crisp dark outlines, vibrant emerald turf, turquoise koi ponds with lily pads,
 * raked zen sand, red pagoda shrines, segmented bamboo groves, and Ninja Monkeys!
 *
 * - On TV (`mode: "tv"`): Ninja Monkeys are invisible in stealth — only water ripples,
 *   sand footprints, fluttering bamboo leaves, flying shurikens & smoke poofs appear!
 * - On Phones (`mode: "phone"`): Shows your own monkey + a raycasted Ninja Vision Cone
 *   that reveals hidden rivals directly in your line of sight!
 *
 * @param {CanvasRenderingContext2D} context
 * @param {ZenGardenRenderState} state
 * @param {ZenGardenRenderOptions} [options]
 */
export function drawZenGarden(context, state, options = {}) {
  const {
    map,
    monkeys = [],
    shurikens = [],
    ripples = [],
    footprints = [],
    leaves = [],
    smokePoofs = [],
    popBursts = [],
    stealthZone = null,
    time = 0,
    shake = 0,
  } = state;
  const { mode = "tv", viewerMonkey = null, showVisionCone = true } = options;

  const width = CONFIG.width;
  const height = CONFIG.height;
  if (context.canvas.width !== width || context.canvas.height !== height) {
    context.canvas.width = width;
    context.canvas.height = height;
  }

  context.save();
  if (mode === "tv" && shake > 0.1) {
    context.translate(
      (Math.random() - 0.5) * shake * 2,
      (Math.random() - 0.5) * shake * 2
    );
  }

  // 1. Vibrant sunlit emerald lawn with subtle mowing stripes
  context.fillStyle = "#59b546";
  context.fillRect(0, 0, width, height);
  context.fillStyle = "rgba(134, 239, 172, 0.14)";
  for (let x = 0; x < width; x += 80) {
    if ((x / 80) % 2 === 0) context.fillRect(x, 0, 80, height);
  }

  // Wooden garden frame perimeter
  context.strokeStyle = "#5c3918";
  context.lineWidth = 14;
  context.strokeRect(7, 7, width - 14, height - 14);
  context.strokeStyle = "#a16207";
  context.lineWidth = 4;
  context.strokeRect(12, 12, width - 24, height - 24);

  // 2. Raked Zen Sand Gardens (walkable — holds fading footprints!)
  for (const sand of map.sands) {
    context.save();
    context.fillStyle = "#efe0b9";
    context.strokeStyle = "#785a32";
    context.lineWidth = 3.5;
    context.beginPath();
    context.roundRect(sand.x, sand.y, sand.w, sand.h, 16);
    context.fill();
    context.stroke();

    // Parallel raked sand grooves
    context.beginPath();
    context.roundRect(sand.x + 6, sand.y + 6, sand.w - 12, sand.h - 12, 12);
    context.clip();
    context.strokeStyle = "rgba(161, 126, 75, 0.35)";
    context.lineWidth = 2;
    for (let y = sand.y + 12; y < sand.y + sand.h; y += 12) {
      context.beginPath();
      context.moveTo(sand.x, y);
      context.lineTo(sand.x + sand.w, y);
      context.stroke();
    }
    context.restore();
  }

  // 3. Turquoise Koi Ponds with Lily Pads & Swimming Koi (walkable — creates white ripples!)
  for (const [index, pond] of map.ponds.entries()) {
    context.save();
    // Mossy stone shoreline rim
    context.fillStyle = "#a8a29e";
    context.strokeStyle = "#292524";
    context.lineWidth = 3.5;
    context.beginPath();
    context.ellipse(pond.x, pond.y, pond.rx + 7, pond.ry + 7, 0, 0, Math.PI * 2);
    context.fill();
    context.stroke();

    // Clear bright turquoise pond water
    context.fillStyle = "#22d3ee";
    context.beginPath();
    context.ellipse(pond.x, pond.y, pond.rx, pond.ry, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "#06b6d4";
    context.beginPath();
    context.ellipse(pond.x, pond.y + 4, pond.rx * 0.86, pond.ry * 0.82, 0, 0, Math.PI * 2);
    context.fill();

    // Gently swimming little orange koi fish!
    const koiAngle = time * 0.65 + index * 2.1;
    const kx = pond.x + Math.cos(koiAngle) * (pond.rx * 0.45);
    const ky = pond.y + Math.sin(koiAngle) * (pond.ry * 0.42);
    context.save();
    context.translate(kx, ky);
    context.rotate(koiAngle + Math.PI / 2);
    context.fillStyle = "#fb923c";
    context.beginPath();
    context.ellipse(0, 0, 9, 4, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "#ffffff";
    context.beginPath();
    context.arc(3, 0, 2.5, 0, Math.PI * 2);
    context.fill();
    context.restore();

    // Cute green lily pads
    for (const [lx, ly, r, notch] of [
      [-pond.rx * 0.48, -pond.ry * 0.25, 13, 0.4],
      [pond.rx * 0.52, pond.ry * 0.22, 11, 2.4],
    ]) {
      context.fillStyle = "#22c55e";
      context.strokeStyle = "#14532d";
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(pond.x + lx, pond.y + ly);
      context.arc(pond.x + lx, pond.y + ly, r, notch, notch + Math.PI * 1.82);
      context.closePath();
      context.fill();
      context.stroke();
    }
    context.restore();
  }

  // 4. CLUE LAYER: Fading Footprints in Raked Sand
  for (const footprint of footprints) {
    context.save();
    context.translate(footprint.x, footprint.y);
    context.rotate(footprint.angle);
    context.globalAlpha = Math.max(0, footprint.alpha) * 0.62;
    context.fillStyle = "#785a32";
    context.beginPath();
    context.ellipse(0, -4, 5, 3, 0, 0, Math.PI * 2);
    context.ellipse(4, 4, 5, 3, 0, 0, Math.PI * 2);
    context.fill();
    context.restore();
  }

  // 5. CLUE LAYER: Expanding White Water Ripples in Koi Ponds
  for (const ripple of ripples) {
    const p = ripple.age / ripple.life;
    const alpha = Math.max(0, 1 - p);
    const r = 8 + p * 34;
    context.save();
    context.globalAlpha = alpha * 0.85;
    context.strokeStyle = "#ecfeff";
    context.lineWidth = 3 * alpha;
    context.beginPath();
    context.arc(ripple.x, ripple.y, r, 0, Math.PI * 2);
    context.stroke();
    context.restore();
  }

  // 6. Multi-stage Shifting Stealth Reveal Zone (outside = revealed on TV & phones!)
  if (stealthZone) {
    // 6a. Shaded reveal zone outside the current stealth circle
    if (stealthZone.currentRadius < 680) {
      context.save();
      context.beginPath();
      context.rect(0, 0, width, height);
      context.arc(
        stealthZone.currentX,
        stealthZone.currentY,
        stealthZone.currentRadius,
        0,
        Math.PI * 2,
        true
      );
      context.fillStyle = "rgba(245, 158, 11, 0.2)";
      context.fill("evenodd");
      context.fillStyle = "rgba(15, 23, 42, 0.2)";
      context.fill("evenodd");

      // Active reveal-zone boundary
      context.beginPath();
      context.arc(
        stealthZone.currentX,
        stealthZone.currentY,
        stealthZone.currentRadius,
        0,
        Math.PI * 2
      );
      context.strokeStyle = "#f59e0b";
      context.lineWidth = 4.5;
      context.stroke();
      context.restore();
    }

    // 6b. Target preview ring showing where the zone will stop next
    const differsFromCurrent =
      Math.hypot(
        stealthZone.targetX - stealthZone.currentX,
        stealthZone.targetY - stealthZone.currentY
      ) > 2 || Math.abs(stealthZone.targetRadius - stealthZone.currentRadius) > 2;

    if (differsFromCurrent) {
      context.save();
      context.beginPath();
      context.arc(
        stealthZone.targetX,
        stealthZone.targetY,
        stealthZone.targetRadius,
        0,
        Math.PI * 2
      );
      context.setLineDash([12, 9]);
      context.strokeStyle = "rgba(15, 23, 42, 0.65)";
      context.lineWidth = 6;
      context.stroke();
      context.strokeStyle = "rgba(255, 255, 255, 0.92)";
      context.lineWidth = 3;
      context.stroke();
      context.setLineDash([]);
      context.restore();
    }
  }

  // 7. PHONE ONLY: Raycasted Personal Ninja Vision Cone!
  if (mode === "phone" && showVisionCone && viewerMonkey && viewerMonkey.alive) {
    const rays = 32;
    const startAngle = viewerMonkey.aimAngle - CONFIG.visionHalfAngleRad;
    const endAngle = viewerMonkey.aimAngle + CONFIG.visionHalfAngleRad;

    context.save();
    context.beginPath();
    context.moveTo(viewerMonkey.x, viewerMonkey.y);
    for (let i = 0; i <= rays; i++) {
      const a = startAngle + ((endAngle - startAngle) * i) / rays;
      const hit = castVisionRay(
        viewerMonkey.x,
        viewerMonkey.y,
        a,
        CONFIG.visionRange,
        map
      );
      context.lineTo(hit.x, hit.y);
    }
    context.closePath();

    const coneGrad = context.createRadialGradient(
      viewerMonkey.x,
      viewerMonkey.y,
      10,
      viewerMonkey.x,
      viewerMonkey.y,
      CONFIG.visionRange
    );
    coneGrad.addColorStop(0, "rgba(254, 249, 195, 0.42)");
    coneGrad.addColorStop(1, "rgba(254, 249, 195, 0.08)");
    context.fillStyle = coneGrad;
    context.fill();
    context.strokeStyle = "rgba(253, 224, 71, 0.5)";
    context.lineWidth = 2;
    context.stroke();

    // Dotted aiming line straight down the center of the vision cone
    const aimHit = castVisionRay(
      viewerMonkey.x,
      viewerMonkey.y,
      viewerMonkey.aimAngle,
      CONFIG.visionRange,
      map
    );
    const startOffset = CONFIG.monkeyRadius + 6;
    if (aimHit.distance > startOffset) {
      const startX =
        viewerMonkey.x + Math.cos(viewerMonkey.aimAngle) * startOffset;
      const startY =
        viewerMonkey.y + Math.sin(viewerMonkey.aimAngle) * startOffset;

      context.lineCap = "round";
      context.setLineDash([4, 9]);
      context.strokeStyle = "rgba(15, 23, 42, 0.55)";
      context.lineWidth = 4;
      context.beginPath();
      context.moveTo(startX, startY);
      context.lineTo(aimHit.x, aimHit.y);
      context.stroke();

      context.strokeStyle = "rgba(254, 240, 138, 0.95)";
      context.lineWidth = 2.2;
      context.beginPath();
      context.moveTo(startX, startY);
      context.lineTo(aimHit.x, aimHit.y);
      context.stroke();
      context.setLineDash([]);

      context.fillStyle = "#fef08a";
      context.strokeStyle = "#0f172a";
      context.lineWidth = 1.8;
      context.beginPath();
      context.arc(aimHit.x, aimHit.y, 4, 0, Math.PI * 2);
      context.fill();
      context.stroke();
    }
    context.restore();
  }

  // 8. Ninja Monkeys (On TV: invisible unless revealed; On Phone: you + spotted rivals!)
  for (const monkey of monkeys) {
    if (!monkey.alive) continue;
    const isSelf = Boolean(
      mode === "phone" && viewerMonkey && monkey.playerId === viewerMonkey.playerId
    );
    drawNinjaMonkey(context, monkey, { isSelf, time });
  }

  // 9. Solid Obstacles: Red Pagoda Shrines & Mossy Stone Walls
  for (const wall of map.walls) {
    context.save();
    // Drop shadow
    context.fillStyle = "rgba(15, 23, 42, 0.28)";
    context.beginPath();
    context.roundRect(wall.x + 6, wall.y + 7, wall.w, wall.h, 8);
    context.fill();

    if (wall.kind === "pagoda") {
      // Classic tiered crimson temple roof with gold finial!
      context.fillStyle = "#b91c1c";
      context.strokeStyle = "#1c1917";
      context.lineWidth = 3.5;
      context.beginPath();
      context.roundRect(wall.x, wall.y, wall.w, wall.h, 8);
      context.fill();
      context.stroke();

      // Inner lighter roof tier
      context.fillStyle = "#dc2626";
      context.beginPath();
      context.roundRect(wall.x + 12, wall.y + 10, wall.w - 24, wall.h - 20, 6);
      context.fill();
      context.stroke();

      // Gold center roof ornament
      context.fillStyle = "#facc15";
      context.beginPath();
      context.arc(wall.x + wall.w / 2, wall.y + wall.h / 2, 9, 0, Math.PI * 2);
      context.fill();
      context.stroke();
    } else {
      // Mossy zen stone barrier
      context.fillStyle = "#78716c";
      context.strokeStyle = "#1c1917";
      context.lineWidth = 3.5;
      context.beginPath();
      context.roundRect(wall.x, wall.y, wall.w, wall.h, 8);
      context.fill();
      context.stroke();

      context.fillStyle = "#a8a29e";
      context.fillRect(wall.x + 4, wall.y + 4, wall.w - 8, 7);
      // Cute moss tuft
      context.fillStyle = "#4ade80";
      context.beginPath();
      context.arc(wall.x + 12, wall.y + 12, 6, 0, Math.PI * 2);
      context.arc(wall.x + wall.w - 14, wall.y + wall.h - 10, 5, 0, Math.PI * 2);
      context.fill();
    }
    context.restore();
  }

  // 10. Lush Walkable Bamboo Groves (drawn over ground so monkeys slip underneath!)
  for (const grove of map.bamboos) {
    context.save();
    context.translate(grove.x, grove.y);
    // Soft canopy shadow
    context.fillStyle = "rgba(20, 83, 45, 0.28)";
    context.beginPath();
    context.arc(4, 5, grove.r, 0, Math.PI * 2);
    context.fill();

    // Cluster of glossy bamboo stalks & leaf canopies
    /** @type {Array<[number, number, number, string]>} */
    const tufts = [
      [-grove.r * 0.36, -grove.r * 0.22, grove.r * 0.45, "#15803d"],
      [grove.r * 0.34, -grove.r * 0.25, grove.r * 0.44, "#16a34a"],
      [-grove.r * 0.28, grove.r * 0.32, grove.r * 0.44, "#16a34a"],
      [grove.r * 0.3, grove.r * 0.28, grove.r * 0.46, "#15803d"],
      [0, 0, grove.r * 0.5, "#22c55e"],
    ];
    for (const [tx, ty, tr, col] of tufts) {
      context.fillStyle = col;
      context.strokeStyle = "#14532d";
      context.lineWidth = 3;
      context.beginPath();
      context.arc(tx, ty, tr, 0, Math.PI * 2);
      context.fill();
      context.stroke();
    }
    // Glossy sunlit bamboo nodes
    context.fillStyle = "#86efac";
    context.beginPath();
    context.arc(-8, -8, 6, 0, Math.PI * 2);
    context.arc(10, 6, 5, 0, Math.PI * 2);
    context.fill();
    context.restore();
  }

  // 11. CLUE LAYER: Fluttering Bamboo Leaves scattered when a ninja passes!
  for (const leaf of leaves) {
    const p = leaf.age / leaf.life;
    const alpha = Math.max(0, 1 - p);
    context.save();
    context.translate(leaf.x, leaf.y);
    context.rotate(leaf.rot);
    context.globalAlpha = alpha;
    context.fillStyle = "#4ade80";
    context.strokeStyle = "#14532d";
    context.lineWidth = 1.8;
    context.beginPath();
    context.ellipse(0, 0, 8, 3.2, 0, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    context.restore();
  }

  // 12. Pure Spinning 4-Point Silver Shurikens!
  for (const shuriken of shurikens) {
    // Crisp white motion streak tail
    context.save();
    context.strokeStyle = "rgba(255, 255, 255, 0.72)";
    context.lineWidth = 4;
    context.lineCap = "round";
    context.beginPath();
    context.moveTo(shuriken.x, shuriken.y);
    context.lineTo(shuriken.x - shuriken.vx * 0.045, shuriken.y - shuriken.vy * 0.045);
    context.stroke();

    context.translate(shuriken.x, shuriken.y);
    context.rotate(shuriken.spin);
    context.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const r = i % 2 === 0 ? 12 : 4;
      if (i === 0) context.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else context.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    context.closePath();
    context.fillStyle = "#e2e8f0";
    context.strokeStyle = "#0f172a";
    context.lineWidth = 2.2;
    context.fill();
    context.stroke();

    // Center hole
    context.fillStyle = "#0f172a";
    context.beginPath();
    context.arc(0, 0, 2.5, 0, Math.PI * 2);
    context.fill();
    context.restore();
  }

  // 13. Billowing Ninja Smoke Poofs (from Smoke Dash & eliminations!)
  for (const poof of smokePoofs) {
    const p = poof.age / poof.life;
    const alpha = Math.max(0, 1 - p);
    const radius = poof.startRadius + p * poof.growRadius;
    context.save();
    context.globalAlpha = alpha;
    context.fillStyle = poof.color || "#f8fafc";
    context.strokeStyle = "#334155";
    context.lineWidth = 2;
    context.beginPath();
    context.arc(poof.x, poof.y, radius, 0, Math.PI * 2);
    context.fill();
    if (poof.outlined) context.stroke();
    context.restore();
  }

  // 14. Crisp "POP!" Starbursts when a monkey gets hit!
  for (const pop of popBursts) {
    const p = pop.age / pop.life;
    const scale = p < 0.2 ? 0.4 + (p / 0.2) * 0.75 : 1.15 - p * 0.2;
    const alpha = p > 0.65 ? Math.max(0, 1 - (p - 0.65) / 0.35) : 1;
    context.save();
    context.translate(pop.x, pop.y);
    context.scale(scale, scale);
    context.globalAlpha = alpha;

    context.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8;
      const r = i % 2 === 0 ? 34 : 18;
      if (i === 0) context.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else context.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    context.closePath();
    context.fillStyle = "#fef08a";
    context.strokeStyle = "#1c1917";
    context.lineWidth = 3.5;
    context.fill();
    context.stroke();

    context.font = '900 18px "Arial Black", Impact, system-ui, sans-serif';
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.lineWidth = 5;
    context.strokeStyle = "#1c1917";
    context.strokeText("POP!", 0, 1);
    context.fillStyle = "#ffffff";
    context.fillText("POP!", 0, 1);
    context.restore();
  }

  context.restore();
}

/**
 * Draws a top-down cartoon Ninja Monkey!
 * @param {CanvasRenderingContext2D} context
 * @param {RenderedMonkey} monkey
 * @param {{ isSelf: boolean; time: number }} options
 */
function drawNinjaMonkey(context, monkey, { isSelf, time }) {
  const hood = monkey.color?.hood || "#dc2626";
  const dark = monkey.color?.dark || "#991b1b";

  context.save();
  context.translate(monkey.x, monkey.y);

  // Pulsing red/amber alert ring when a monkey is exposed outside the Stealth Zone
  if (monkey.exposed) {
    const pulse = 0.5 + 0.5 * Math.sin(time * 10);
    context.beginPath();
    context.arc(0, 0, 26 + pulse * 5, 0, Math.PI * 2);
    context.fillStyle = `rgba(249, 115, 22, ${0.14 + pulse * 0.12})`;
    context.fill();
    context.strokeStyle = "#ef4444";
    context.lineWidth = 3.5;
    context.stroke();
  }

  // Bright YOU halo on your phone
  if (isSelf) {
    const pulse = 0.5 + 0.5 * Math.sin(time * 6);
    context.beginPath();
    context.arc(0, 0, 23 + pulse * 3, 0, Math.PI * 2);
    context.strokeStyle = "#fde047";
    context.lineWidth = 3.5;
    context.stroke();
  }

  // Drop shadow
  context.fillStyle = "rgba(15, 23, 42, 0.28)";
  context.beginPath();
  context.arc(2, 4, 15, 0, Math.PI * 2);
  context.fill();

  context.rotate(monkey.aimAngle || 0);

  // Cute curly brown monkey tail peeking behind!
  context.strokeStyle = "#1c1917";
  context.lineWidth = 6;
  context.lineCap = "round";
  context.beginPath();
  context.moveTo(-12, 0);
  context.quadraticCurveTo(-24, -8, -20, -15);
  context.stroke();
  context.strokeStyle = "#9a5b2b";
  context.lineWidth = 3;
  context.stroke();

  // Flowing ninja headband ribbons trailing behind
  const flutter = Math.sin(time * 9) * 3;
  context.strokeStyle = "#1c1917";
  context.lineWidth = 5.5;
  context.beginPath();
  context.moveTo(-10, -4);
  context.lineTo(-22, -9 + flutter);
  context.moveTo(-10, 4);
  context.lineTo(-21, 10 - flutter);
  context.stroke();
  context.strokeStyle = hood;
  context.lineWidth = 2.8;
  context.stroke();

  // Big rounded monkey ears sticking out the sides
  for (const earY of [-13, 13]) {
    context.fillStyle = "#9a5b2b";
    context.strokeStyle = "#1c1917";
    context.lineWidth = 2.5;
    context.beginPath();
    context.arc(-1, earY, 5.5, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    context.fillStyle = "#e9c496";
    context.beginPath();
    context.arc(0, earY, 2.8, 0, Math.PI * 2);
    context.fill();
  }

  // Ninja hood body/head (thick comic ink outline!)
  context.fillStyle = hood;
  context.strokeStyle = "#1c1917";
  context.lineWidth = 3;
  context.beginPath();
  context.arc(0, 0, 14.5, 0, Math.PI * 2);
  context.fill();
  context.stroke();

  // Ninja hood band accent
  context.strokeStyle = dark;
  context.lineWidth = 3;
  context.beginPath();
  context.arc(0, 0, 11.5, Math.PI * 0.65, Math.PI * 1.35);
  context.stroke();

  // Tan monkey eye-opening mask slit + crisp expressive ninja eyes
  context.fillStyle = "#f2cfa0";
  context.strokeStyle = "#1c1917";
  context.lineWidth = 2;
  context.beginPath();
  context.roundRect(3, -8.5, 9, 17, 4);
  context.fill();
  context.stroke();

  context.fillStyle = "#111827";
  context.beginPath();
  context.arc(8, -4, 2.3, 0, Math.PI * 2);
  context.arc(8, 4, 2.3, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = "#ffffff";
  context.beginPath();
  context.arc(8.8, -4.6, 0.9, 0, Math.PI * 2);
  context.arc(8.8, 3.4, 0.9, 0, Math.PI * 2);
  context.fill();

  context.restore();
}
