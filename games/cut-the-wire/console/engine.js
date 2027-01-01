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

const TEAM_AVATARS = ["🦊", "🐻", "🦁", "🐙", "🦈", "🦅", "🐉", "🐺", "🦖", "🐝"];
const TEAM_COLORS = [
  "#ef4444",
  "#3b82f6",
  "#22c55e",
  "#f59e0b",
  "#a855f7",
  "#06b6d4",
  "#ec4899",
  "#84cc16",
  "#f97316",
  "#14b8a6",
];

/**
 * Split players evenly into `groupCount` teams of size N or N-1.
 * @param {readonly EnginePlayerInput[]} players
 * @param {number} requestedGroupCount
 * @param {number | null} [livesOverride]
 * @param {() => number} [rng]
 * @returns {EnginePlayerInput[]}
 */
export function buildTeamSeats(
  players,
  requestedGroupCount,
  livesOverride = null,
  rng = Math.random
) {
  const maxGroups = Math.min(10, Math.max(2, players.length - 1));
  const groupCount = Math.max(2, Math.min(maxGroups, Math.floor(requestedGroupCount)));
  const shuffled = shuffle(players, rng);
  const baseSize = Math.floor(shuffled.length / groupCount);
  const remainder = shuffled.length % groupCount;

  /** @type {EnginePlayerInput[]} */
  const seats = [];
  let cursor = 0;
  for (let groupIndex = 0; groupIndex < groupCount; groupIndex += 1) {
    const size = baseSize + (groupIndex < remainder ? 1 : 0);
    const members = shuffled.slice(cursor, cursor + size);
    cursor += size;
    const lives =
      typeof livesOverride === "number" && livesOverride >= 1
        ? Math.floor(livesOverride)
        : size;
    seats.push({
      id: `team_${groupIndex + 1}`,
      name: `Team ${groupIndex + 1}`,
      color: TEAM_COLORS[groupIndex % TEAM_COLORS.length],
      avatar: TEAM_AVATARS[groupIndex % TEAM_AVATARS.length],
      memberIds: members.map((member) => member.id),
      lives,
    });
  }
  return seats;
}

export class CutTheWireEngine {
  /**
   * @param {{
   *   players: EnginePlayerInput[],
   *   livesPerSeat?: number,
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
    this.eliminationOrder = []; // seatIds in order eliminated (first out -> last out)
    /** @type {Map<string, string>} */
    this.playerToSeatId = new Map();
    /** @type {Map<string, string>} */
    this.activeGroupVotes = new Map();
    /** @type {Map<string, string>} */
    this.crowdVotes = new Map();

    const defaultLives =
      typeof options.livesPerSeat === "number" && options.livesPerSeat >= 1
        ? Math.floor(options.livesPerSeat)
        : 1;

    const shuffledPlayers = shuffle(options.players, this.rng);
    this.turnOrder = shuffledPlayers.map((p) => p.id);
    this.currentTurnIndex = 0;

    /** @type {Map<string, EnginePlayer>} */
    this.players = new Map();
    for (const p of shuffledPlayers) {
      const memberIds =
        Array.isArray(p.memberIds) && p.memberIds.length > 0
          ? [...p.memberIds]
          : [p.id];
      const startingLives =
        typeof p.lives === "number" && p.lives >= 1
          ? Math.floor(p.lives)
          : defaultLives;
      this.players.set(p.id, {
        id: p.id,
        name: p.name,
        color: p.color ?? "#ef4444",
        avatar: p.avatar ?? "🕶️",
        memberIds,
        lives: startingLives,
        maxLives: startingLives,
        alive: true,
        cutsSurvived: 0,
        eliminatedRound: null,
      });
      for (const memberId of memberIds) {
        this.playerToSeatId.set(memberId, p.id);
      }
    }

    /** @type {Wire[]} */
    this.wires = [];
    this._startNextBomb(0);
  }

  /** @param {string} playerId */
  getSeatForPlayer(playerId) {
    const seatId = this.playerToSeatId.get(playerId) ?? playerId;
    return this.players.get(seatId) ?? null;
  }

  /** @returns {boolean} */
  isCurrentTurnTeamVote() {
    const current = this.getCurrentPlayer();
    return Boolean(current && current.memberIds && current.memberIds.length > 1);
  }

  _clearTurnVotes() {
    this.activeGroupVotes.clear();
    this.crowdVotes.clear();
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
    this._clearTurnVotes();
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
   * Active group member votes for a wire on their team's turn (plurality wins).
   * @param {string} playerId
   * @param {string} wireId
   */
  castGroupVote(playerId, wireId) {
    if (this.state !== EngineState.PICKING_WIRE) return { status: "ignored" };
    const currentSeat = this.getCurrentPlayer();
    if (!currentSeat || !currentSeat.memberIds.includes(playerId)) {
      return { status: "not_your_turn" };
    }
    const wire = this.wires.find((w) => w.id === wireId);
    if (!wire || wire.cut) return { status: "invalid_wire" };

    this.activeGroupVotes.set(playerId, wire.id);
    const leaderWireId = this._getPluralityWireId(false);
    if (leaderWireId) {
      this.hoveredWireId = leaderWireId;
    }

    const allVoted = currentSeat.memberIds.every((memberId) =>
      this.activeGroupVotes.has(memberId)
    );
    return {
      status: "voted",
      wire,
      allVoted,
      leaderWireId,
      voteCount: this.activeGroupVotes.size,
      groupSize: currentSeat.memberIds.length,
    };
  }

  /**
   * Option B crowd pressure vote from any player NOT in the active seat.
   * @param {string} playerId
   * @param {string} wireId
   */
  castCrowdVote(playerId, wireId) {
    if (this.state !== EngineState.PICKING_WIRE) return { status: "ignored" };
    const currentSeat = this.getCurrentPlayer();
    if (currentSeat && currentSeat.memberIds.includes(playerId)) {
      return { status: "ignored" };
    }
    const wire = this.wires.find((w) => w.id === wireId);
    if (!wire || wire.cut) return { status: "invalid_wire" };

    this.crowdVotes.set(playerId, wire.id);
    return { status: "crowd_voted", wire };
  }

  /**
   * Compute the wire with the most active-group votes (random tiebreak).
   * @param {boolean} fallbackRandomUncut
   * @returns {string | null}
   */
  _getPluralityWireId(fallbackRandomUncut) {
    /** @type {Map<string, number>} */
    const counts = new Map();
    for (const wireId of this.activeGroupVotes.values()) {
      const wire = this.wires.find((w) => w.id === wireId && !w.cut);
      if (wire) {
        counts.set(wire.id, (counts.get(wire.id) ?? 0) + 1);
      }
    }

    let bestCount = 0;
    /** @type {string[]} */
    let topWires = [];
    for (const [wireId, count] of counts.entries()) {
      if (count > bestCount) {
        bestCount = count;
        topWires = [wireId];
      } else if (count === bestCount) {
        topWires.push(wireId);
      }
    }

    if (topWires.length > 0) {
      return topWires[Math.floor(this.rng() * topWires.length)] ?? topWires[0];
    }
    if (!fallbackRandomUncut) return null;
    const uncut = this.wires.filter((w) => !w.cut);
    if (uncut.length === 0) return null;
    return uncut[Math.floor(this.rng() * uncut.length)]?.id ?? uncut[0].id;
  }

  /**
   * Cut whichever uncut wire has the plurality of active-group votes.
   * @returns {CutWireResult}
   */
  resolveGroupVote() {
    if (this.state !== EngineState.PICKING_WIRE) return { status: "ignored" };
    const currentSeat = this.getCurrentPlayer();
    if (!currentSeat) return { status: "ignored" };
    const winningWireId = this._getPluralityWireId(true);
    if (!winningWireId) return { status: "ignored" };
    return this.cutWire(currentSeat.id, winningWireId);
  }

  getVoteTallies() {
    /** @type {Record<string, number>} */
    const activeVotesByWire = {};
    /** @type {Record<string, number>} */
    const crowdVotesByWire = {};
    for (const wireId of this.activeGroupVotes.values()) {
      activeVotesByWire[wireId] = (activeVotesByWire[wireId] ?? 0) + 1;
    }
    for (const wireId of this.crowdVotes.values()) {
      crowdVotesByWire[wireId] = (crowdVotesByWire[wireId] ?? 0) + 1;
    }
    const currentSeat = this.getCurrentPlayer();
    return {
      activeVotesByWire,
      crowdVotesByWire,
      activeVoteCount: this.activeGroupVotes.size,
      activeGroupSize: currentSeat?.memberIds.length ?? 1,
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
        this._clearTurnVotes();
        this.currentTurnIndex = this._findNextAliveIndex(nextIndexAfterCurrent);
        return {
          status: "next_turn",
          nextPlayer: this.getCurrentPlayer(),
        };
      }

      // BOOM! Active player/team loses 1 life; eliminated only when lives hit 0
      let eliminated = false;
      if (player && player.alive) {
        player.lives = Math.max(0, player.lives - 1);
        if (player.lives <= 0) {
          player.alive = false;
          player.eliminatedRound = this.roundNumber;
          this.eliminationOrder.push(playerId);
          eliminated = true;
        }
      }

      const alive = this.getAlivePlayers();
      if (alive.length <= 1) {
        this.state = EngineState.GAME_OVER;
        this.winnerId = alive[0]?.id ?? null;
        this.hoveredWireId = null;
        this._clearTurnVotes();
        return {
          status: "game_over",
          eliminatedPlayer: player,
          eliminated,
          livesRemaining: player?.lives ?? 0,
          wire,
          winner: alive[0] ?? null,
          standings: this.getStandings(),
        };
      }

      // Start a brand-new bomb with the surviving players/teams!
      this._startNextBomb(nextIndexAfterCurrent);
      return {
        status: "new_bomb",
        eliminatedPlayer: player,
        eliminated,
        livesRemaining: player?.lives ?? 0,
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
        memberIds: p.memberIds,
        lives: p.lives,
        maxLives: p.maxLives,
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
