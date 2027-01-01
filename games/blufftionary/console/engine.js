/**
 * @typedef {import("../types.js").DefinitionOption} DefinitionOption
 * @typedef {import("../types.js").EnginePhase} EnginePhase
 * @typedef {import("../types.js").EnginePlayer} EnginePlayer
 * @typedef {import("../types.js").EngineSnapshot} EngineSnapshot
 * @typedef {import("../types.js").GameMode} GameMode
 * @typedef {import("../types.js").RevealBeat} RevealBeat
 * @typedef {import("../types.js").SubmissionResult} SubmissionResult
 * @typedef {import("../types.js").VoteResult} VoteResult
 * @typedef {import("../types.js").WordPrompt} WordPrompt
 */

export const EnginePhaseValue = Object.freeze({
  WRITING: /** @type {EnginePhase} */ ("writing"),
  READING: /** @type {EnginePhase} */ ("reading"),
  VOTING: /** @type {EnginePhase} */ ("voting"),
  REVEALING: /** @type {EnginePhase} */ ("revealing"),
  ROUND_SUMMARY: /** @type {EnginePhase} */ ("round_summary"),
  GAME_OVER: /** @type {EnginePhase} */ ("game_over"),
});

export const GameModeValue = Object.freeze({
  TARGET_SCORE: /** @type {GameMode} */ ("target_score"),
  FIXED_ROUNDS: /** @type {GameMode} */ ("fixed_rounds"),
});

export const MINIMUM_PLAYERS = 2;
export const MAXIMUM_PLAYERS = 10;
export const PRO_MAXIMUM_PLAYERS = 60;
export const POINTS_PER_FOOLED_PLAYER = 1;
export const POINTS_FOR_REAL_DEFINITION = 2;
export const READING_SECONDS_PER_WORD = 2;
export const READING_BASE_SECONDS = 3;
export const MAXIMUM_DEFINITION_LENGTH = 180;
export const TARGET_SCORE_OPTIONS = Object.freeze([10, 15, 20, 40, 50]);
export const FIXED_ROUND_OPTIONS = Object.freeze([3, 4, 5, 6, 8, 10]);
export const OPTION_LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/**
 * Round score values cleanly so fractional Super Party scores never show float noise.
 * @param {number} value
 * @returns {number}
 */
function roundScore(value) {
  return Math.round(value * 100) / 100;
}

/**
 * Uniformly format both player bluffs and real definitions so punctuation and
 * capitalization never give away which definition is real.
 * @param {string} rawText
 * @returns {string}
 */
export function normalizeDefinitionText(rawText) {
  const collapsed = String(rawText ?? "")
    .trim()
    .replace(/\s+/g, " ")
    .replace(/\.+$/, "")
    .trim();

  if (!collapsed) {
    return "";
  }
  return collapsed.charAt(0).toUpperCase() + collapsed.slice(1);
}

/**
 * Scale reading time by 2 seconds per word + 3 seconds base.
 * @param {string} definitionText
 * @returns {number}
 */
export function computeReadingDurationSeconds(definitionText) {
  const words = String(definitionText ?? "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  return words.length * READING_SECONDS_PER_WORD + READING_BASE_SECONDS;
}

/**
 * Pure state machine for Blufftionary.
 */
export class BlufftionaryEngine {
  /**
   * @param {{
   *   players: Array<{ id: string; name: string; color: string }>;
   *   mode?: GameMode;
   *   targetScore?: number;
   *   totalRounds?: number;
   *   maximumPlayers?: number;
   *   writersPerRound?: number | null;
   *   writerGroupCount?: number | null;
   *   random?: () => number;
   * }} options
   */
  constructor(options) {
    this.mode = options.mode ?? GameModeValue.TARGET_SCORE;
    this.targetScore = options.targetScore ?? 15;
    this.totalRounds = options.totalRounds ?? 5;
    this.maximumPlayers =
      typeof options.maximumPlayers === "number" && options.maximumPlayers >= MINIMUM_PLAYERS
        ? Math.floor(options.maximumPlayers)
        : MAXIMUM_PLAYERS;
    this.writersPerRound =
      typeof options.writersPerRound === "number" && options.writersPerRound >= 2
        ? Math.floor(options.writersPerRound)
        : null;
    this.writerGroupCount =
      typeof options.writerGroupCount === "number" && options.writerGroupCount >= 2
        ? Math.floor(options.writerGroupCount)
        : null;
    this.random = options.random ?? Math.random;

    /** @type {EnginePlayer[]} */
    this.players = options.players
      .slice(0, this.maximumPlayers)
      .map((player) => ({
        id: player.id,
        name: player.name,
        color: player.color,
        score: 0,
        roundDelta: 0,
        connected: true,
      }));

    /** @type {string[][]} */
    this.writerGroups = [];
    if (this.writerGroupCount !== null && this.players.length >= 2) {
      const groupCount = Math.min(this.writerGroupCount, this.players.length);
      const baseSize = Math.floor(this.players.length / groupCount);
      const remainder = this.players.length % groupCount;
      let cursor = 0;
      for (let groupIndex = 0; groupIndex < groupCount; groupIndex += 1) {
        const size = baseSize + (groupIndex < remainder ? 1 : 0);
        this.writerGroups.push(
          this.players.slice(cursor, cursor + size).map((player) => player.id)
        );
        cursor += size;
      }
    }

    const usesRotatingGroups =
      this.writerGroups.length > 1 ||
      (this.writersPerRound !== null && this.writersPerRound < this.players.length);
    if (usesRotatingGroups) {
      this.mode = GameModeValue.FIXED_ROUNDS;
    }

    /** @type {string[]} */
    this.activeWriterIds = [];
    this.writerCursor = 0;

    /** @type {EnginePhase} */
    this.phase = EnginePhaseValue.WRITING;
    this.roundNumber = 0;
    this.currentWord = "";
    this.realDefinition = "";

    /** @type {Map<string, string>} */
    this.submissions = new Map();
    /** @type {Map<string, string>} */
    this.votes = new Map();
    /** @type {DefinitionOption[]} */
    this.options = [];

    this.readingIndex = 0;
    this.readingTotalSeconds = READING_BASE_SECONDS;
    this.readingRemainingSeconds = READING_BASE_SECONDS;
    this.readingPaused = false;

    /** @type {RevealBeat[]} */
    this.revealBeats = [];
    this.revealIndex = 0;
    /** @type {"votes" | "author"} */
    this.revealStage = "votes";

    /** @type {string[]} */
    this.winnerIds = [];
  }

  /**
   * @param {string} playerId
   * @returns {EnginePlayer | undefined}
   */
  findPlayer(playerId) {
    return this.players.find((player) => player.id === playerId);
  }

  /**
   * Return all players who are currently connected.
   * @returns {EnginePlayer[]}
   */
  getConnectedPlayers() {
    return this.players.filter((player) => player.connected);
  }

  /**
   * Begin a new round with a fresh obscure word prompt (no writing timer).
   * @param {WordPrompt} prompt
   */
  startRound(prompt) {
    this.roundNumber += 1;
    this.currentWord = prompt.word;
    this.realDefinition = normalizeDefinitionText(prompt.definition);
    this.submissions.clear();
    this.votes.clear();
    this.options = [];
    this.readingIndex = 0;
    this.readingTotalSeconds = READING_BASE_SECONDS;
    this.readingRemainingSeconds = READING_BASE_SECONDS;
    this.readingPaused = false;
    this.revealBeats = [];
    this.revealIndex = 0;
    this.revealStage = "votes";
    this.winnerIds = [];

    for (const player of this.players) {
      player.roundDelta = 0;
    }

    if (this.writerGroups.length > 1) {
      const groupIndex = (this.roundNumber - 1) % this.writerGroups.length;
      this.activeWriterIds = [...this.writerGroups[groupIndex]];
    } else if (
      this.writersPerRound !== null &&
      this.writersPerRound < this.players.length
    ) {
      const count = Math.min(this.writersPerRound, this.players.length);
      /** @type {string[]} */
      const chosen = [];
      for (let offset = 0; offset < count; offset += 1) {
        const index = (this.writerCursor + offset) % this.players.length;
        chosen.push(this.players[index].id);
      }
      this.activeWriterIds = chosen;
      this.writerCursor = (this.writerCursor + count) % this.players.length;
    } else {
      this.activeWriterIds = this.players.map((player) => player.id);
    }

    this.phase = EnginePhaseValue.WRITING;
  }

  /**
   * Submit a player's fake definition for the current word.
   * Automatically moves to one-by-one reading once everyone has submitted.
   * @param {string} playerId
   * @param {string} rawDefinition
   * @returns {SubmissionResult}
   */
  submitDefinition(playerId, rawDefinition) {
    if (this.phase !== EnginePhaseValue.WRITING) {
      return { ok: false, reason: "not_writing", allSubmitted: false };
    }

    const player = this.findPlayer(playerId);
    if (!player) {
      return { ok: false, reason: "unknown_player", allSubmitted: false };
    }

    if (!this.activeWriterIds.includes(playerId)) {
      return { ok: false, reason: "not_active_writer", allSubmitted: false };
    }

    if (this.submissions.has(playerId)) {
      return { ok: false, reason: "already_submitted", allSubmitted: false };
    }

    const normalized = normalizeDefinitionText(rawDefinition);
    if (!normalized) {
      return { ok: false, reason: "empty_definition", allSubmitted: false };
    }

    if (normalized.length > MAXIMUM_DEFINITION_LENGTH) {
      return { ok: false, reason: "definition_too_long", allSubmitted: false };
    }

    player.connected = true;
    this.submissions.set(playerId, normalized);

    const connectedActiveWriterIds = this.activeWriterIds.filter(
      (writerId) => this.findPlayer(writerId)?.connected
    );
    const allSubmitted =
      connectedActiveWriterIds.length > 0 &&
      connectedActiveWriterIds.every((writerId) =>
        this.submissions.has(writerId)
      );
    if (allSubmitted) {
      this.beginReadingPhase();
    }

    return { ok: true, allSubmitted };
  }

  /**
   * Shuffle all submitted definitions with the real definition and begin
   * showing them one by one with scaled reading time.
   */
  beginReadingPhase() {
    /** @type {DefinitionOption[]} */
    const combinedOptions = [];

    for (const player of this.players) {
      const text = this.submissions.get(player.id);
      if (text) {
        combinedOptions.push({
          id: `player_${player.id}`,
          text,
          authorId: player.id,
          authorName: player.name,
          isReal: false,
        });
      }
    }

    combinedOptions.push({
      id: "real_definition",
      text: this.realDefinition,
      authorId: null,
      authorName: null,
      isReal: true,
    });

    // Fisher-Yates shuffle
    for (let index = combinedOptions.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(this.random() * (index + 1));
      const temporary = combinedOptions[index];
      combinedOptions[index] = combinedOptions[swapIndex];
      combinedOptions[swapIndex] = temporary;
    }

    this.options = combinedOptions;
    this.readingIndex = 0;
    this.readingPaused = false;
    this.setReadingTimerForCurrentOption();
    this.phase = EnginePhaseValue.READING;
  }

  setReadingTimerForCurrentOption() {
    const activeOption = this.options[this.readingIndex];
    const duration = activeOption
      ? computeReadingDurationSeconds(activeOption.text)
      : READING_BASE_SECONDS;
    this.readingTotalSeconds = duration;
    this.readingRemainingSeconds = duration;
  }

  /**
   * Advance the reading countdown clock during the one-by-one reading phase.
   * @param {number} deltaSeconds
   * @returns {{ advancedToNextOption: boolean; enteredVoting: boolean }}
   */
  tickReading(deltaSeconds) {
    if (
      this.phase !== EnginePhaseValue.READING ||
      this.readingPaused ||
      !Number.isFinite(deltaSeconds) ||
      deltaSeconds <= 0
    ) {
      return { advancedToNextOption: false, enteredVoting: false };
    }

    this.readingRemainingSeconds = Math.max(
      0,
      this.readingRemainingSeconds - deltaSeconds
    );
    if (this.readingRemainingSeconds <= 0) {
      return this.advanceReading();
    }

    return { advancedToNextOption: false, enteredVoting: false };
  }

  /**
   * Move to the next definition during one-by-one reading, or enter voting
   * once every definition has been read.
   * @returns {{ advancedToNextOption: boolean; enteredVoting: boolean }}
   */
  advanceReading() {
    if (this.phase !== EnginePhaseValue.READING) {
      return { advancedToNextOption: false, enteredVoting: false };
    }

    if (this.readingIndex + 1 < this.options.length) {
      this.readingIndex += 1;
      this.setReadingTimerForCurrentOption();
      return { advancedToNextOption: true, enteredVoting: false };
    }

    this.votes.clear();
    this.phase = EnginePhaseValue.VOTING;
    return { advancedToNextOption: false, enteredVoting: true };
  }

  /**
   * Toggle pause state while reading definitions one by one.
   * @returns {boolean}
   */
  toggleReadingPaused() {
    this.readingPaused = !this.readingPaused;
    return this.readingPaused;
  }

  /**
   * Return the voting choices visible to a specific player (never includes their own definition).
   * Labels match the exact global letter shown on the TV screen.
   * @param {string} playerId
   * @returns {Array<{ id: string; label: string; text: string }>}
   */
  getVotingOptionsForPlayer(playerId) {
    /** @type {Array<{ id: string; label: string; text: string }>} */
    const visible = [];
    this.options.forEach((option, index) => {
      if (option.authorId === playerId) {
        return;
      }
      const label = OPTION_LETTERS[index] ?? String(index + 1);
      visible.push({
        id: option.id,
        label,
        text: option.text,
      });
    });
    return visible;
  }

  /**
   * Lock in a player's vote during the voting phase.
   * Automatically begins the dramatic reveal once every player locks in.
   * @param {string} playerId
   * @param {string} optionId
   * @returns {VoteResult}
   */
  lockVote(playerId, optionId) {
    if (this.phase !== EnginePhaseValue.VOTING) {
      return { ok: false, reason: "not_voting", allVoted: false };
    }

    const player = this.findPlayer(playerId);
    if (!player) {
      return { ok: false, reason: "unknown_player", allVoted: false };
    }

    if (this.votes.has(playerId)) {
      return { ok: false, reason: "already_voted", allVoted: false };
    }

    const targetOption = this.options.find((option) => option.id === optionId);
    if (!targetOption) {
      return { ok: false, reason: "unknown_option", allVoted: false };
    }

    if (targetOption.authorId === playerId) {
      return { ok: false, reason: "cannot_vote_for_self", allVoted: false };
    }

    player.connected = true;
    this.votes.set(playerId, optionId);

    const connectedPlayers = this.getConnectedPlayers();
    const allVoted =
      connectedPlayers.length > 0 &&
      connectedPlayers.every((member) => this.votes.has(member.id));
    if (allVoted) {
      this.beginRevealPhase();
    }

    return { ok: true, allVoted };
  }

  /**
   * Build the ordered dramatic reveal sequence:
   * 1. Each player bluff that fooled at least one voter (fewest -> most fooled).
   * 2. The REAL definition finale (+2 points to everyone who guessed it).
   */
  beginRevealPhase() {
    /** @type {Map<string, string[]>} */
    const votersByOptionId = new Map();
    for (const option of this.options) {
      votersByOptionId.set(option.id, []);
    }
    for (const [voterId, optionId] of this.votes.entries()) {
      const voterList = votersByOptionId.get(optionId);
      if (voterList) {
        voterList.push(voterId);
      }
    }

    /** @type {RevealBeat[]} */
    const bluffBeats = [];
    /** @type {RevealBeat | null} */
    let realBeat = null;

    for (const option of this.options) {
      const voterIds = votersByOptionId.get(option.id) ?? [];
      const voterNames = voterIds.map(
        (voterId) => this.findPlayer(voterId)?.name ?? "Player"
      );

      if (option.isReal) {
        /** @type {Record<string, number>} */
        const pointsAwardedByPlayerId = {};
        for (const voterId of voterIds) {
          pointsAwardedByPlayerId[voterId] = POINTS_FOR_REAL_DEFINITION;
        }
        realBeat = {
          optionId: option.id,
          text: option.text,
          isReal: true,
          authorId: null,
          authorName: null,
          voterIds,
          voterNames,
          pointsAwardedByPlayerId,
        };
      } else if (voterIds.length > 0 && option.authorId) {
        const nonWritersCount = Math.max(
          0,
          this.players.length - this.activeWriterIds.length
        );
        const scaledPoints = roundScore(
          (voterIds.length * POINTS_PER_FOOLED_PLAYER) / (nonWritersCount + 1)
        );
        /** @type {Record<string, number>} */
        const pointsAwardedByPlayerId = {
          [option.authorId]: scaledPoints,
        };
        bluffBeats.push({
          optionId: option.id,
          text: option.text,
          isReal: false,
          authorId: option.authorId,
          authorName: option.authorName,
          voterIds,
          voterNames,
          pointsAwardedByPlayerId,
        });
      }
    }

    // Escalate drama: smaller bluffs first, biggest crowd-fooler right before the truth
    bluffBeats.sort((left, right) => left.voterIds.length - right.voterIds.length);

    this.revealBeats = realBeat ? [...bluffBeats, realBeat] : bluffBeats;
    this.revealIndex = 0;
    this.revealStage = "votes";
    this.phase = EnginePhaseValue.REVEALING;
  }

  /**
   * Step the dramatic reveal forward:
   * - "votes" -> "author" (awards points live for the current card!)
   * - "author" -> next beat's "votes" OR finishes the round / ends the game.
   * @returns {{
   *   transition: "revealed_author" | "next_beat" | "round_summary" | "game_over" | "noop";
   *   beat?: RevealBeat;
   * }}
   */
  advanceReveal() {
    if (this.phase !== EnginePhaseValue.REVEALING) {
      return { transition: "noop" };
    }

    const currentBeat = this.revealBeats[this.revealIndex];
    if (!currentBeat) {
      return this.finishRound();
    }

    if (this.revealStage === "votes") {
      this.revealStage = "author";
      for (const [playerId, points] of Object.entries(
        currentBeat.pointsAwardedByPlayerId
      )) {
        const player = this.findPlayer(playerId);
        if (player) {
          player.score = roundScore(player.score + points);
          player.roundDelta = roundScore(player.roundDelta + points);
        }
      }
      return { transition: "revealed_author", beat: currentBeat };
    }

    if (this.revealIndex + 1 < this.revealBeats.length) {
      this.revealIndex += 1;
      this.revealStage = "votes";
      return {
        transition: "next_beat",
        beat: this.revealBeats[this.revealIndex],
      };
    }

    return this.finishRound();
  }

  /**
   * Determine whether the match is over or moves to round summary.
   * Higher score wins; ties occur only when multiple players share the exact top score.
   * @returns {{ transition: "round_summary" | "game_over" }}
   */
  finishRound() {
    const highestScore = this.players.reduce(
      (best, player) => Math.max(best, player.score),
      0
    );

    const reachedTargetScore =
      this.mode === GameModeValue.TARGET_SCORE &&
      highestScore >= this.targetScore;
    const finishedAllRounds =
      this.mode === GameModeValue.FIXED_ROUNDS &&
      this.roundNumber >= this.totalRounds;

    if (reachedTargetScore || finishedAllRounds) {
      this.winnerIds = this.players
        .filter((player) => player.score === highestScore)
        .map((player) => player.id);
      this.phase = EnginePhaseValue.GAME_OVER;
      return { transition: "game_over" };
    }

    this.phase = EnginePhaseValue.ROUND_SUMMARY;
    return { transition: "round_summary" };
  }

  /**
   * Mark a player as disconnected without removing their seat, score, submission,
   * or vote so they can seamlessly rejoin later while preventing waiting phases
   * from stalling.
   * @param {string} playerId
   */
  handlePlayerDisconnected(playerId) {
    const player = this.findPlayer(playerId);
    if (!player || !player.connected) {
      return;
    }

    player.connected = false;
    const connectedPlayers = this.getConnectedPlayers();
    if (connectedPlayers.length === 0) {
      return;
    }

    if (this.phase === EnginePhaseValue.WRITING) {
      const connectedActiveWriterIds = this.activeWriterIds.filter(
        (writerId) => this.findPlayer(writerId)?.connected
      );
      const allSubmitted = connectedActiveWriterIds.every((writerId) =>
        this.submissions.has(writerId)
      );
      if (allSubmitted && this.submissions.size > 0) {
        this.beginReadingPhase();
      }
    } else if (this.phase === EnginePhaseValue.VOTING) {
      const allVoted = connectedPlayers.every((member) =>
        this.votes.has(member.id)
      );
      if (allVoted) {
        this.beginRevealPhase();
      }
    }
  }

  /**
   * Restore a previously disconnected player back into the active match,
   * preserving their exact score, seat, submission, and vote.
   * @param {string} playerId
   * @param {string} [name]
   * @returns {boolean}
   */
  handlePlayerReconnected(playerId, name) {
    const player = this.findPlayer(playerId);
    if (!player) {
      return false;
    }
    player.connected = true;
    if (typeof name === "string" && name.trim()) {
      player.name = name.trim();
    }
    return true;
  }

  /**
   * @returns {EngineSnapshot}
   */
  getSnapshot() {
    return {
      phase: this.phase,
      mode: this.mode,
      targetScore: this.targetScore,
      totalRounds: this.totalRounds,
      roundNumber: this.roundNumber,
      currentWord: this.currentWord,
      realDefinition: this.realDefinition,
      players: this.players.map((player) => ({ ...player })),
      activeWriterIds: [...this.activeWriterIds],
      writersPerRound: this.writersPerRound,
      submittedPlayerIds: Array.from(this.submissions.keys()),
      votedPlayerIds: Array.from(this.votes.keys()),
      options: this.options.map((option) => ({ ...option })),
      readingIndex: this.readingIndex,
      readingRemainingSeconds: this.readingRemainingSeconds,
      readingTotalSeconds: this.readingTotalSeconds,
      readingPaused: this.readingPaused,
      revealBeats: this.revealBeats.map((beat) => ({
        ...beat,
        voterIds: [...beat.voterIds],
        voterNames: [...beat.voterNames],
        pointsAwardedByPlayerId: { ...beat.pointsAwardedByPlayerId },
      })),
      revealIndex: this.revealIndex,
      revealStage: this.revealStage,
      winnerIds: [...this.winnerIds],
    };
  }
}
