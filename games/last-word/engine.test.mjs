import assert from "node:assert/strict";
import test from "node:test";
import {
  CHALLENGE_LOCKOUT_SECONDS,
  EnginePhaseValue,
  LastWordEngine,
  MAXIMUM_PLAYERS,
} from "./console/engine.js";
import { CATEGORY_PROMPTS, createPromptDeck } from "./console/prompts.js";

function createPlayers(count) {
  return Array.from({ length: count }, (_, index) => ({
    id: `player_${index + 1}`,
    name: `Player ${index + 1}`,
    color: "#e63946",
  }));
}

test("2-player scoring rises +1/s for holder and drains -1/s for opponent, clamped at 0", () => {
  const engine = new LastWordEngine({
    players: createPlayers(2),
    category: "Pizza toppings",
  });

  // Nothing moves before the first word
  engine.tick(3);
  assert.equal(engine.players[0].score, 0);
  assert.equal(engine.players[1].score, 0);

  assert.equal(engine.submitWord("player_1", "Pepperoni").ok, true);
  engine.tick(4);
  assert.equal(engine.players[0].score, 4);
  assert.equal(engine.players[1].score, 0);

  // Player 2 takes over: +1/s for player 2, -1/(2-1) = -1/s for player 1
  assert.equal(engine.submitWord("player_2", "Mushrooms").ok, true);
  engine.tick(2.5);
  assert.equal(engine.players[0].score, 1.5);
  assert.equal(engine.players[1].score, 2.5);

  // Clamps at 0
  engine.tick(3);
  assert.equal(engine.players[0].score, 0);
  assert.equal(engine.players[1].score, 5.5);
});

test("N-player scoring drains at -1/(n-1) per second and wins at 15 points", () => {
  const engine = new LastWordEngine({
    players: createPlayers(5),
    category: "Fruits with seeds",
  });

  engine.submitWord("player_1", "Apple");
  engine.tick(4);
  assert.equal(engine.players[0].score, 4);

  // Player 2 takes over: drain rate is 1 / (5 - 1) = 0.25/s
  engine.submitWord("player_2", "Watermelon");
  engine.tick(4);
  assert.equal(engine.players[0].score, 3);
  assert.equal(engine.players[1].score, 4);

  // Player 2 holds until 15 points
  const winResult = engine.tick(11);
  assert.equal(winResult.winnerId, "player_2");
  assert.equal(engine.phase, EnginePhaseValue.ROUND_OVER);
  assert.equal(engine.players[1].score, 15);
  assert.equal(engine.players[1].roundWins, 1);
  assert.equal(engine.players[0].score, 0.25);
});

test("rejects duplicate words regardless of casing or extra spaces, and blocks holder self-submit", () => {
  const engine = new LastWordEngine({
    players: createPlayers(3),
    category: "Animals that can swim",
  });

  assert.equal(engine.submitWord("player_1", "  Sea   Otter ").ok, true);
  assert.equal(engine.submitWord("player_1", "Duck").reason, "already_holder");
  assert.equal(engine.submitWord("player_2", "sea otter").reason, "duplicate_word");
  assert.equal(engine.submitWord("player_2", "SEA OTTER").reason, "duplicate_word");
  assert.equal(engine.submitWord("player_2", "   ").reason, "empty_word");
});

test("challenge call binds to exact wordId and prevents stale calls", () => {
  const engine = new LastWordEngine({
    players: createPlayers(3),
    category: "Things that are yellow",
  });

  const first = engine.submitWord("player_1", "Banana");
  const second = engine.submitWord("player_2", "Sunflower");
  assert.ok(first.wordEntry && second.wordEntry);

  // Calling the replaced first word fails with stale_word
  assert.equal(engine.callWord("player_3", first.wordEntry.id).reason, "stale_word");
  // Holder cannot call their own word
  assert.equal(
    engine.callWord("player_2", second.wordEntry.id).reason,
    "cannot_call_own_word"
  );
  // Valid call freezes the game into voting
  const callResult = engine.callWord("player_3", second.wordEntry.id);
  assert.equal(callResult.ok, true);
  assert.equal(engine.phase, EnginePhaseValue.VOTING);
});

test("valid challenge (including ties) keeps all scores intact and gives holder 5s lockout", () => {
  const engine = new LastWordEngine({
    players: createPlayers(3),
    category: "Things in a kitchen cabinet",
  });

  engine.submitWord("player_1", "Mug");
  engine.tick(3);
  const second = engine.submitWord("player_2", "Toaster");
  assert.ok(second.wordEntry);
  engine.tick(2); // p1: 2, p2: 2, p3: 0

  assert.equal(engine.callWord("player_3", second.wordEntry.id).ok, true);

  // Scores stay frozen during voting
  engine.tick(4);
  assert.equal(engine.players[0].score, 2);
  assert.equal(engine.players[1].score, 2);

  // Eligible voters are player_1 and player_3 (1-1 tie goes to word holder!)
  const firstVote = engine.castVote("player_1", true);
  assert.equal(firstVote.ok, true);
  assert.equal(firstVote.resolved, false);

  const secondVote = engine.castVote("player_3", false);
  assert.equal(secondVote.ok, true);
  assert.equal(secondVote.resolved, true);
  assert.equal(secondVote.outcome?.isValid, true);
  assert.equal(secondVote.outcome?.revertedScores, false);
  assert.equal(secondVote.outcome?.bonusHolderId, "player_2");
  assert.equal(secondVote.outcome?.lockoutSeconds, CHALLENGE_LOCKOUT_SECONDS);

  // Scores preserved; other players locked out for 5 seconds
  assert.equal(engine.players[0].score, 2);
  assert.equal(engine.players[1].score, 2);
  assert.equal(engine.submitWord("player_3", "Plate").reason, "locked_out");

  // During 5s lockout, player_2 climbs +5 and player_1 drains -2.5 (clamped at 0)
  engine.tick(5);
  assert.equal(engine.players[1].score, 7);
  assert.equal(engine.players[0].score, 0);
  assert.equal(engine.lockoutRemainingSeconds, 0);

  // Verified word cannot be challenged a second time, and floor is open again
  assert.equal(
    engine.callWord("player_3", second.wordEntry.id).reason,
    "already_verified"
  );
  assert.equal(engine.submitWord("player_3", "Plate").ok, true);
});

test("rejected challenge reverts ALL scores to pre-word snapshot and gives previous holder 5s lockout", () => {
  const engine = new LastWordEngine({
    players: createPlayers(4),
    category: "US States",
  });

  engine.submitWord("player_1", "Utah");
  engine.tick(6); // p1: 6, others: 0
  engine.submitWord("player_2", "Oregon");
  engine.tick(3); // p1: 5, p2: 3, p3: 0, p4: 0

  const bogus = engine.submitWord("player_3", "Narnia");
  assert.ok(bogus.wordEntry);
  engine.tick(3); // p1: 4, p2: 2, p3: 3, p4: 0

  assert.equal(engine.callWord("player_4", bogus.wordEntry.id).ok, true);
  engine.castVote("player_1", false);
  engine.castVote("player_2", false);
  const finalVote = engine.castVote("player_4", false);

  assert.equal(finalVote.resolved, true);
  assert.equal(finalVote.outcome?.isValid, false);
  assert.equal(finalVote.outcome?.revertedScores, true);
  assert.equal(finalVote.outcome?.bonusHolderId, "player_2");
  assert.equal(finalVote.outcome?.lockoutSeconds, CHALLENGE_LOCKOUT_SECONDS);

  // All scores reverted to right before "Narnia" was submitted!
  assert.equal(engine.players[0].score, 5);
  assert.equal(engine.players[1].score, 3);
  assert.equal(engine.players[2].score, 0);
  assert.equal(engine.players[3].score, 0);

  // Control returned to player_2 ("Oregon") with 5s lockout
  assert.equal(engine.currentWord?.playerId, "player_2");
  assert.equal(engine.currentWord?.text, "Oregon");
  assert.equal(engine.lockoutRemainingSeconds, 5);
  assert.equal(engine.submitWord("player_1", "Texas").reason, "locked_out");

  // Advance 5s lockout: player_2 rises 3 -> 8; player_1 drains 5 - 5/3 = 3.333...
  engine.tick(5);
  assert.equal(engine.players[1].score, 8);
  assert.ok(Math.abs(engine.players[0].score - (5 - 5 / 3)) < 1e-6);

  // Rejected word cannot be resubmitted later in the round
  assert.equal(engine.submitWord("player_4", "narnia").reason, "rejected_word");
});

test("rejected FIRST word of the round reverts scores and grants NO 5s bonus", () => {
  const engine = new LastWordEngine({
    players: createPlayers(3),
    category: "Dog breeds",
  });

  const first = engine.submitWord("player_1", "Cat");
  assert.ok(first.wordEntry);
  engine.tick(4); // p1: 4

  assert.equal(engine.callWord("player_2", first.wordEntry.id).ok, true);
  engine.castVote("player_2", false);
  const resolution = engine.castVote("player_3", false);

  assert.equal(resolution.resolved, true);
  assert.equal(resolution.outcome?.isValid, false);
  assert.equal(resolution.outcome?.revertedScores, true);
  assert.equal(resolution.outcome?.bonusHolderId, null);
  assert.equal(resolution.outcome?.lockoutSeconds, 0);

  // Scores reset to 0, no active word, no lockout, floor immediately open
  assert.equal(engine.players[0].score, 0);
  assert.equal(engine.currentWord, null);
  assert.equal(engine.lockoutRemainingSeconds, 0);
  assert.equal(engine.submitWord("player_2", "Beagle").ok, true);
});

test("enforces 12-player maximum capacity", () => {
  const engine = new LastWordEngine({
    players: createPlayers(15),
    category: "Pizza toppings",
  });
  assert.equal(MAXIMUM_PLAYERS, 12);
  assert.equal(engine.players.length, 12);
  assert.equal(engine.submitWord("player_13", "Olives").reason, "unknown_player");
});

test("prompt deck cycles through all prompts without repeats", () => {
  const deck = createPromptDeck(() => 0.5);
  const seen = new Set();
  for (let index = 0; index < CATEGORY_PROMPTS.length; index += 1) {
    seen.add(deck.next());
  }
  assert.equal(seen.size, CATEGORY_PROMPTS.length);
  assert.ok(CATEGORY_PROMPTS.length >= 100);
});
