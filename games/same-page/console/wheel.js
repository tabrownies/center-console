import { CONFIG } from "./config.js";

/**
 * Maps a 0..100 spectrum value to a semicircular angle in radians (PI -> 2*PI).
 * @param {number} value
 * @returns {number}
 */
export function valueToAngle(value) {
  const clamped = Math.max(0, Math.min(100, value));
  return Math.PI + (clamped / 100) * Math.PI;
}

/**
 * Maps a pointer position on a wheel canvas back to 0..100.
 * @param {HTMLCanvasElement} canvas
 * @param {number} clientX
 * @param {number} clientY
 * @returns {number}
 */
export function pointToValue(canvas, clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;
  const x = (clientX - rect.left) * scaleX;
  const y = (clientY - rect.top) * scaleY;

  const centerX = canvas.width / 2;
  const centerY = canvas.height * 0.76;

  const dx = x - centerX;
  const dy = Math.min(-0.001, y - centerY); // clamp to upper semicircle
  const angle = Math.atan2(dy, dx); // -PI (left) to 0 (right)
  const normalized = (angle + Math.PI) / Math.PI; // 0 (left) to 1 (right)
  return Math.round(Math.max(0, Math.min(100, normalized * 100)) * 2) / 2;
}

/**
 * Draws the semicircular spectrum dial.
 * @param {CanvasRenderingContext2D} context
 * @param {import("../types.js").DrawWheelOptions} [options]
 */
export function drawWheel(context, options = {}) {
  const {
    target = null,
    revealProgress = 0,
    needles = [],
    leftLabel = "",
    rightLabel = "",
  } = options;

  const width = context.canvas.width;
  const height = context.canvas.height;
  const centerX = width / 2;
  const centerY = height * 0.77;
  const hasLabels = needles.some((needle) => Boolean(needle.label));
  const outerRadius = hasLabels
    ? Math.min(width * 0.35, height * 0.59)
    : Math.min(width * 0.43, height * 0.68);
  const innerHubRadius = outerRadius * 0.14;

  context.clearRect(0, 0, width, height);

  // Outer bezel shadow
  context.save();
  context.beginPath();
  context.arc(centerX, centerY, outerRadius + 10, Math.PI, Math.PI * 2);
  context.closePath();
  context.fillStyle = "#1f2437";
  context.fill();
  context.lineWidth = 3;
  context.strokeStyle = "#3b4363";
  context.stroke();

  // Clip interior to the dial semicircle
  context.beginPath();
  context.arc(centerX, centerY, outerRadius, Math.PI, Math.PI * 2);
  context.closePath();
  context.clip();

  // Warm cream dial face
  context.fillStyle = "#f5efe1";
  context.fillRect(
    centerX - outerRadius,
    centerY - outerRadius,
    outerRadius * 2,
    outerRadius
  );

  // Subtle radial tick marks every 10 units
  context.strokeStyle = "rgba(30, 41, 59, 0.14)";
  context.lineWidth = 2;
  for (let tick = 10; tick < 100; tick += 10) {
    const angle = valueToAngle(tick);
    context.beginPath();
    context.moveTo(
      centerX + Math.cos(angle) * (outerRadius * 0.88),
      centerY + Math.sin(angle) * (outerRadius * 0.88)
    );
    context.lineTo(
      centerX + Math.cos(angle) * outerRadius,
      centerY + Math.sin(angle) * outerRadius
    );
    context.stroke();
  }

  // Target scoring bands (when target is known and revealed)
  if (target !== null && revealProgress > 0.01) {
    /**
     * @param {number} halfWidth
     * @param {string} fillColor
     */
    const drawBand = (halfWidth, fillColor) => {
      const startAngle = valueToAngle(target - halfWidth);
      const endAngle = valueToAngle(target + halfWidth);
      context.beginPath();
      context.moveTo(centerX, centerY);
      context.arc(centerX, centerY, outerRadius, startAngle, endAngle);
      context.closePath();
      context.fillStyle = fillColor;
      context.fill();
    };

    drawBand(CONFIG.band2HalfWidth, "#fb923c"); // 2 pts (warm orange)
    drawBand(CONFIG.band3HalfWidth, "#38bdf8"); // 3 pts (sky blue)
    drawBand(CONFIG.band4HalfWidth, "#facc15"); // 4 pts (gold bullseye)

    // Point labels inside the bands
    /**
     * @param {number} offset
     * @param {string} text
     */
    const drawBandNumber = (offset, text) => {
      const value = target + offset;
      if (value < 3 || value > 97) return;
      const angle = valueToAngle(value);
      const labelRadius = outerRadius * 0.78;
      context.save();
      context.translate(
        centerX + Math.cos(angle) * labelRadius,
        centerY + Math.sin(angle) * labelRadius
      );
      context.rotate(angle + Math.PI / 2);
      context.fillStyle = "#1e293b";
      context.font = `800 ${Math.round(outerRadius * 0.095)}px system-ui, sans-serif`;
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillText(text, 0, 0);
      context.restore();
    };

    drawBandNumber(0, "4");
    drawBandNumber(-(CONFIG.band4HalfWidth + CONFIG.band3HalfWidth) / 2, "3");
    drawBandNumber((CONFIG.band4HalfWidth + CONFIG.band3HalfWidth) / 2, "3");
    drawBandNumber(-(CONFIG.band3HalfWidth + CONFIG.band2HalfWidth) / 2, "2");
    drawBandNumber((CONFIG.band3HalfWidth + CONFIG.band2HalfWidth) / 2, "2");
  }

  // Sliding teal shutter screen (covers the target when revealProgress < 1)
  if (revealProgress < 0.999) {
    const shutterStart = Math.PI + revealProgress * Math.PI;
    context.beginPath();
    context.moveTo(centerX, centerY);
    context.arc(centerX, centerY, outerRadius + 2, shutterStart, Math.PI * 2);
    context.closePath();
    context.fillStyle = "#0f766e";
    context.fill();

    // Subtle concentric arcs on the closed shutter
    context.strokeStyle = "rgba(255, 255, 255, 0.12)";
    context.lineWidth = 2;
    for (const ratio of [0.4, 0.65, 0.88]) {
      context.beginPath();
      context.arc(
        centerX,
        centerY,
        outerRadius * ratio,
        shutterStart,
        Math.PI * 2
      );
      context.stroke();
    }
  }

  context.restore(); // remove semicircle clip

  // Draw needles (sorted left-to-right so nearby badges can stagger cleanly)
  const sortedNeedles = [...needles].sort((a, b) => a.value - b.value);
  let lastLabeledValue = -999;
  let staggerTier = 0;

  for (const needle of sortedNeedles) {
    const angle = valueToAngle(needle.value);
    const tipRadius = outerRadius * 0.95;
    const tipX = centerX + Math.cos(angle) * tipRadius;
    const tipY = centerY + Math.sin(angle) * tipRadius;

    context.save();
    context.strokeStyle = "#0f172a";
    context.lineWidth = needle.highlight ? 9 : 7;
    context.lineCap = "round";
    context.beginPath();
    context.moveTo(centerX, centerY);
    context.lineTo(tipX, tipY);
    context.stroke();

    context.strokeStyle = needle.color || "#ef4444";
    context.lineWidth = needle.highlight ? 5.5 : 4;
    context.beginPath();
    context.moveTo(centerX, centerY);
    context.lineTo(tipX, tipY);
    context.stroke();

    // Colored dot at tip
    context.beginPath();
    context.arc(tipX, tipY, needle.highlight ? 8 : 6, 0, Math.PI * 2);
    context.fillStyle = needle.color || "#ef4444";
    context.fill();
    context.lineWidth = 2;
    context.strokeStyle = "#ffffff";
    context.stroke();

    // Name + points badge outside the rim (staggered if close to previous needle)
    if (needle.label) {
      if (needle.value - lastLabeledValue < 11) {
        staggerTier = (staggerTier + 1) % 3;
      } else {
        staggerTier = 0;
      }
      lastLabeledValue = needle.value;

      const badgeRadius = outerRadius + 28 + staggerTier * 28;
      const bx = centerX + Math.cos(angle) * badgeRadius;
      const by = centerY + Math.sin(angle) * badgeRadius;

      // Subtle leader line from tip to staggered badge
      if (staggerTier > 0) {
        context.strokeStyle = needle.color || "#94a3b8";
        context.lineWidth = 1.5;
        context.beginPath();
        context.moveTo(tipX, tipY);
        context.lineTo(bx, by);
        context.stroke();
      }

      context.font = "800 14px system-ui, sans-serif";
      const textWidth = context.measureText(needle.label).width;
      const padX = 9;
      const boxW = textWidth + padX * 2;
      const boxH = 24;
      const clampedX = Math.max(
        boxW / 2 + 6,
        Math.min(width - boxW / 2 - 6, bx)
      );
      const clampedY = Math.max(boxH / 2 + 4, by);

      context.fillStyle = "#0f172a";
      context.strokeStyle = needle.color || "#ffffff";
      context.lineWidth = 2;
      context.beginPath();
      context.roundRect(
        clampedX - boxW / 2,
        clampedY - boxH / 2,
        boxW,
        boxH,
        999
      );
      context.fill();
      context.stroke();

      context.fillStyle = "#f8fafc";
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillText(needle.label, clampedX, clampedY);
    }

    context.restore();
  }

  // Center pivot hub
  context.beginPath();
  context.arc(centerX, centerY, innerHubRadius, Math.PI, Math.PI * 2);
  context.closePath();
  context.fillStyle = "#ef4444";
  context.fill();
  context.lineWidth = 3;
  context.strokeStyle = "#0f172a";
  context.stroke();

  // Bold, high-contrast Left & Right spectrum cards below the dial
  const barLeft = centerX - outerRadius - 12;
  const barWidth = (outerRadius + 12) * 2;
  const barTop = centerY + 6;
  const barHeight = height - barTop - 6;
  const cardGap = 12;
  const cardWidth = (barWidth - cardGap) / 2;

  /**
   * @param {number} x
   * @param {string} label
   * @param {string} fillColor
   * @param {string} borderColor
   * @param {"left" | "right"} align
   */
  const drawSpectrumCard = (x, label, fillColor, borderColor, align) => {
    context.save();
    context.fillStyle = fillColor;
    context.strokeStyle = borderColor;
    context.lineWidth = 3;
    context.beginPath();
    context.roundRect(x, barTop, cardWidth, barHeight, 14);
    context.fill();
    context.stroke();

    if (label) {
      const displayText = align === "left" ? `← ${label}` : `${label} →`;
      let fontSize = Math.round(Math.min(barHeight * 0.46, width * 0.044));
      context.font = `900 ${fontSize}px system-ui, sans-serif`;
      const maxTextWidth = cardWidth - 28;
      while (fontSize > 16 && context.measureText(displayText).width > maxTextWidth) {
        fontSize -= 2;
        context.font = `900 ${fontSize}px system-ui, sans-serif`;
      }

      context.fillStyle = "#ffffff";
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillText(displayText, x + cardWidth / 2, barTop + barHeight / 2);
    }
    context.restore();
  };

  drawSpectrumCard(barLeft, leftLabel, "#b91c1c", "#fca5a5", "left");
  drawSpectrumCard(
    barLeft + cardWidth + cardGap,
    rightLabel,
    "#1d4ed8",
    "#93c5fd",
    "right"
  );
}
