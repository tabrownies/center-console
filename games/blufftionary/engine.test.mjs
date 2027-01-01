import assert from "node:assert/strict";
import test from "node:test";
import {
  BlufftionaryEngine,
  computeReadingDurationSeconds,
  EnginePhaseValue,
  GameModeValue,
  MAXIMUM_PLAYERS,
  normalizeDefinitionText,
} from "./console/engine.js";
import {
  createPersistentWordDeck,
  PLAYED_WORDS_STORAGE_KEY,
} from "./console/played_words.js";
import { createWordDeck, OBSCURE_WORDS } from "./console/words.js";

function createPlayers(count) {
  return Array.from({ length: count }, (_, index) => ({
    id: `player_${index + 1}`,
    name: `Player ${index + 1}`,
    color: "#2563eb",
  }));
}

test("word bank has exactly 400 unique obscure words with plain-English definitions", () => {
  assert.equal(OBSCURE_WORDS.length, 400);
  const seenWords = new Set();
  for (const entry of OBSCURE_WORDS) {
    assert.ok(entry.word.trim().length > 0);
    assert.ok(entry.definition.trim().length > 0);
    assert.equal(
      seenWords.has(entry.word.toLowerCase()),
      false,
      `Duplicate word found: ${entry.word}`
    );
    seenWords.add(entry.word.toLowerCase());
  }

  const deck = createWordDeck(() => 0.5);
  const drawn = new Set();
  for (let index = 0; index < OBSCURE_WORDS.length; index += 1) {
    drawn.add(deck.next().word);
  }
  assert.equal(drawn.size, 400);
});

test("reading duration scales by 2 seconds per word plus 3 seconds", () => {
  assert.equal(computeReadingDurationSeconds("A tiny frog"), 3 * 2 + 3);
  assert.equal(
    computeReadingDurationSeconds("To throw someone right out a window"),
    7 * 2 + 3
  );
});

test("normalizes bluffs and real definitions uniformly", () => {
  assert.equal(
    normalizeDefinitionText("  a small   hat for dogs.  "),
    "A small hat for dogs"
  );
});

test("full round flow: writing -> scaled reading -> voting (no self option) -> dramatic reveal & scoring", () => {
  const engine = new BlufftionaryEngine({
    players: createPlayers(3),
    mode: GameModeValue.TARGET_SCORE,
    targetScore: 10,
    random: () => 0.25,
  });

  engine.startRound({
    word: "Fudgel",
    definition: "Pretending to work while doing nothing",
  });
  assert.equal(engine.phase, EnginePhaseValue.WRITING);

  assert.equal(engine.submitDefinition("player_1", "a small wooden spoon.").allSubmitted, false);
  assert.equal(engine.submitDefinition("player_2", "a noisy garden frog").allSubmitted, false);
  const lastSubmit = engine.submitDefinition("player_3", "an ancient ship compass");
  assert.equal(lastSubmit.ok, true);
  assert.equal(lastSubmit.allSubmitted, true);
  assert.equal(engine.phase, EnginePhaseValue.READING);
  assert.equal(engine.options.length, 4);

  // Reading phase timer matches 2s/word + 3s for each definition
  for (let index = 0; index < engine.options.length; index += 1) {
    const option = engine.options[index];
    assert.equal(
      engine.readingTotalSeconds,
      computeReadingDurationSeconds(option.text)
    );
    const tick = engine.tickReading(engine.readingTotalSeconds);
    if (index + 1 < engine.options.length) {
      assert.equal(tick.advancedToNextOption, true);
      assert.equal(tick.enteredVoting, false);
    } else {
      assert.equal(tick.enteredVoting, true);
    }
  }
  assert.equal(engine.phase, EnginePhaseValue.VOTING);

  // Never show a player their own definition during voting, and reject self-votes
  for (const player of engine.players) {
    const visible = engine.getVotingOptionsForPlayer(player.id);
    assert.equal(visible.length, 3);
    assert.equal(
      visible.some((choice) => choice.id === `player_${player.id}`),
      false
    );
    assert.equal(
      engine.lockVote(player.id, `player_${player.id}`).reason,
      "cannot_vote_for_self"
    );
  }

  // Player 1 guesses REAL (+2); Player 2 falls for Player 1's bluff (+1 to Player 1); Player 3 guesses REAL (+2)
  assert.equal(engine.lockVote("player_1", "real_definition").allVoted, false);
  assert.equal(engine.lockVote("player_2", "player_player_1").allVoted, false);
  const finalVote = engine.lockVote("player_3", "real_definition");
  assert.equal(finalVote.ok, true);
  assert.equal(finalVote.allVoted, true);
  assert.equal(engine.phase, EnginePhaseValue.REVEALING);

  // Reveal beats: Player 1's bluff (1 vote) -> Real definition (2 votes). Zero-vote bluffs are skipped.
  assert.equal(engine.revealBeats.length, 2);
  assert.equal(engine.revealBeats[0].isReal, false);
  assert.equal(engine.revealBeats[0].authorId, "player_1");
  assert.equal(engine.revealBeats[1].isReal, true);

  // Step 1: Reveal author of Player 1's bluff -> +1 to Player 1
  const bluffReveal = engine.advanceReveal();
  assert.equal(bluffReveal.transition, "revealed_author");
  assert.equal(engine.findPlayer("player_1")?.score, 1);

  // Step 2: Advance to real definition votes stage
  const toReal = engine.advanceReveal();
  assert.equal(toReal.transition, "next_beat");

  // Step 3: Reveal real definition -> +2 to Player 1 (now 3) and +2 to Player 3 (now 2)
  const realReveal = engine.advanceReveal();
  assert.equal(realReveal.transition, "revealed_author");
  assert.equal(engine.findPlayer("player_1")?.score, 3);
  assert.equal(engine.findPlayer("player_2")?.score, 0);
  assert.equal(engine.findPlayer("player_3")?.score, 2);

  // Step 4: Finish round -> round_summary (nobody reached targetScore 10 yet)
  const finish = engine.advanceReveal();
  assert.equal(finish.transition, "round_summary");
  assert.equal(engine.phase, EnginePhaseValue.ROUND_SUMMARY);
});

test("target_score mode awards win to strictly higher score, tie only on exact match", () => {
  const engine = new BlufftionaryEngine({
    players: createPlayers(2),
    mode: GameModeValue.TARGET_SCORE,
    targetScore: 10,
  });

  engine.players[0].score = 11;
  engine.players[1].score = 10;
  const higherWins = engine.finishRound();
  assert.equal(higherWins.transition, "game_over");
  assert.deepEqual(engine.winnerIds, ["player_1"]);

  // Exact tie when both share the highest score
  engine.players[0].score = 10;
  engine.players[1].score = 10;
  const exactTie = engine.finishRound();
  assert.equal(exactTie.transition, "game_over");
  assert.deepEqual(engine.winnerIds, ["player_1", "player_2"]);
});

test("fixed_rounds mode finishes after exact configured rounds and allows ties", () => {
  const engine = new BlufftionaryEngine({
    players: createPlayers(2),
    mode: GameModeValue.FIXED_ROUNDS,
    totalRounds: 3,
  });

  engine.roundNumber = 2;
  engine.players[0].score = 8;
  engine.players[1].score = 8;
  assert.equal(engine.finishRound().transition, "round_summary");

  engine.roundNumber = 3;
  assert.equal(engine.finishRound().transition, "game_over");
  assert.deepEqual(engine.winnerIds, ["player_1", "player_2"]);
});

test("enforces 10-player maximum capacity", () => {
  const engine = new BlufftionaryEngine({
    players: createPlayers(14),
  });
  assert.equal(MAXIMUM_PLAYERS, 10);
  assert.equal(engine.players.length, 10);
});

test("persistent word deck remembers marked words across sessions, skips unrevealed draws, and auto-resets", async () => {
  /** @type {Map<string, unknown>} */
  const store = new Map();
  const fakeStorage = {
    async get(key) {
      return store.has(key) ? store.get(key) : null;
    },
    async set(key, value) {
      store.set(key, value);
    },
  };

  const sampleWords = [
    { word: "Abacinate", definition: "To blind with hot metal" },
    { word: "Borborygmus", definition: "Stomach rumbling noise" },
    { word: "Fudgel", definition: "Pretending to work while doing nothing" },
  ];

  const firstSessionDeck = createPersistentWordDeck(sampleWords, {
    storage: fakeStorage,
    random: () => 0.1,
  });
  await firstSessionDeck.load();

  // Draw one word and do NOT mark played (simulating backing out mid-round)
  const unrevealed = firstSessionDeck.next();
  assert.equal(firstSessionDeck.getProgress().playedCount, 0);
  assert.equal(store.has(PLAYED_WORDS_STORAGE_KEY), false);

  // Draw and mark two words played
  const playedOne = firstSessionDeck.next();
  firstSessionDeck.markPlayed(playedOne.word);
  firstSessionDeck.markPlayed(unrevealed.word);
  assert.equal(firstSessionDeck.getProgress().playedCount, 2);

  // New session with the same persistent storage must draw only the 1 remaining unplayed word
  const secondSessionDeck = createPersistentWordDeck(sampleWords, {
    storage: fakeStorage,
    random: () => 0.1,
  });
  await secondSessionDeck.load();
  assert.equal(secondSessionDeck.getProgress().playedCount, 2);
  const remainingWord = secondSessionDeck.next();
  assert.notEqual(remainingWord.word, playedOne.word);
  assert.notEqual(remainingWord.word, unrevealed.word);

  // Marking the last word played -> next draw wraps cleanly and resets played history
  secondSessionDeck.markPlayed(remainingWord.word);
  assert.equal(secondSessionDeck.getProgress().playedCount, 3);
  const wrappedWord = secondSessionDeck.next();
  assert.ok(sampleWords.some((entry) => entry.word === wrappedWord.word));
  assert.equal(secondSessionDeck.getProgress().playedCount, 0);

  // Explicit resetPlayed clears history
  secondSessionDeck.markPlayed(wrappedWord.word);
  assert.equal(secondSessionDeck.getProgress().playedCount, 1);
  secondSessionDeck.resetPlayed();
  assert.equal(secondSessionDeck.getProgress().playedCount, 0);
});

test("disconnect and reconnect preserve player score, seat, and submission", () => {
  const engine = new BlufftionaryEngine({
    players: createPlayers(3),
    mode: GameModeValue.TARGET_SCORE,
    targetScore: 15,
    random: () => 0.25,
  });

  engine.players[0].score = 7;
  engine.startRound({
    word: "Fudgel",
    definition: "Pretending to work while doing nothing",
  });

  assert.equal(engine.submitDefinition("player_1", "a tiny wooden ladle").ok, true);

  // Player 1 disconnects past grace window; seat, score, and submission stay intact
  engine.handlePlayerDisconnected("player_1");
  assert.equal(engine.players.length, 3);
  assert.equal(engine.findPlayer("player_1")?.connected, false);
  assert.equal(engine.findPlayer("player_1")?.score, 7);
  assert.equal(engine.submissions.has("player_1"), true);

  // Player 1 reconnects mid-round with an updated display name
  assert.equal(engine.handlePlayerReconnected("player_1", "Alice"), true);
  assert.equal(engine.findPlayer("player_1")?.connected, true);
  assert.equal(engine.findPlayer("player_1")?.name, "Alice");
  assert.equal(engine.findPlayer("player_1")?.score, 7);
  assert.equal(engine.submissions.has("player_1"), true);
  assert.equal(engine.handlePlayerReconnected("unknown_player", "Nobody"), false);
});

test("disconnecting during writing advances to reading once all connected players have submitted", () => {
  const engine = new BlufftionaryEngine({
    players: createPlayers(3),
    random: () => 0.25,
  });

  engine.startRound({
    word: "Borborygmus",
    definition: "A rumbling noise made by the stomach",
  });

  assert.equal(engine.submitDefinition("player_1", "a shiny brass doorknob").allSubmitted, false);
  assert.equal(engine.submitDefinition("player_2", "a nocturnal tree frog").allSubmitted, false);
  assert.equal(engine.phase, EnginePhaseValue.WRITING);

  // Player 3 drops without submitting -> writing immediately advances to reading
  engine.handlePlayerDisconnected("player_3");
  assert.equal(engine.phase, EnginePhaseValue.READING);
  assert.equal(engine.findPlayer("player_3")?.connected, false);
  assert.equal(engine.options.length, 3); // 2 bluffs + real definition
});

test("disconnecting during voting advances to reveal and rejoining mid-voting allows voting", () => {
  const engine = new BlufftionaryEngine({
    players: createPlayers(3),
    random: () => 0.25,
  });

  engine.startRound({
    word: "Abacinate",
    definition: "To blind with hot metal",
  });

  engine.submitDefinition("player_1", "a velvet hat");
  engine.submitDefinition("player_2", "a bronze compass");
  engine.submitDefinition("player_3", "a stormy tide");
  assert.equal(engine.phase, EnginePhaseValue.READING);

  // Advance through all reading options into voting
  while (engine.phase === EnginePhaseValue.READING) {
    engine.advanceReading();
  }
  assert.equal(engine.phase, EnginePhaseValue.VOTING);

  // Player 3 disconnects before voting; player 1 votes, player 3 reconnects mid-voting
  engine.handlePlayerDisconnected("player_3");
  assert.equal(engine.lockVote("player_1", "real_definition").allVoted, false);
  assert.equal(engine.phase, EnginePhaseValue.VOTING);

  // Player 3 reconnects before player 2 votes and can still cast their vote
  assert.equal(engine.handlePlayerReconnected("player_3"), true);
  assert.equal(engine.lockVote("player_2", "real_definition").allVoted, false);
  assert.equal(engine.phase, EnginePhaseValue.VOTING);

  // Now if player 3 drops again without voting, voting advances cleanly to revealing
  engine.handlePlayerDisconnected("player_3");
  assert.equal(engine.phase, EnginePhaseValue.REVEALING);
});
