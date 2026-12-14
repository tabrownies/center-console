/**
 * Shared custom thick-outlined SVG emblems and knockout battle animations
 * for Rock Paper Scissors (and the Lizard Spock Easter egg).
 * Served from `/assets/artwork.js` so both TV console and phone controllers share it.
 */

export const THROW_METADATA = Object.freeze({
  rock: Object.freeze({
    label: "Rock",
    color: "#e63946",
    darkColor: "#991b1b",
    lightColor: "#fecaca",
  }),
  paper: Object.freeze({
    label: "Paper",
    color: "#2563eb",
    darkColor: "#1e40af",
    lightColor: "#bfdbfe",
  }),
  scissors: Object.freeze({
    label: "Scissors",
    color: "#f59e0b",
    darkColor: "#b45309",
    lightColor: "#fde68a",
  }),
  lizard: Object.freeze({
    label: "Lizard",
    color: "#16a34a",
    darkColor: "#166534",
    lightColor: "#bbf7d0",
  }),
  spock: Object.freeze({
    label: "Spock",
    color: "#7c3aed",
    darkColor: "#5b21b6",
    lightColor: "#ddd6fe",
  }),
});

export function renderThrowSvg(choice, extraClass = "") {
  const classAttribute = extraClass ? ` class="throw-svg ${extraClass}"` : ' class="throw-svg"';

  switch (choice) {
    case "rock":
      return `
        <svg${classAttribute} viewBox="0 0 100 100" aria-label="Rock" role="img">
          <polygon points="20,76 12,48 28,22 60,16 84,32 88,64 68,84 34,86"
            fill="#e63946" stroke="#0b1020" stroke-width="5.5" stroke-linejoin="round" />
          <polygon points="28,22 60,16 54,44 26,46"
            fill="#ff7582" opacity="0.65" />
          <polygon points="54,44 84,32 88,64 68,84 52,66"
            fill="#991b1b" opacity="0.55" />
          <path d="M 26,46 L 54,44 L 68,84 M 54,44 L 84,32"
            fill="none" stroke="#0b1020" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" />
          <path d="M 32,30 L 46,27"
            fill="none" stroke="#ffffff" stroke-width="4" stroke-linecap="round" opacity="0.8" />
        </svg>
      `;

    case "paper":
      return `
        <svg${classAttribute} viewBox="0 0 100 100" aria-label="Paper" role="img">
          <path d="M 22,12 L 62,12 L 82,32 L 82,88 L 22,88 Z"
            fill="#ffffff" stroke="#0b1020" stroke-width="5.5" stroke-linejoin="round" />
          <path d="M 62,12 L 62,32 L 82,32 Z"
            fill="#93c5fd" stroke="#0b1020" stroke-width="4.5" stroke-linejoin="round" />
          <rect x="22" y="12" width="12" height="76" fill="#2563eb" opacity="0.24" />
          <line x1="34" y1="44" x2="70" y2="44" stroke="#2563eb" stroke-width="5" stroke-linecap="round" />
          <line x1="34" y1="58" x2="70" y2="58" stroke="#2563eb" stroke-width="5" stroke-linecap="round" />
          <line x1="34" y1="72" x2="58" y2="72" stroke="#2563eb" stroke-width="5" stroke-linecap="round" />
        </svg>
      `;

    case "scissors":
      return `
        <svg${classAttribute} viewBox="0 0 100 100" aria-label="Scissors" role="img">
          <g class="scissor-blade-top">
            <path d="M 46,50 L 84,18 C 90,22 88,30 80,36 L 48,55 Z"
              fill="#e2e8f0" stroke="#0b1020" stroke-width="5" stroke-linejoin="round" />
            <circle cx="28" cy="30" r="14" fill="#f59e0b" stroke="#0b1020" stroke-width="5.5" />
            <circle cx="28" cy="30" r="6" fill="#ffffff" stroke="#0b1020" stroke-width="3.5" />
            <line x1="38" y1="40" x2="48" y2="50" stroke="#0b1020" stroke-width="6" stroke-linecap="round" />
          </g>
          <g class="scissor-blade-bottom">
            <path d="M 46,50 L 84,82 C 90,78 88,70 80,64 L 48,45 Z"
              fill="#cbd5e1" stroke="#0b1020" stroke-width="5" stroke-linejoin="round" />
            <circle cx="28" cy="70" r="14" fill="#f59e0b" stroke="#0b1020" stroke-width="5.5" />
            <circle cx="28" cy="70" r="6" fill="#ffffff" stroke="#0b1020" stroke-width="3.5" />
            <line x1="38" y1="60" x2="48" y2="50" stroke="#0b1020" stroke-width="6" stroke-linecap="round" />
          </g>
          <circle cx="48" cy="50" r="6" fill="#facc15" stroke="#0b1020" stroke-width="4" />
        </svg>
      `;

    case "lizard":
      return `
        <svg${classAttribute} viewBox="0 0 100 100" aria-label="Lizard" role="img">
          <path d="M 16,74 C 12,48 26,24 54,22 C 74,20 86,32 88,46 L 62,48 L 84,58 C 76,74 58,82 36,82 C 26,82 18,79 16,74 Z"
            fill="#16a34a" stroke="#0b1020" stroke-width="5.5" stroke-linejoin="round" />
          <path d="M 28,26 L 34,15 L 42,23 L 49,14 L 56,22"
            fill="#4ade80" stroke="#0b1020" stroke-width="4.5" stroke-linejoin="round" />
          <circle cx="62" cy="34" r="6.5" fill="#fef08a" stroke="#0b1020" stroke-width="3.5" />
          <circle cx="64" cy="34" r="2.6" fill="#0b1020" />
          <path d="M 66,48 L 72,53 L 76,48" fill="#ffffff" stroke="#0b1020" stroke-width="2.5" stroke-linejoin="round" />
          <circle cx="34" cy="56" r="4.5" fill="#86efac" />
          <circle cx="46" cy="64" r="3.5" fill="#86efac" />
        </svg>
      `;

    case "spock":
      return `
        <svg${classAttribute} viewBox="0 0 100 100" aria-label="Spock" role="img">
          <path d="M 30,88 L 28,54 L 16,42 C 12,38 15,30 22,32 L 32,40 L 26,18 C 24,11 33,9 36,16 L 44,40 L 42,14 C 42,7 51,7 52,14 L 54,44 L 62,16 C 64,9 73,11 71,18 L 64,46 L 76,22 C 79,15 88,19 84,26 L 72,58 L 68,88 Z"
            fill="#7c3aed" stroke="#0b1020" stroke-width="5" stroke-linejoin="round" />
          <polygon points="50,58 53,66 62,66 55,71 57,79 50,74 43,79 45,71 38,66 47,66"
            fill="#facc15" stroke="#0b1020" stroke-width="3" stroke-linejoin="round" />
        </svg>
      `;

    default:
      return `
        <svg${classAttribute} viewBox="0 0 100 100" aria-label="Unknown" role="img">
          <circle cx="50" cy="50" r="34" fill="#cbd5e1" stroke="#0b1020" stroke-width="5.5" />
          <text x="50" y="62" text-anchor="middle" font-size="38" font-weight="900" fill="#0b1020">?</text>
        </svg>
      `;
  }
}

/**
 * Render an animated SVG knockout battle stage showing the winning throw physically
 * defeating the losing throw (crush, wrap, snip, chomp, poison, disprove, vaporize, clash).
 */
export function renderBattleAnimationMarkup({
  winningChoice,
  losingChoice,
  animation,
  headline,
  summary,
  compact = false,
}) {
  const isTie = animation === "clash";
  const compactClass = compact ? " battle-stage-compact" : "";

  const effectMarkup =
    animation === "vaporize"
      ? '<div class="battle-effect battle-effect-beam"></div>'
      : animation === "poison"
        ? '<div class="battle-effect battle-effect-poison"></div>'
        : animation === "disprove"
          ? '<div class="battle-effect battle-effect-stamp">DISPROVED</div>'
          : '<div class="battle-effect battle-effect-spark"></div>';

  return `
    <div class="battle-stage battle-anim-${animation}${compactClass}">
      <div class="battle-actors">
        <div class="battle-actor ${isTie ? "battle-tie-left" : "battle-winner"}">
          ${renderThrowSvg(winningChoice)}
        </div>
        ${effectMarkup}
        <div class="battle-actor ${isTie ? "battle-tie-right" : "battle-loser"}">
          ${renderThrowSvg(losingChoice)}
        </div>
      </div>
      ${headline ? `<div class="battle-headline">${headline}</div>` : ""}
      ${summary && !compact ? `<div class="battle-summary">${summary}</div>` : ""}
    </div>
  `;
}
