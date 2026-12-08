import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import {
  createMockConsole,
  createMockController,
  startTestHost,
} from "../../sdk/dist/testing.js";
import {
  CLASSIC_CHOICES,
  EarlyRoundPacing,
  EliminationRule,
  EngineStage,
  FinalsFormat,
  getRevealBeatWords,
  LIZARD_SPOCK_CHOICES,
  MatchStatus,
  resolveThrowMatchup,
  ThrowChoice,
  TournamentEngine,
  VsComputerEngine,
} from "./console/engine.js";

const gameDirectory = path.resolve(import.meta.dirname);

function createPlayers(count) {
  return Array.from({ length: count }, (_, index) => ({
    id: `player_${index + 1}`,
    name: `Player ${index + 1}`,
  }));
}

function createSeededRandom(seed = 42) {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

test("Classic and Lizard-Spock payoff matrices resolve every matchup accurately", () => {
  assert.deepEqual(getRevealBeatWords(false), [
    "ROCK",
    "PAPER",
    "SCISSORS",
    "SHOOT!",
  ]);
  assert.deepEqual(getRevealBeatWords(true), [
    "ROCK",
    "PAPER",
    "SCISSORS",
    "LIZARD",
    "SPOCK!",
  ]);

  // Every self-matchup is a tie
  for (const choice of LIZARD_SPOCK_CHOICES) {
    const result = resolveThrowMatchup(choice, choice);
    assert.equal(result.winnerSide, "tie");
    assert.equal(result.animation, "clash");
  }

  // Every distinct pair in Lizard-Spock has exactly one winner (10 wins total, 2 wins per choice)
  const winCounts = Object.fromEntries(
    LIZARD_SPOCK_CHOICES.map((choice) => [choice, 0])
  );
  for (const first of LIZARD_SPOCK_CHOICES) {
    for (const second of LIZARD_SPOCK_CHOICES) {
      if (first === second) continue;
      const forward = resolveThrowMatchup(first, second);
      const reverse = resolveThrowMatchup(second, first);
      assert.notEqual(forward.winnerSide, "tie");
      assert.notEqual(forward.winnerSide, reverse.winnerSide);
      if (forward.winnerSide === "first") {
        winCounts[first] += 1;
      }
    }
  }
  for (const choice of LIZARD_SPOCK_CHOICES) {
    assert.equal(winCounts[choice], 2, `${choice} must beat exactly 2 throws`);
  }

  assert.equal(
    resolveThrowMatchup(ThrowChoice.PAPER, ThrowChoice.SPOCK).verb,
    "disproves"
  );
  assert.equal(
    resolveThrowMatchup(ThrowChoice.SPOCK, ThrowChoice.ROCK).verb,
    "vaporizes"
  );
  assert.equal(
    resolveThrowMatchup(ThrowChoice.LIZARD, ThrowChoice.SPOCK).verb,
    "poisons"
  );
});

test("Mode 1 (Vs. Computer): pre-locks CPU, enforces both elimination rules, redoes wipeouts, and supports 128 players", () => {
  // Deterministic Losers-Only vs Losers-And-Ties check
  const losersOnlyEngine = new VsComputerEngine({
    players: createPlayers(3),
    eliminationRule: EliminationRule.LOSERS_ONLY,
    randomNumberGenerator: () => 0, // CPU picks rock
  });
  assert.equal(losersOnlyEngine.computerLocked, true);
  assert.equal(losersOnlyEngine.computerChoice, ThrowChoice.ROCK);

  losersOnlyEngine.submitChoice("player_1", ThrowChoice.PAPER); // win
  losersOnlyEngine.submitChoice("player_2", ThrowChoice.ROCK); // tie -> survives
  losersOnlyEngine.submitChoice("player_3", ThrowChoice.SCISSORS); // loss -> out

  const losersOnlySummary = losersOnlyEngine.resolveRound();
  assert.equal(losersOnlySummary.outcome, "eliminations");
  assert.deepEqual(losersOnlySummary.eliminatedIds, ["player_3"]);
  assert.deepEqual(losersOnlySummary.survivorIds, ["player_1", "player_2"]);

  // Total wipeout / tie at the end triggers automatic redo
  losersOnlyEngine.startNextRound();
  losersOnlyEngine.submitChoice("player_1", ThrowChoice.SCISSORS);
  losersOnlyEngine.submitChoice("player_2", ThrowChoice.SCISSORS);
  const wipeoutSummary = losersOnlyEngine.resolveRound();
  assert.equal(wipeoutSummary.outcome, "redo_wipeout");
  assert.equal(losersOnlyEngine.getAlivePlayers().length, 2);

  // Losers & Ties (Sudden Death) eliminates ties too
  const suddenDeathEngine = new VsComputerEngine({
    players: createPlayers(3),
    eliminationRule: EliminationRule.LOSERS_AND_TIES,
    randomNumberGenerator: () => 0, // CPU picks rock
  });
  suddenDeathEngine.submitChoice("player_1", ThrowChoice.PAPER); // win
  suddenDeathEngine.submitChoice("player_2", ThrowChoice.ROCK); // tie -> out!
  suddenDeathEngine.submitChoice("player_3", ThrowChoice.SCISSORS); // loss -> out!
  const suddenDeathSummary = suddenDeathEngine.resolveRound();
  assert.equal(suddenDeathSummary.outcome, "champion");
  assert.equal(suddenDeathSummary.champion.id, "player_1");

  // Full 128-player stress run in Lizard-Spock mode
  const randomNumberGenerator = createSeededRandom(128);
  const bigRoomEngine = new VsComputerEngine({
    players: createPlayers(128),
    eliminationRule: EliminationRule.LOSERS_ONLY,
    lizardSpockEnabled: true,
    randomNumberGenerator,
  });

  let guard = 0;
  while (bigRoomEngine.stage !== EngineStage.GAME_OVER && guard < 200) {
    guard += 1;
    for (const player of bigRoomEngine.getAlivePlayers()) {
      const choice =
        LIZARD_SPOCK_CHOICES[
          Math.floor(randomNumberGenerator() * LIZARD_SPOCK_CHOICES.length)
        ];
      bigRoomEngine.submitChoice(player.id, choice);
    }
    assert.equal(bigRoomEngine.areAllAlivePlayersLocked(), true);
    bigRoomEngine.resolveRound();
    if (bigRoomEngine.stage !== EngineStage.GAME_OVER) {
      bigRoomEngine.startNextRound();
    }
  }
  assert.equal(bigRoomEngine.stage, EngineStage.GAME_OVER);
  assert.ok(bigRoomEngine.champion);
});

test("Mode 2 (Tournament): pads to 2^n with zero Round-1 bot-vs-bot matches, supports 128 players, Per-Match pacing, and Semis/Finals spotlight", () => {
  // 5 players -> padded to 8 with 3 bots; zero bot-vs-bot matches in Round 1
  const fivePlayerTournament = new TournamentEngine({
    players: createPlayers(5),
    earlyRoundPacing: EarlyRoundPacing.PER_MATCH,
    finalsFormat: FinalsFormat.BEST_OF_3_SEMIS_AND_FINAL,
    randomNumberGenerator: createSeededRandom(55),
  });
  assert.equal(fivePlayerTournament.bracketSize, 8);
  const firstRound = fivePlayerTournament.getCurrentRoundMatches();
  assert.equal(firstRound.length, 4);
  for (const match of firstRound) {
    assert.equal(
      match.firstContestant.isBot && match.secondContestant.isBot,
      false,
      "Round 1 must never pair two bots against each other"
    );
  }

  // Per-Match check: submitting a single human choice vs a bot immediately makes that match ready!
  const humanVsBotMatch = firstRound.find(
    (match) => match.firstContestant.isBot !== match.secondContestant.isBot
  );
  assert.ok(humanVsBotMatch);
  const humanContestant = humanVsBotMatch.firstContestant.isBot
    ? humanVsBotMatch.secondContestant
    : humanVsBotMatch.firstContestant;
  const submission = fivePlayerTournament.submitChoice(
    humanContestant.id,
    ThrowChoice.ROCK
  );
  assert.equal(submission.accepted, true);
  assert.equal(submission.matchReady, true);

  // Full 128-player tournament from Round of 128 -> Semifinals Spotlight (Bo3) -> Grand Final (Bo3) -> Champion
  const randomNumberGenerator = createSeededRandom(999);
  const fullBracket = new TournamentEngine({
    players: createPlayers(128),
    earlyRoundPacing: EarlyRoundPacing.SYNCED,
    finalsFormat: FinalsFormat.BEST_OF_3_SEMIS_AND_FINAL,
    lizardSpockEnabled: true,
    randomNumberGenerator,
  });

  assert.equal(fullBracket.bracketSize, 128);
  assert.equal(fullBracket.getCurrentRoundName(), "Round of 128");
  assert.equal(fullBracket.isSpotlightRound(), false);

  let sawSemifinalSpotlight = false;
  let sawGrandFinalSpotlight = false;
  let guard = 0;

  while (fullBracket.stage !== EngineStage.GAME_OVER && guard < 400) {
    guard += 1;
    if (fullBracket.getCurrentRoundName() === "Semifinals") {
      assert.equal(fullBracket.isSpotlightRound(), true);
      assert.equal(fullBracket.getActiveMatches().length, 1);
      assert.equal(fullBracket.getActiveSpotlightMatch().bestOf, 3);
      sawSemifinalSpotlight = true;
    }
    if (fullBracket.getCurrentRoundName() === "Grand Final") {
      assert.equal(fullBracket.isSpotlightRound(), true);
      assert.equal(fullBracket.getActiveMatches().length, 1);
      assert.equal(fullBracket.getActiveSpotlightMatch().bestOf, 3);
      sawGrandFinalSpotlight = true;
    }

    for (const match of fullBracket.getActiveMatches()) {
      if (!match.firstContestant.isBot && match.firstChoice === null) {
        fullBracket.submitChoice(
          match.firstContestant.id,
          LIZARD_SPOCK_CHOICES[
            Math.floor(randomNumberGenerator() * LIZARD_SPOCK_CHOICES.length)
          ]
        );
      }
      if (!match.secondContestant.isBot && match.secondChoice === null) {
        fullBracket.submitChoice(
          match.secondContestant.id,
          LIZARD_SPOCK_CHOICES[
            Math.floor(randomNumberGenerator() * LIZARD_SPOCK_CHOICES.length)
          ]
        );
      }
    }

    const batch = fullBracket.resolveAllActiveMatches();
    if (batch.roundFinished && !batch.gameOver) {
      fullBracket.advanceToNextRound();
    }
  }

  assert.equal(fullBracket.stage, EngineStage.GAME_OVER);
  assert.ok(fullBracket.champion);
  assert.equal(sawSemifinalSpotlight, true);
  assert.equal(sawGrandFinalSpotlight, true);
  assert.equal(fullBracket.rounds.length, 7); // 128 -> 64 -> 32 -> 16 -> 8 -> 4 -> 2
});

test("Host serves Rock Paper Scissors console, controller, shared SVG artwork, and syncs 128-player metadata", async () => {
  const gamesRootDirectory = path.resolve(gameDirectory, "..");
  const host = await startTestHost(gamesRootDirectory);
  const consoleClient = await createMockConsole({ port: host.port });
  const playerOne = await createMockController({
    playerId: "player_rps_1",
    name: "Tim",
    port: host.port,
  });

  try {
    const launcherState = await fetch(
      `http://127.0.0.1:${host.port}/api/launcher`
    ).then((response) => response.json());
    const metadata = launcherState.games.find(
      (game) => game.id === "rock-paper-scissors"
    );
    assert.ok(metadata, "launcher should discover rock-paper-scissors");
    assert.equal(metadata.name, "Rock Paper Scissors");
    assert.equal(metadata.minimumPlayers, 2);
    assert.equal(metadata.maximumPlayers, 128);

    const selectResponse = await fetch(
      `http://127.0.0.1:${host.port}/api/launcher/select`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gameId: "rock-paper-scissors" }),
      }
    );
    assert.equal(selectResponse.status, 200);

    for (const relativePath of [
      "/console/",
      "/console/styles.css",
      "/controller/",
      "/controller/styles.css",
      "/assets/artwork.js",
      "/qr.svg",
    ]) {
      const response = await fetch(`http://127.0.0.1:${host.port}${relativePath}`);
      assert.equal(response.status, 200, `${relativePath} should return 200`);
    }

    const receivedRevealBeat = playerOne.waitForMessage(
      (payload) => payload?.type === "reveal_beat" && payload?.word === "SHOOT!"
    );
    consoleClient.send("player_rps_1", {
      type: "reveal_beat",
      word: "SHOOT!",
      stepIndex: 3,
      totalSteps: 4,
      isFinalBeat: true,
    });
    const beatPayload = await receivedRevealBeat;
    assert.equal(beatPayload.word, "SHOOT!");
    assert.equal(CLASSIC_CHOICES.length, 3);
  } finally {
    await playerOne.close();
    await consoleClient.close();
    await host.stop();
  }
});
