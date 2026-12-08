/**
 * Pure zero-DOM game engine for "Rock Paper Scissors" (and the hidden
 * "Rock Paper Scissors Lizard Spock" Easter egg mode).
 *
 * Supports 2–128 players across:
 *   1. Vs. Computer (Last One Standing, with Losers-Only or Sudden-Death rules)
 *   2. Tournament Bracket (padded to 2^n with named bots, Synced or Fast Per-Match
 *      early rounds, and Center Stage Spotlight from Semifinals through Grand Final)
 */

export const GameMode = Object.freeze({
  VS_COMPUTER: "vs_computer",
  TOURNAMENT: "tournament",
});

export const EliminationRule = Object.freeze({
  LOSERS_ONLY: "losers_only",
  LOSERS_AND_TIES: "losers_and_ties",
});

export const EarlyRoundPacing = Object.freeze({
  SYNCED: "synced",
  PER_MATCH: "per_match",
});

export const FinalsFormat = Object.freeze({
  BEST_OF_1: "best_of_1",
  BEST_OF_3_FINAL: "best_of_3_final",
  BEST_OF_3_SEMIS_AND_FINAL: "best_of_3_semis_and_final",
});

export const ThrowChoice = Object.freeze({
  ROCK: "rock",
  PAPER: "paper",
  SCISSORS: "scissors",
  LIZARD: "lizard",
  SPOCK: "spock",
});

export const EngineStage = Object.freeze({
  PICKING: "picking",
  ROUND_COMPLETE: "round_complete",
  GAME_OVER: "game_over",
});

export const MatchStatus = Object.freeze({
  WAITING: "waiting",
  READY: "ready",
  DECIDED: "decided",
});

export const CLASSIC_CHOICES = Object.freeze([
  ThrowChoice.ROCK,
  ThrowChoice.PAPER,
  ThrowChoice.SCISSORS,
]);

export const LIZARD_SPOCK_CHOICES = Object.freeze([
  ThrowChoice.ROCK,
  ThrowChoice.PAPER,
  ThrowChoice.SCISSORS,
  ThrowChoice.LIZARD,
  ThrowChoice.SPOCK,
]);

export const CHOICE_LABELS = Object.freeze({
  [ThrowChoice.ROCK]: "Rock",
  [ThrowChoice.PAPER]: "Paper",
  [ThrowChoice.SCISSORS]: "Scissors",
  [ThrowChoice.LIZARD]: "Lizard",
  [ThrowChoice.SPOCK]: "Spock",
});

export const MATCHUP_RULES = Object.freeze({
  "rock>scissors": Object.freeze({
    verb: "crushes",
    headline: "CRUSHED!",
    animation: "crush",
  }),
  "rock>lizard": Object.freeze({
    verb: "crushes",
    headline: "SQUASHED!",
    animation: "crush",
  }),
  "paper>rock": Object.freeze({
    verb: "covers",
    headline: "WRAPPED!",
    animation: "wrap",
  }),
  "paper>spock": Object.freeze({
    verb: "disproves",
    headline: "DISPROVED!",
    animation: "disprove",
  }),
  "scissors>paper": Object.freeze({
    verb: "cuts",
    headline: "SNIPPED!",
    animation: "snip",
  }),
  "scissors>lizard": Object.freeze({
    verb: "decapitates",
    headline: "CHOPPED!",
    animation: "snip",
  }),
  "lizard>paper": Object.freeze({
    verb: "eats",
    headline: "CHOMPED!",
    animation: "chomp",
  }),
  "lizard>spock": Object.freeze({
    verb: "poisons",
    headline: "POISONED!",
    animation: "poison",
  }),
  "spock>scissors": Object.freeze({
    verb: "smashes",
    headline: "SMASHED!",
    animation: "vaporize",
  }),
  "spock>rock": Object.freeze({
    verb: "vaporizes",
    headline: "VAPORIZED!",
    animation: "vaporize",
  }),
});

const BOT_BASE_NAMES = Object.freeze([
  "Sir Boulder",
  "Sgt. Snips",
  "Origami Bot",
  "Paper Jam",
  "Captain Crush",
  "Clippy Prime",
  "Granite Greg",
  "Shears McGee",
  "Folio 9000",
  "Pebble Tron",
  "Blade Runner",
  "Parchment Pal",
  "Rumble Rock",
  "Crafty Cut",
  "Scroll Bot",
  "Iron Fist",
  "Snappy Steel",
  "Vellum Viper",
  "Cobble Core",
  "Razor Rick",
  "Cardstock Carl",
  "Basalt Barry",
  "Trimmer Tim",
  "Looseleaf Lou",
  "Quartz Quinn",
  "Shear Genius",
  "Papyrus Pete",
  "Gravel Gus",
  "Snip Snap",
  "Ream Machine",
  "Obsidian Otto",
  "Foil Fighter",
]);

export function getAvailableChoices(lizardSpockEnabled = false) {
  return lizardSpockEnabled ? LIZARD_SPOCK_CHOICES : CLASSIC_CHOICES;
}

export function getRevealBeatWords(lizardSpockEnabled = false) {
  return lizardSpockEnabled
    ? ["ROCK", "PAPER", "SCISSORS", "LIZARD", "SPOCK!"]
    : ["ROCK", "PAPER", "SCISSORS", "SHOOT!"];
}

export function pickRandomChoice(
  lizardSpockEnabled = false,
  randomNumberGenerator = Math.random
) {
  const choices = getAvailableChoices(lizardSpockEnabled);
  const index = Math.floor(randomNumberGenerator() * choices.length);
  return choices[Math.min(index, choices.length - 1)];
}

export function shuffleList(items, randomNumberGenerator = Math.random) {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(randomNumberGenerator() * (index + 1));
    [copy[index], copy[swapIndex]] = [copy[swapIndex], copy[index]];
  }
  return copy;
}

export function resolveThrowMatchup(firstChoice, secondChoice) {
  if (firstChoice === secondChoice) {
    return {
      winnerSide: "tie",
      winningChoice: firstChoice,
      losingChoice: secondChoice,
      verb: "ties",
      headline: "CLASH!",
      animation: "clash",
      summary: `${CHOICE_LABELS[firstChoice]} clashes with ${CHOICE_LABELS[secondChoice]}!`,
    };
  }

  const firstBeatsSecond = MATCHUP_RULES[`${firstChoice}>${secondChoice}`];
  if (firstBeatsSecond) {
    return {
      winnerSide: "first",
      winningChoice: firstChoice,
      losingChoice: secondChoice,
      verb: firstBeatsSecond.verb,
      headline: firstBeatsSecond.headline,
      animation: firstBeatsSecond.animation,
      summary: `${CHOICE_LABELS[firstChoice]} ${firstBeatsSecond.verb} ${CHOICE_LABELS[secondChoice]}!`,
    };
  }

  const secondBeatsFirst = MATCHUP_RULES[`${secondChoice}>${firstChoice}`];
  if (secondBeatsFirst) {
    return {
      winnerSide: "second",
      winningChoice: secondChoice,
      losingChoice: firstChoice,
      verb: secondBeatsFirst.verb,
      headline: secondBeatsFirst.headline,
      animation: secondBeatsFirst.animation,
      summary: `${CHOICE_LABELS[secondChoice]} ${secondBeatsFirst.verb} ${CHOICE_LABELS[firstChoice]}!`,
    };
  }

  throw new Error(`Invalid throw matchup: ${firstChoice} vs ${secondChoice}`);
}

export function nextPowerOfTwo(count) {
  let size = 2;
  while (size < count) {
    size *= 2;
  }
  return size;
}

export function getTournamentRoundName(roundSize) {
  if (roundSize <= 2) return "Grand Final";
  if (roundSize === 4) return "Semifinals";
  if (roundSize === 8) return "Quarterfinals";
  return `Round of ${roundSize}`;
}

export function createBotContestants(botCount) {
  const bots = [];
  for (let index = 0; index < botCount; index += 1) {
    const baseName = BOT_BASE_NAMES[index % BOT_BASE_NAMES.length];
    const generation = Math.floor(index / BOT_BASE_NAMES.length);
    const name = generation === 0 ? baseName : `${baseName} #${generation + 1}`;
    bots.push({
      id: `bot_${index + 1}`,
      name,
      isBot: true,
    });
  }
  return bots;
}

/**
 * Mode 1: Everyone plays simultaneously against the Computer.
 * Last player standing wins; if everyone left is wiped out or tied at the end,
 * the round redoes with the same survivors.
 */
export class VsComputerEngine {
  constructor(options) {
    if (!options?.players || options.players.length < 2) {
      throw new Error("Rock Paper Scissors requires at least 2 players");
    }
    if (options.players.length > 128) {
      throw new Error("Rock Paper Scissors supports at most 128 players");
    }

    this.mode = GameMode.VS_COMPUTER;
    this.eliminationRule =
      options.eliminationRule ?? EliminationRule.LOSERS_ONLY;
    this.lizardSpockEnabled = Boolean(options.lizardSpockEnabled);
    this.randomNumberGenerator = options.randomNumberGenerator ?? Math.random;

    this.roundNumber = 0;
    this.stage = EngineStage.PICKING;
    this.computerChoice = null;
    this.computerLocked = false;
    this.champion = null;
    this.lastRoundSummary = null;

    this.players = new Map();
    for (const player of options.players) {
      this.players.set(player.id, {
        id: player.id,
        name: player.name,
        alive: true,
        currentChoice: null,
        roundsSurvived: 0,
        eliminatedOnRound: null,
      });
    }

    this.startNextRound();
  }

  getAvailableChoices() {
    return getAvailableChoices(this.lizardSpockEnabled);
  }

  getAlivePlayers() {
    return Array.from(this.players.values()).filter((player) => player.alive);
  }

  getAllPlayers() {
    return Array.from(this.players.values());
  }

  getLockedCount() {
    return this.getAlivePlayers().filter((player) => player.currentChoice !== null)
      .length;
  }

  areAllAlivePlayersLocked() {
    const alivePlayers = this.getAlivePlayers();
    return (
      alivePlayers.length > 0 &&
      alivePlayers.every((player) => player.currentChoice !== null)
    );
  }

  startNextRound() {
    if (this.stage === EngineStage.GAME_OVER) return;
    this.roundNumber += 1;
    this.stage = EngineStage.PICKING;
    for (const player of this.players.values()) {
      player.currentChoice = null;
    }
    this.computerChoice = pickRandomChoice(
      this.lizardSpockEnabled,
      this.randomNumberGenerator
    );
    this.computerLocked = true;
  }

  submitChoice(playerId, choice) {
    if (this.stage !== EngineStage.PICKING) {
      return { accepted: false, reason: "not_picking", allLockedIn: false };
    }
    const player = this.players.get(playerId);
    if (!player || !player.alive) {
      return { accepted: false, reason: "not_alive", allLockedIn: false };
    }
    if (!this.getAvailableChoices().includes(choice)) {
      return { accepted: false, reason: "invalid_choice", allLockedIn: false };
    }
    if (player.currentChoice !== null) {
      return {
        accepted: false,
        reason: "already_locked",
        allLockedIn: this.areAllAlivePlayersLocked(),
      };
    }

    player.currentChoice = choice;
    return {
      accepted: true,
      allLockedIn: this.areAllAlivePlayersLocked(),
    };
  }

  autoFillMissingChoices() {
    if (this.stage !== EngineStage.PICKING) return;
    for (const player of this.getAlivePlayers()) {
      if (player.currentChoice === null) {
        player.currentChoice = pickRandomChoice(
          this.lizardSpockEnabled,
          this.randomNumberGenerator
        );
      }
    }
  }

  resolveRound() {
    if (this.stage !== EngineStage.PICKING) {
      return this.lastRoundSummary;
    }

    this.autoFillMissingChoices();
    const alivePlayers = this.getAlivePlayers();
    const computerChoice = this.computerChoice;

    const resultsByPlayerId = {};
    const wouldSurvive = [];
    const wouldBeEliminated = [];

    for (const player of alivePlayers) {
      const matchup = resolveThrowMatchup(player.currentChoice, computerChoice);
      let status = "tied";
      if (matchup.winnerSide === "first") {
        status = "won";
      } else if (matchup.winnerSide === "second") {
        status = "lost";
      }

      const eliminatedByRule =
        status === "lost" ||
        (this.eliminationRule === EliminationRule.LOSERS_AND_TIES &&
          status === "tied");

      const entry = {
        playerId: player.id,
        playerName: player.name,
        playerChoice: player.currentChoice,
        computerChoice,
        status,
        matchup,
        eliminated: eliminatedByRule,
      };
      resultsByPlayerId[player.id] = entry;

      if (eliminatedByRule) {
        wouldBeEliminated.push(player);
      } else {
        wouldSurvive.push(player);
      }
    }

    let outcome = "eliminations";
    let eliminatedIds = [];
    let survivorIds = [];

    if (wouldSurvive.length === 0) {
      // Total wipeout or final-round tie under Sudden Death -> everyone stays in and redoes!
      outcome = "redo_wipeout";
      survivorIds = alivePlayers.map((player) => player.id);
      for (const entry of Object.values(resultsByPlayerId)) {
        entry.eliminated = false;
      }
      this.stage = EngineStage.ROUND_COMPLETE;
    } else if (wouldBeEliminated.length === 0) {
      // Nobody lost (all won or tied under Losers-Only) -> redo / continue with same survivors!
      outcome = "redo_no_eliminations";
      survivorIds = alivePlayers.map((player) => player.id);
      this.stage = EngineStage.ROUND_COMPLETE;
    } else {
      for (const player of wouldBeEliminated) {
        player.alive = false;
        player.eliminatedOnRound = this.roundNumber;
      }
      for (const player of wouldSurvive) {
        player.roundsSurvived += 1;
      }
      eliminatedIds = wouldBeEliminated.map((player) => player.id);
      survivorIds = wouldSurvive.map((player) => player.id);

      if (wouldSurvive.length === 1) {
        outcome = "champion";
        this.champion = wouldSurvive[0];
        this.stage = EngineStage.GAME_OVER;
      } else {
        outcome = "eliminations";
        this.stage = EngineStage.ROUND_COMPLETE;
      }
    }

    this.lastRoundSummary = {
      roundNumber: this.roundNumber,
      computerChoice,
      outcome,
      aliveBeforeCount: alivePlayers.length,
      survivorIds,
      eliminatedIds,
      champion: this.champion,
      resultsByPlayerId,
    };

    return this.lastRoundSummary;
  }
}

/**
 * Mode 2: Single-elimination tournament bracket padded to 2^n (2..128) with bots.
 * Supports Synced or Per-Match early rounds and zooms into Center Stage Spotlight
 * from Semifinals (4 players left) through the Grand Final.
 */
export class TournamentEngine {
  constructor(options) {
    if (!options?.players || options.players.length < 2) {
      throw new Error("Tournament mode requires at least 2 human players");
    }
    if (options.players.length > 128) {
      throw new Error("Tournament mode supports at most 128 players");
    }

    this.mode = GameMode.TOURNAMENT;
    this.earlyRoundPacing =
      options.earlyRoundPacing ?? EarlyRoundPacing.SYNCED;
    this.finalsFormat = options.finalsFormat ?? FinalsFormat.BEST_OF_3_FINAL;
    this.lizardSpockEnabled = Boolean(options.lizardSpockEnabled);
    this.randomNumberGenerator = options.randomNumberGenerator ?? Math.random;

    const humanContestants = options.players.map((player) => ({
      id: player.id,
      name: player.name,
      isBot: false,
    }));

    this.bracketSize = nextPowerOfTwo(humanContestants.length);
    const botCount = this.bracketSize - humanContestants.length;
    const botContestants = createBotContestants(botCount);

    this.contestants = new Map();
    for (const contestant of [...humanContestants, ...botContestants]) {
      this.contestants.set(contestant.id, contestant);
    }

    this.rounds = [];
    this.currentRoundIndex = 0;
    this.activeSpotlightMatchIndex = 0;
    this.stage = EngineStage.PICKING;
    this.champion = null;

    const initialMatches = this._buildFirstRoundMatches(
      humanContestants,
      botContestants
    );
    this.rounds.push(initialMatches);
    this._prepareRoundThrows(0);
  }

  getAvailableChoices() {
    return getAvailableChoices(this.lizardSpockEnabled);
  }

  _getBestOfForRoundSize(roundSize) {
    if (roundSize === 2) {
      return this.finalsFormat === FinalsFormat.BEST_OF_1 ? 1 : 3;
    }
    if (roundSize === 4) {
      return this.finalsFormat === FinalsFormat.BEST_OF_3_SEMIS_AND_FINAL
        ? 3
        : 1;
    }
    return 1;
  }

  _buildFirstRoundMatches(humanContestants, botContestants) {
    const shuffledHumans = shuffleList(
      humanContestants,
      this.randomNumberGenerator
    );
    const shuffledBots = shuffleList(botContestants, this.randomNumberGenerator);
    const pairings = [];

    // Pair every bot with a human first so bots never face each other in Round 1
    for (let index = 0; index < shuffledBots.length; index += 1) {
      const human = shuffledHumans[index];
      const bot = shuffledBots[index];
      const humanFirst = this.randomNumberGenerator() < 0.5;
      pairings.push(humanFirst ? [human, bot] : [bot, human]);
    }

    // Pair remaining humans with each other
    for (
      let index = shuffledBots.length;
      index < shuffledHumans.length;
      index += 2
    ) {
      pairings.push([shuffledHumans[index], shuffledHumans[index + 1]]);
    }

    const orderedPairings = shuffleList(pairings, this.randomNumberGenerator);
    const roundSize = this.bracketSize;
    const bestOf = this._getBestOfForRoundSize(roundSize);
    const roundName = getTournamentRoundName(roundSize);

    return orderedPairings.map(([firstContestant, secondContestant], index) =>
      this._createMatchObject({
        roundIndex: 0,
        matchIndex: index,
        roundSize,
        roundName,
        bestOf,
        firstContestant,
        secondContestant,
      })
    );
  }

  _createMatchObject({
    roundIndex,
    matchIndex,
    roundSize,
    roundName,
    bestOf,
    firstContestant,
    secondContestant,
  }) {
    return {
      id: `round_${roundIndex}_match_${matchIndex}`,
      roundIndex,
      matchIndex,
      roundSize,
      roundName,
      bestOf,
      winsNeeded: Math.ceil(bestOf / 2),
      firstContestant,
      secondContestant,
      firstWins: 0,
      secondWins: 0,
      throwNumber: 0,
      firstChoice: null,
      secondChoice: null,
      status: MatchStatus.WAITING,
      winner: null,
      loser: null,
      lastResolution: null,
    };
  }

  _prepareMatchForThrow(match) {
    if (match.status === MatchStatus.DECIDED) return;
    match.throwNumber += 1;
    match.firstChoice = match.firstContestant.isBot
      ? pickRandomChoice(this.lizardSpockEnabled, this.randomNumberGenerator)
      : null;
    match.secondChoice = match.secondContestant.isBot
      ? pickRandomChoice(this.lizardSpockEnabled, this.randomNumberGenerator)
      : null;
    match.status =
      match.firstChoice !== null && match.secondChoice !== null
        ? MatchStatus.READY
        : MatchStatus.WAITING;
  }

  _prepareRoundThrows(roundIndex) {
    const matches = this.rounds[roundIndex];
    for (const match of matches) {
      this._prepareMatchForThrow(match);
    }
    this.activeSpotlightMatchIndex = 0;
    this.stage = EngineStage.PICKING;
  }

  getCurrentRoundMatches() {
    return this.rounds[this.currentRoundIndex] ?? [];
  }

  getCurrentRoundSize() {
    return this.getCurrentRoundMatches().length * 2;
  }

  getCurrentRoundName() {
    return getTournamentRoundName(this.getCurrentRoundSize());
  }

  isSpotlightRound() {
    return this.getCurrentRoundSize() <= 4;
  }

  getActiveMatches() {
    const roundMatches = this.getCurrentRoundMatches();
    if (this.isSpotlightRound()) {
      const spotlightMatch = roundMatches[this.activeSpotlightMatchIndex];
      return spotlightMatch && spotlightMatch.status !== MatchStatus.DECIDED
        ? [spotlightMatch]
        : [];
    }
    return roundMatches.filter((match) => match.status !== MatchStatus.DECIDED);
  }

  getActiveSpotlightMatch() {
    if (!this.isSpotlightRound()) return null;
    return this.getCurrentRoundMatches()[this.activeSpotlightMatchIndex] ?? null;
  }

  findMatchById(matchId) {
    for (const roundMatches of this.rounds) {
      const found = roundMatches.find((match) => match.id === matchId);
      if (found) return found;
    }
    return null;
  }

  findPlayerActiveMatch(playerId) {
    return (
      this.getActiveMatches().find(
        (match) =>
          match.firstContestant.id === playerId ||
          match.secondContestant.id === playerId
      ) ?? null
    );
  }

  findPlayerCurrentRoundMatch(playerId) {
    return (
      this.getCurrentRoundMatches().find(
        (match) =>
          match.firstContestant.id === playerId ||
          match.secondContestant.id === playerId
      ) ?? null
    );
  }

  areAllActiveMatchesReady() {
    const activeMatches = this.getActiveMatches();
    return (
      activeMatches.length > 0 &&
      activeMatches.every((match) => match.status === MatchStatus.READY)
    );
  }

  isCurrentRoundFinished() {
    return this.getCurrentRoundMatches().every(
      (match) => match.status === MatchStatus.DECIDED
    );
  }

  submitChoice(playerId, choice) {
    if (this.stage === EngineStage.GAME_OVER) {
      return { accepted: false, reason: "game_over" };
    }
    if (!this.getAvailableChoices().includes(choice)) {
      return { accepted: false, reason: "invalid_choice" };
    }

    const match = this.findPlayerActiveMatch(playerId);
    if (!match || match.status === MatchStatus.DECIDED) {
      return { accepted: false, reason: "not_in_active_match" };
    }

    if (match.firstContestant.id === playerId) {
      if (match.firstChoice !== null) {
        return { accepted: false, reason: "already_locked", match };
      }
      match.firstChoice = choice;
    } else if (match.secondContestant.id === playerId) {
      if (match.secondChoice !== null) {
        return { accepted: false, reason: "already_locked", match };
      }
      match.secondChoice = choice;
    } else {
      return { accepted: false, reason: "not_in_active_match" };
    }

    const matchReady = match.firstChoice !== null && match.secondChoice !== null;
    if (matchReady) {
      match.status = MatchStatus.READY;
    }

    return {
      accepted: true,
      match,
      matchReady,
      allActiveMatchesReady: this.areAllActiveMatchesReady(),
    };
  }

  autoFillMissingChoicesForActiveMatches() {
    for (const match of this.getActiveMatches()) {
      if (match.firstChoice === null) {
        match.firstChoice = pickRandomChoice(
          this.lizardSpockEnabled,
          this.randomNumberGenerator
        );
      }
      if (match.secondChoice === null) {
        match.secondChoice = pickRandomChoice(
          this.lizardSpockEnabled,
          this.randomNumberGenerator
        );
      }
      if (match.status !== MatchStatus.DECIDED) {
        match.status = MatchStatus.READY;
      }
    }
  }

  resolveMatch(matchId) {
    const match = this.findMatchById(matchId);
    if (!match || match.status === MatchStatus.DECIDED) {
      return null;
    }

    if (match.firstChoice === null) {
      match.firstChoice = pickRandomChoice(
        this.lizardSpockEnabled,
        this.randomNumberGenerator
      );
    }
    if (match.secondChoice === null) {
      match.secondChoice = pickRandomChoice(
        this.lizardSpockEnabled,
        this.randomNumberGenerator
      );
    }

    const matchup = resolveThrowMatchup(match.firstChoice, match.secondChoice);
    let throwWinner = null;
    if (matchup.winnerSide === "first") {
      match.firstWins += 1;
      throwWinner = match.firstContestant;
    } else if (matchup.winnerSide === "second") {
      match.secondWins += 1;
      throwWinner = match.secondContestant;
    }

    let matchDecided = false;
    if (match.firstWins >= match.winsNeeded) {
      match.status = MatchStatus.DECIDED;
      match.winner = match.firstContestant;
      match.loser = match.secondContestant;
      matchDecided = true;
    } else if (match.secondWins >= match.winsNeeded) {
      match.status = MatchStatus.DECIDED;
      match.winner = match.secondContestant;
      match.loser = match.firstContestant;
      matchDecided = true;
    }

    const resolution = {
      matchId: match.id,
      roundIndex: match.roundIndex,
      matchIndex: match.matchIndex,
      roundName: match.roundName,
      firstContestant: match.firstContestant,
      secondContestant: match.secondContestant,
      firstChoice: match.firstChoice,
      secondChoice: match.secondChoice,
      firstWins: match.firstWins,
      secondWins: match.secondWins,
      bestOf: match.bestOf,
      winsNeeded: match.winsNeeded,
      winnerSide: matchup.winnerSide,
      throwWinner,
      winningChoice: matchup.winningChoice,
      losingChoice: matchup.losingChoice,
      verb: matchup.verb,
      headline: matchup.headline,
      animation: matchup.animation,
      summary: matchup.summary,
      matchDecided,
      matchWinner: match.winner,
      matchLoser: match.loser,
    };

    match.lastResolution = resolution;

    if (!matchDecided) {
      // Prepare the match immediately for its next throw (tiebreaker or next game in Best of 3)
      this._prepareMatchForThrow(match);
    } else if (this.isSpotlightRound()) {
      const roundMatches = this.getCurrentRoundMatches();
      if (this.activeSpotlightMatchIndex + 1 < roundMatches.length) {
        this.activeSpotlightMatchIndex += 1;
      } else if (roundMatches.length === 1) {
        this.champion = match.winner;
        this.stage = EngineStage.GAME_OVER;
      }
    }

    return resolution;
  }

  resolveAllActiveMatches() {
    this.autoFillMissingChoicesForActiveMatches();
    const activeMatches = this.getActiveMatches();
    const resolutions = [];
    for (const match of activeMatches) {
      const resolution = this.resolveMatch(match.id);
      if (resolution) {
        resolutions.push(resolution);
      }
    }
    return {
      resolutions,
      roundFinished: this.isCurrentRoundFinished(),
      gameOver: this.stage === EngineStage.GAME_OVER,
      champion: this.champion,
    };
  }

  advanceToNextRound() {
    if (this.stage === EngineStage.GAME_OVER) {
      return { advanced: false, gameOver: true, champion: this.champion };
    }
    if (!this.isCurrentRoundFinished()) {
      return { advanced: false, gameOver: false, champion: null };
    }

    const previousRound = this.getCurrentRoundMatches();
    if (previousRound.length === 1) {
      this.champion = previousRound[0].winner;
      this.stage = EngineStage.GAME_OVER;
      return { advanced: false, gameOver: true, champion: this.champion };
    }

    const nextRoundIndex = this.currentRoundIndex + 1;
    const nextRoundSize = previousRound.length;
    const bestOf = this._getBestOfForRoundSize(nextRoundSize);
    const roundName = getTournamentRoundName(nextRoundSize);
    const nextMatches = [];

    for (let index = 0; index < previousRound.length; index += 2) {
      nextMatches.push(
        this._createMatchObject({
          roundIndex: nextRoundIndex,
          matchIndex: index / 2,
          roundSize: nextRoundSize,
          roundName,
          bestOf,
          firstContestant: previousRound[index].winner,
          secondContestant: previousRound[index + 1].winner,
        })
      );
    }

    this.rounds.push(nextMatches);
    this.currentRoundIndex = nextRoundIndex;
    this._prepareRoundThrows(nextRoundIndex);

    return {
      advanced: true,
      roundIndex: nextRoundIndex,
      roundName,
      roundSize: nextRoundSize,
      isSpotlightRound: this.isSpotlightRound(),
      gameOver: false,
      champion: null,
    };
  }

  /**
   * Auto-resolves any bot-vs-bot matches that could occur in Round 2+ if two bots
   * both beat their human opponents in Round 1!
   */
  resolveAnyReadyBotOnlyMatches() {
    const resolutions = [];
    for (const match of this.getActiveMatches()) {
      if (
        match.firstContestant.isBot &&
        match.secondContestant.isBot &&
        match.status !== MatchStatus.DECIDED
      ) {
        while (match.status !== MatchStatus.DECIDED) {
          const resolution = this.resolveMatch(match.id);
          if (resolution) resolutions.push(resolution);
        }
      }
    }
    return resolutions;
  }
}
