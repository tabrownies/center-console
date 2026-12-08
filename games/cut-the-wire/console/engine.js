/**
 * Pure zero-DOM game engine for "Cut the Wire!".
 */

/**
 * @typedef {import("../types.js").EngineStateValue} EngineStateValue
 * @typedef {import("../types.js").WireColorDefinition} WireColorDefinition
 * @typedef {import("../types.js").PublicWire} PublicWire
 * @typedef {import("../types.js").Wire} Wire
 * @typedef {import("../types.js").EnginePlayerInput} EnginePlayerInput
 * @typedef {import("../types.js").EnginePlayer} EnginePlayer
 * @typedef {import("../types.js").StandingEntry} StandingEntry
 * @typedef {import("../types.js").PendingCut} PendingCut
 * @typedef {import("../types.js").HoverWireResult} HoverWireResult
 * @typedef {import("../types.js").CutWireResult} CutWireResult
 * @typedef {import("../types.js").ResolutionOutcome} ResolutionOutcome
 */

export const EngineState = Object.freeze(
  /** @type {const} */ ({
    PICKING_WIRE: "picking_wire",
    RESOLVING_CUT: "resolving_cut",
    GAME_OVER: "game_over",
  })
);

/** @type {WireColorDefinition[]} */
export const WIRE_PALETTE = [
  { key: "red", name: "Red", hex: "#ef4444", dark: "#991b1b", light: "#fca5a5" },
  { key: "blue", name: "Blue", hex: "#3b82f6", dark: "#1d4ed8", light: "#93c5fd" },
  { key: "yellow", name: "Yellow", hex: "#facc15", dark: "#a16207", light: "#fef08a" },
  { key: "green", name: "Green", hex: "#22c55e", dark: "#15803d", light: "#86efac" },
  { key: "purple", name: "Purple", hex: "#a855f7", dark: "#6b21a8", light: "#d8b4fe" },
  { key: "orange", name: "Orange", hex: "#f97316", dark: "#9a3412", light: "#fdba74" },
  { key: "pink", name: "Pink", hex: "#ec4899", dark: "#9d174d", light: "#f9a8d4" },
  { key: "cyan", name: "Cyan", hex: "#06b6d4", dark: "#155e75", light: "#67e8f9" },
];

/**
 * @template T
 * @param {readonly T[]} list
 * @param {() => number} [rng]
 * @returns {T[]}
 */
export function shuffle(list, rng = Math.random) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export class CutTheWireEngine {
  /**
   * @param {{
   *   players: EnginePlayerInput[],
   *   rng?: () => number,
   * }} options
   */
  constructor(options) {
    if (!options?.players || options.players.length < 2) {
      throw new Error("Cut the Wire requires at least 2 players");
    }
    this.rng = options.rng ?? Math.random;
    this.roundNumber = 0;
    /** @type {EngineStateValue} */
    this.state = EngineState.PICKING_WIRE;
    /** @type {string | null} */
    this.hoveredWireId = null;
    /** @type {PendingCut | null} */
    this.pendingCut = null;
    /** @type {string | null} */
    this.winnerId = null;
    /** @type {string[]} */
    this.eliminationOrder = []; // playerIds in order eliminated (first out -> last out)

    const shuffledPlayers = shuffle(options.players, this.rng);
    this.turnOrder = shuffledPlayers.map((p) => p.id);
    this.currentTurnIndex = 0;

    /** @type {Map<string, EnginePlayer>} */
    this.players = new Map();
    for (const p of shuffledPlayers) {
      this.players.set(p.id, {
        id: p.id,
        name: p.name,
        color: p.color ?? "#ef4444",
        avatar: p.avatar ?? "🕶️",
        alive: true,
        cutsSurvived: 0,
        eliminatedRound: null,
      });
    }

    /** @type {Wire[]} */
    this.wires = [];
    this._startNextBomb(0);
  }

  /** @returns {EnginePlayer[]} */
  getAlivePlayers() {
    return this.turnOrder
      .map((id) => this.players.get(id))
      .filter(/** @returns {player is EnginePlayer} */ (player) => Boolean(player && player.alive));
  }

  /** @returns {string | null} */
  getCurrentPlayerId() {
    if (this.state === EngineState.GAME_OVER) return null;
    return this.turnOrder[this.currentTurnIndex] ?? null;
  }

  /** @returns {EnginePlayer | null} */
  getCurrentPlayer() {
    const id = this.getCurrentPlayerId();
    return id ? (this.players.get(id) ?? null) : null;
  }

  /**
   * @param {number} startIndex
   * @returns {number}
   */
  _findNextAliveIndex(startIndex) {
    const len = this.turnOrder.length;
    for (let offset = 0; offset < len; offset++) {
      const idx = (startIndex + offset) % len;
      const p = this.players.get(this.turnOrder[idx]);
      if (p && p.alive) return idx;
    }
    return 0;
  }

  /** @param {number} preferredStartIndex */
  _startNextBomb(preferredStartIndex) {
    const alive = this.getAlivePlayers();
    if (alive.length <= 1) {
      this.state = EngineState.GAME_OVER;
      this.winnerId = alive[0]?.id ?? null;
      return;
    }

    this.roundNumber += 1;
    this.state = EngineState.PICKING_WIRE;
    this.hoveredWireId = null;
    this.pendingCut = null;
    this.currentTurnIndex = this._findNextAliveIndex(preferredStartIndex);

    // Wire count scales with alive players: alive + 1 wires (capped at 8 distinct colors)
    const wireCount = Math.min(alive.length + 1, WIRE_PALETTE.length);
    const chosenColors = shuffle(WIRE_PALETTE, this.rng).slice(0, wireCount);
    const boomIndex = Math.floor(this.rng() * wireCount);

    this.wires = chosenColors.map((c, idx) => ({
      id: `r${this.roundNumber}_${c.key}`,
      index: idx,
      key: c.key,
      name: c.name,
      hex: c.hex,
      dark: c.dark,
      light: c.light,
      cut: false,
      cutBy: null,
      isBoom: idx === boomIndex,
    }));
  }

  /**
   * @param {string} playerId
   * @param {string} wireId
   * @returns {HoverWireResult}
   */
  hoverWire(playerId, wireId) {
    if (this.state !== EngineState.PICKING_WIRE) return { status: "ignored" };
    if (playerId !== this.getCurrentPlayerId()) return { status: "not_your_turn" };
    const wire = this.wires.find((w) => w.id === wireId);
    if (!wire || wire.cut) return { status: "invalid_wire" };

    this.hoveredWireId = wire.id;
    return { status: "hovered", wire };
  }

  /**
   * @param {string} playerId
   * @param {string} wireId
   * @returns {CutWireResult}
   */
  cutWire(playerId, wireId) {
    if (this.state !== EngineState.PICKING_WIRE) return { status: "ignored" };
    if (playerId !== this.getCurrentPlayerId()) return { status: "not_your_turn" };
    const wire = this.wires.find((w) => w.id === wireId);
    if (!wire || wire.cut) return { status: "invalid_wire" };

    const player = this.players.get(playerId);
    wire.cut = true;
    wire.cutBy = playerId;
    this.hoveredWireId = wire.id;
    this.state = EngineState.RESOLVING_CUT;
    this.pendingCut = {
      playerId,
      wireId: wire.id,
      isBoom: wire.isBoom,
    };

    return {
      status: "cut",
      player,
      wire,
      isBoom: wire.isBoom,
      remainingUncut: this.wires.filter((w) => !w.cut).length,
    };
  }

  /**
   * Called by the console after the suspense (and countdown/explosion if boom) animation finishes.
   * @returns {ResolutionOutcome}
   */
  completeResolution() {
      if (this.state !== EngineState.RESOLVING_CUT || !this.pendingCut) {
        return { status: "ignored" };
      }

      const { playerId, wireId, isBoom } = this.pendingCut;
      const player = this.players.get(playerId);
      const wire = this.wires.find((w) => w.id === wireId);
      const nextIndexAfterCurrent = (this.currentTurnIndex + 1) % this.turnOrder.length;
      this.pendingCut = null;

      if (!isBoom) {
        if (player) player.cutsSurvived += 1;
        const remainingUncut = this.wires.filter((w) => !w.cut).length;
        if (remainingUncut <= 1) {
          // Only the live wire remains -> bomb defused! Spawn a fresh bomb & pick a new live wire.
          this._startNextBomb(nextIndexAfterCurrent);
          return {
            status: "defused_new_bomb",
            roundNumber: this.roundNumber,
            nextPlayer: this.getCurrentPlayer(),
          };
        }
        this.state = EngineState.PICKING_WIRE;
        this.hoveredWireId = null;
        this.currentTurnIndex = this._findNextAliveIndex(nextIndexAfterCurrent);
        return {
          status: "next_turn",
          nextPlayer: this.getCurrentPlayer(),
        };
      }

      // BOOM! Eliminate the player who cut the live wire
      if (player && player.alive) {
        player.alive = false;
        player.eliminatedRound = this.roundNumber;
        this.eliminationOrder.push(playerId);
      }

      const alive = this.getAlivePlayers();
      if (alive.length <= 1) {
        this.state = EngineState.GAME_OVER;
        this.winnerId = alive[0]?.id ?? null;
        this.hoveredWireId = null;
        return {
          status: "game_over",
          eliminatedPlayer: player,
          wire,
          winner: alive[0] ?? null,
          standings: this.getStandings(),
        };
      }

      // Start a brand-new bomb with the remaining players!
      this._startNextBomb(nextIndexAfterCurrent);
      return {
        status: "new_bomb",
        eliminatedPlayer: player,
        wire,
        roundNumber: this.roundNumber,
        nextPlayer: this.getCurrentPlayer(),
      };
    }

    /** @returns {StandingEntry[]} */
    getStandings() {
      // Winner first, then eliminated in reverse order (last eliminated = 2nd place)
      const alive = this.getAlivePlayers();
      const eliminatedReversed = [...this.eliminationOrder]
        .reverse()
        .map((id) => this.players.get(id))
        .filter(/** @returns {player is EnginePlayer} */ (player) => Boolean(player));

      const ordered = [...alive, ...eliminatedReversed];
      return ordered.map((p, idx) => ({
        rank: idx + 1,
        id: p.id,
        name: p.name,
        color: p.color,
        avatar: p.avatar,
        alive: p.alive,
        cutsSurvived: p.cutsSurvived,
        eliminatedRound: p.eliminatedRound,
      }));
    }

    /**
     * Safe public wire list (never leaks isBoom to controllers!)
     * @returns {PublicWire[]}
     */
    getPublicWires() {
      return this.wires.map((w) => ({
        id: w.id,
        index: w.index,
        key: w.key,
        name: w.name,
        hex: w.hex,
        dark: w.dark,
        light: w.light,
        cut: w.cut,
        cutBy: w.cutBy,
      }));
    }
  }
