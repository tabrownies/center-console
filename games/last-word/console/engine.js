/**
 * @typedef {import("../types.js").ActiveChallenge} ActiveChallenge
 * @typedef {import("../types.js").CallWordResult} CallWordResult
 * @typedef {import("../types.js").CastVoteResult} CastVoteResult
 * @typedef {import("../types.js").ChallengeOutcome} ChallengeOutcome
 * @typedef {import("../types.js").EnginePhase} EnginePhase
 * @typedef {import("../types.js").EnginePlayer} EnginePlayer
 * @typedef {import("../types.js").EngineSnapshot} EngineSnapshot
 * @typedef {import("../types.js").WordEntry} WordEntry
 * @typedef {import("../types.js").WordSubmissionResult} WordSubmissionResult
 */

export const EnginePhaseValue = Object.freeze({
  PLAYING: /** @type {EnginePhase} */ ("playing"),
  VOTING: /** @type {EnginePhase} */ ("voting"),
  ROUND_OVER: /** @type {EnginePhase} */ ("round_over"),
});

export const DEFAULT_WIN_SCORE = 15;
export const MAXIMUM_PLAYERS = 12;
export const CHALLENGE_LOCKOUT_SECONDS = 5;
export const VOTE_TIMEOUT_SECONDS = 15;
export const MAXIMUM_WORD_LENGTH = 48;

/**
 * Normalize a submitted word for duplicate comparison (trim, collapse spaces, lowercase).
 * @param {string} rawWord
 * @returns {string}
 */
export function normalizeWord(rawWord) {
  return String(rawWord ?? "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

/**
 * Clean a submitted word for display while preserving user capitalization.
 * @param {string} rawWord
 * @returns {string}
 */
export function formatDisplayWord(rawWord) {
  return String(rawWord ?? "")
    .trim()
    .replace(/\s+/g, " ");
}

/**
 * Pure, framework-free state machine for Last Word.
 */
export class LastWordEngine {
  /**
   * @param {{
   *   players: Array<{ id: string; name: string; color: string; roundWins?: number }>;
   *   category: string;
   *   roundNumber?: number;
   *   winScore?: number;
   *   lockoutDurationSeconds?: number;
   *   voteTimeoutSeconds?: number;
   * }} options
   */
  constructor(options) {
    /** @type {EnginePhase} */
    this.phase = EnginePhaseValue.PLAYING;
    this.roundNumber = options.roundNumber ?? 1;
    this.category = options.category;
    this.winScore = options.winScore ?? DEFAULT_WIN_SCORE;
    this.lockoutDurationSeconds =
      options.lockoutDurationSeconds ?? CHALLENGE_LOCKOUT_SECONDS;
    this.voteTimeoutSeconds =
      options.voteTimeoutSeconds ?? VOTE_TIMEOUT_SECONDS;

    /** @type {EnginePlayer[]} */
    this.players = options.players
      .slice(0, MAXIMUM_PLAYERS)
      .map((player) => ({
        id: player.id,
        name: player.name,
        color: player.color,
        score: 0,
        roundWins: player.roundWins ?? 0,
      }));

    this.nextWordId = 1;
    /** @type {WordEntry | null} */
    this.currentWord = null;
    /** @type {WordEntry | null} */
    this.previousWordBeforeCurrent = null;
    /** @type {Record<string, number>} */
    this.scoresBeforeCurrentWord = this.captureScores();
    /** @type {WordEntry[]} */
    this.wordHistory = [];
    /** @type {Set<string>} */
    this.usedNormalizedWords = new Set();
    /** @type {Set<string>} */
    this.rejectedNormalizedWords = new Set();

    /** @type {string | null} */
    this.lockoutHolderId = null;
    this.lockoutRemainingSeconds = 0;

    /** @type {ActiveChallenge | null} */
    this.activeChallenge = null;
    /** @type {ChallengeOutcome | null} */
    this.lastChallengeOutcome = null;
    /** @type {string | null} */
    this.winnerId = null;
  }

  /**
   * Capture a shallow copy of every player's current score.
   * @returns {Record<string, number>}
   */
  captureScores() {
    /** @type {Record<string, number>} */
    const snapshot = {};
    for (const player of this.players) {
      snapshot[player.id] = player.score;
    }
    return snapshot;
  }

  /**
   * Restore every player's score from a captured snapshot.
   * @param {Record<string, number>} snapshot
   */
  restoreScores(snapshot) {
    for (const player of this.players) {
      if (typeof snapshot[player.id] === "number") {
        player.score = snapshot[player.id];
      }
    }
  }

  /**
   * @param {string} playerId
   * @returns {EnginePlayer | undefined}
   */
  findPlayer(playerId) {
    return this.players.find((player) => player.id === playerId);
  }

  /**
   * Submit a new answer for the current category.
   * @param {string} playerId
   * @param {string} rawWord
   * @returns {WordSubmissionResult}
   */
  submitWord(playerId, rawWord) {
    if (this.phase !== EnginePhaseValue.PLAYING) {
      return { ok: false, reason: "not_playing" };
    }

    const player = this.findPlayer(playerId);
    if (!player) {
      return { ok: false, reason: "unknown_player" };
    }

    if (this.lockoutRemainingSeconds > 0) {
      return { ok: false, reason: "locked_out" };
    }

    if (this.currentWord && this.currentWord.playerId === playerId) {
      return { ok: false, reason: "already_holder" };
    }

    const displayWord = formatDisplayWord(rawWord);
    const normalizedText = normalizeWord(rawWord);
    if (!normalizedText) {
      return { ok: false, reason: "empty_word" };
    }
    if (displayWord.length > MAXIMUM_WORD_LENGTH) {
      return { ok: false, reason: "word_too_long" };
    }
    if (this.usedNormalizedWords.has(normalizedText)) {
      return { ok: false, reason: "duplicate_word" };
    }
    if (this.rejectedNormalizedWords.has(normalizedText)) {
      return { ok: false, reason: "rejected_word" };
    }

    // Snapshot scores & previous word so a rejected challenge restores exact pre-word state
    this.scoresBeforeCurrentWord = this.captureScores();
    this.previousWordBeforeCurrent = this.currentWord
      ? { ...this.currentWord }
      : null;

    /** @type {WordEntry} */
    const wordEntry = {
      id: this.nextWordId++,
      text: displayWord,
      normalizedText,
      playerId: player.id,
      playerName: player.name,
      verified: false,
    };

    this.currentWord = wordEntry;
    this.usedNormalizedWords.add(normalizedText);
    this.wordHistory.push(wordEntry);
    this.lastChallengeOutcome = null;

    return { ok: true, wordEntry };
  }

  /**
   * Challenge the currently active word, freezing all bars for a room vote.
   * @param {string} challengerId
   * @param {number} wordId
   * @returns {CallWordResult}
   */
  callWord(challengerId, wordId) {
    if (this.phase !== EnginePhaseValue.PLAYING) {
      return { ok: false, reason: "not_playing" };
    }

    const challenger = this.findPlayer(challengerId);
    if (!challenger) {
      return { ok: false, reason: "unknown_player" };
    }

    if (this.lockoutRemainingSeconds > 0) {
      return { ok: false, reason: "locked_out" };
    }

    if (!this.currentWord) {
      return { ok: false, reason: "no_active_word" };
    }

    if (this.currentWord.id !== wordId) {
      return { ok: false, reason: "stale_word" };
    }

    if (this.currentWord.playerId === challengerId) {
      return { ok: false, reason: "cannot_call_own_word" };
    }

    if (this.currentWord.verified) {
      return { ok: false, reason: "already_verified" };
    }

    const eligibleVoterIds = this.players
      .filter((player) => player.id !== this.currentWord?.playerId)
      .map((player) => player.id);

    /** @type {ActiveChallenge} */
    const challenge = {
      wordEntry: { ...this.currentWord },
      challengerId: challenger.id,
      challengerName: challenger.name,
      eligibleVoterIds,
      votes: {},
      remainingSeconds: this.voteTimeoutSeconds,
    };

    this.activeChallenge = challenge;
    this.phase = EnginePhaseValue.VOTING;

    return { ok: true, challenge };
  }

  /**
   * Cast a vote during an active challenge.
   * @param {string} voterId
   * @param {boolean} counts
   * @returns {CastVoteResult}
   */
  castVote(voterId, counts) {
    if (this.phase !== EnginePhaseValue.VOTING || !this.activeChallenge) {
      return { ok: false, reason: "not_voting", resolved: false };
    }

    if (!this.activeChallenge.eligibleVoterIds.includes(voterId)) {
      return { ok: false, reason: "ineligible_voter", resolved: false };
    }

    if (Object.prototype.hasOwnProperty.call(this.activeChallenge.votes, voterId)) {
      return { ok: false, reason: "already_voted", resolved: false };
    }

    this.activeChallenge.votes[voterId] = Boolean(counts);

    const votesCastCount = Object.keys(this.activeChallenge.votes).length;
    if (votesCastCount >= this.activeChallenge.eligibleVoterIds.length) {
      const outcome = this.resolveChallenge();
      return { ok: true, resolved: true, outcome };
    }

    return { ok: true, resolved: false };
  }

  /**
   * Resolve the active challenge vote.
   * - Tie goes to the word holder (`validVotes >= invalidVotes`).
   * - Valid: scores stay unchanged and word holder gets `lockoutDurationSeconds` (5s).
   * - Rejected: all scores revert to `scoresBeforeCurrentWord`; if there was a previous
   *   holder, control returns to them with `lockoutDurationSeconds` (5s); if this was
   *   the first word of the round, no one gets a bonus and the floor opens back up.
   * @returns {ChallengeOutcome}
   */
  resolveChallenge() {
    if (!this.activeChallenge) {
      throw new Error("Cannot resolve challenge when no challenge is active");
    }

    const challenge = this.activeChallenge;
    let validVotes = 0;
    let invalidVotes = 0;
    for (const vote of Object.values(challenge.votes)) {
      if (vote) {
        validVotes += 1;
      } else {
        invalidVotes += 1;
      }
    }

    // Tie goes to the word holder
    const isValid = validVotes >= invalidVotes;

    /** @type {string | null} */
    let bonusHolderId = null;
    /** @type {string | null} */
    let bonusHolderName = null;
    let lockoutSeconds = 0;
    let revertedScores = false;

    if (isValid) {
      if (this.currentWord && this.currentWord.id === challenge.wordEntry.id) {
        this.currentWord.verified = true;
      }
      const historyItem = this.wordHistory.find(
        (entry) => entry.id === challenge.wordEntry.id
      );
      if (historyItem) {
        historyItem.verified = true;
      }

      bonusHolderId = challenge.wordEntry.playerId;
      bonusHolderName = challenge.wordEntry.playerName;
      lockoutSeconds = this.lockoutDurationSeconds;
      this.lockoutHolderId = bonusHolderId;
      this.lockoutRemainingSeconds = lockoutSeconds;
    } else {
      // Revert all scores to the exact amounts before the rejected word
      this.restoreScores(this.scoresBeforeCurrentWord);
      revertedScores = true;

      // Remove rejected word from valid history and prevent immediate resubmission
      this.usedNormalizedWords.delete(challenge.wordEntry.normalizedText);
      this.rejectedNormalizedWords.add(challenge.wordEntry.normalizedText);
      this.wordHistory = this.wordHistory.filter(
        (entry) => entry.id !== challenge.wordEntry.id
      );

      if (this.previousWordBeforeCurrent) {
        this.currentWord = {
          ...this.previousWordBeforeCurrent,
          verified: true,
        };
        this.previousWordBeforeCurrent = null;

        bonusHolderId = this.currentWord.playerId;
        bonusHolderName = this.currentWord.playerName;
        lockoutSeconds = this.lockoutDurationSeconds;
        this.lockoutHolderId = bonusHolderId;
        this.lockoutRemainingSeconds = lockoutSeconds;
      } else {
        // First word of the round rejected: no one gets the 5s bonus
        this.currentWord = null;
        this.lockoutHolderId = null;
        this.lockoutRemainingSeconds = 0;
      }
    }

    /** @type {ChallengeOutcome} */
    const outcome = {
      wordId: challenge.wordEntry.id,
      wordText: challenge.wordEntry.text,
      wordPlayerId: challenge.wordEntry.playerId,
      wordPlayerName: challenge.wordEntry.playerName,
      challengerId: challenge.challengerId,
      challengerName: challenge.challengerName,
      isValid,
      validVotes,
      invalidVotes,
      bonusHolderId,
      bonusHolderName,
      lockoutSeconds,
      revertedScores,
    };

    this.activeChallenge = null;
    this.lastChallengeOutcome = outcome;
    this.phase = EnginePhaseValue.PLAYING;

    return outcome;
  }

  /**
   * Advance the simulation clock by `deltaSeconds`.
   * @param {number} deltaSeconds
   * @returns {{
   *   challengeTimedOutOutcome?: ChallengeOutcome;
   *   winnerId?: string;
   * }}
   */
  tick(deltaSeconds) {
    if (!Number.isFinite(deltaSeconds) || deltaSeconds <= 0) {
      return {};
    }

    if (this.phase === EnginePhaseValue.VOTING && this.activeChallenge) {
      this.activeChallenge.remainingSeconds = Math.max(
        0,
        this.activeChallenge.remainingSeconds - deltaSeconds
      );
      if (this.activeChallenge.remainingSeconds <= 0) {
        const outcome = this.resolveChallenge();
        return { challengeTimedOutOutcome: outcome };
      }
      return {};
    }

    if (this.phase !== EnginePhaseValue.PLAYING) {
      return {};
    }

    if (this.lockoutRemainingSeconds > 0) {
      this.lockoutRemainingSeconds = Math.max(
        0,
        this.lockoutRemainingSeconds - deltaSeconds
      );
      if (this.lockoutRemainingSeconds <= 0) {
        this.lockoutHolderId = null;
      }
    }

    if (!this.currentWord) {
      return {};
    }

    const holderId = this.currentWord.playerId;
    const drainRatePerSecond = 1 / Math.max(1, this.players.length - 1);

    /** @type {EnginePlayer | null} */
    let winningPlayer = null;
    for (const player of this.players) {
      if (player.id === holderId) {
        player.score = Math.min(this.winScore, player.score + deltaSeconds);
        if (player.score >= this.winScore) {
          winningPlayer = player;
        }
      } else {
        player.score = Math.max(
          0,
          player.score - drainRatePerSecond * deltaSeconds
        );
      }
    }

    if (winningPlayer) {
      this.winnerId = winningPlayer.id;
      winningPlayer.roundWins += 1;
      this.lockoutHolderId = null;
      this.lockoutRemainingSeconds = 0;
      this.phase = EnginePhaseValue.ROUND_OVER;
      return { winnerId: winningPlayer.id };
    }

    return {};
  }

  /**
   * Handle a player disconnecting mid-round cleanly.
   * If they were an eligible voter who hadn't voted yet, remove them from eligible voters
   * and resolve the vote if everyone remaining has already voted.
   * @param {string} playerId
   * @returns {ChallengeOutcome | null}
   */
  handlePlayerDisconnected(playerId) {
    if (this.phase !== EnginePhaseValue.VOTING || !this.activeChallenge) {
      return null;
    }

    const hasAlreadyVoted = Object.prototype.hasOwnProperty.call(
      this.activeChallenge.votes,
      playerId
    );
    if (hasAlreadyVoted) {
      return null;
    }

    this.activeChallenge.eligibleVoterIds =
      this.activeChallenge.eligibleVoterIds.filter((id) => id !== playerId);

    const votesCastCount = Object.keys(this.activeChallenge.votes).length;
    if (votesCastCount >= this.activeChallenge.eligibleVoterIds.length) {
      return this.resolveChallenge();
    }

    return null;
  }

  /**
   * Return a clean serializable snapshot for console rendering and controller sync.
   * @returns {EngineSnapshot}
   */
  getSnapshot() {
    return {
      phase: this.phase,
      roundNumber: this.roundNumber,
      category: this.category,
      winScore: this.winScore,
      players: this.players.map((player) => ({ ...player })),
      currentWord: this.currentWord ? { ...this.currentWord } : null,
      wordHistory: this.wordHistory.map((entry) => ({ ...entry })),
      usedNormalizedWords: Array.from(this.usedNormalizedWords),
      rejectedNormalizedWords: Array.from(this.rejectedNormalizedWords),
      lockoutHolderId: this.lockoutHolderId,
      lockoutRemainingSeconds: this.lockoutRemainingSeconds,
      activeChallenge: this.activeChallenge
        ? {
            ...this.activeChallenge,
            wordEntry: { ...this.activeChallenge.wordEntry },
            eligibleVoterIds: [...this.activeChallenge.eligibleVoterIds],
            votes: { ...this.activeChallenge.votes },
          }
        : null,
      lastChallengeOutcome: this.lastChallengeOutcome
        ? { ...this.lastChallengeOutcome }
        : null,
      winnerId: this.winnerId,
    };
  }
}
