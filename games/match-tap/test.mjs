import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import {
  createMockConsole,
  createMockController,
  startTestHost,
} from "../../sdk/dist/testing.js";
import { DEFAULT_ICONS, getDefaultIcons } from "./console/default_icons.js";
import {
  SpotGameEngine,
  WRONG_PENALTY_MS,
  generateCardLayout,
  generateProjectivePlane,
  selectDeckTier,
} from "./console/deck.js";

const TINY_PNG_DATA_URL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==";

const gameDirectory = path.resolve(import.meta.dirname);
const gamesRoot = path.resolve(gameDirectory, "..");

function makeFakeImages(count) {
  return Array.from({ length: count }, (_, i) => ({
    id: `img_${i}`,
    name: `Image ${i}`,
    src: `/assets/packs/test-pack/img_${i}.png`,
  }));
}

function makeFakePlayers(count) {
  return Array.from({ length: count }, (_, i) => ({
    id: `p_${i + 1}`,
    name: `Player ${i + 1}`,
    color: "#38bdf8",
  }));
}

test("Projective plane satisfies single-match card invariant for all supported prime-power orders", () => {
  for (const n of [2, 3, 4, 5, 7, 8, 9, 11]) {
    const cards = generateProjectivePlane(n);
    const expectedCards = n * n + n + 1;
    assert.equal(cards.length, expectedCards, `order ${n} card count`);

    for (const card of cards) {
      assert.equal(card.length, n + 1, `order ${n} symbols per card`);
      assert.equal(new Set(card).size, n + 1, `order ${n} unique symbols on card`);
    }

    // Verify EVERY pair of distinct cards shares EXACTLY 1 symbol
    for (let i = 0; i < cards.length; i++) {
      const setA = new Set(cards[i]);
      for (let j = i + 1; j < cards.length; j++) {
        let overlap = 0;
        for (const sym of cards[j]) {
          if (setA.has(sym)) overlap += 1;
        }
        assert.equal(
          overlap,
          1,
          `order ${n}: cards ${i} and ${j} shared ${overlap} symbols instead of 1`
        );
      }
    }
  }
});

test("Card layout generator packs 6 and 8 items inside the circle with zero overlaps", () => {
  for (const count of [6, 8]) {
    const ids = Array.from({ length: count }, (_, i) => `sym_${i}`);
    for (let trial = 0; trial < 40; trial++) {
      const layout = generateCardLayout(ids);
      assert.equal(layout.length, count);

      for (let i = 0; i < layout.length; i++) {
        const a = layout[i];
        const distFromCenter = Math.hypot(a.x - 0.5, a.y - 0.5);
        assert.ok(
          distFromCenter + a.r <= 0.495,
          `item ${i} clipped outside circle (${distFromCenter + a.r})`
        );
        for (let j = i + 1; j < layout.length; j++) {
          const b = layout[j];
          const dist = Math.hypot(a.x - b.x, a.y - b.y);
          assert.ok(
            dist >= a.r + b.r,
            `items ${i} and ${j} overlap (${dist} < ${a.r + b.r})`
          );
        }
      }
    }
  }
});

test("Mode 1 (Solo Speed): cycle postpones card to back of deck, disabled on last card, records splits", () => {
  const engine = new SpotGameEngine({
    mode: "solo",
    images: makeFakeImages(31),
    players: makeFakePlayers(3),
    deckSize: 4,
    soloPlayerId: "p_2",
    nowMs: 1000,
  });

  // Only p_2 is active; p_1 and p_3 are spectators
  assert.equal(engine.getPlayerCardPayload("p_1").isActive, false);
  assert.equal(engine.getPlayerCardPayload("p_2").isActive, true);
  assert.equal(engine.getPlayerCardPayload("p_2").remaining, 4);

  // Cycle card #1 -> should go to back of deck and come back once the other 3 are drawn
  const firstCardId = engine.getPlayerCardPayload("p_2").cardId;
  const cycled = engine.cycleCard("p_2", 1200);
  assert.equal(cycled.status, "cycled");
  assert.notEqual(cycled.card.cardId, firstCardId);
  assert.equal(cycled.card.remaining, 4, "cycling never reduces remaining cards");

  // Clear 3 cards -> the 4th (last) card MUST be the postponed firstCardId!
  let now = 2000;
  for (let i = 0; i < 3; i++) {
    const beforeLayout = engine.getPlayerCardPayload("p_2").items;
    const matchImg = engine.getMatchingImageId("p_2");
    assert.ok(matchImg);
    const res = engine.submitGuess("p_2", matchImg, engine.roundId, now);
    assert.equal(res.status, "match");
    assert.deepEqual(
      res.tvCard.items,
      beforeLayout,
      "TV card must preserve the exact layout of the player's matched card"
    );
    assert.equal(res.gameFinished, false);
    now += 1500;
  }

  const lastPayload = engine.getPlayerCardPayload("p_2");
  assert.equal(lastPayload.remaining, 1);
  assert.equal(lastPayload.cardId, firstCardId, "postponed card must return — cannot be avoided");
  assert.equal(lastPayload.canCycle, false, "cannot cycle when down to last card");
  assert.equal(engine.cycleCard("p_2", now).status, "ignored");

  // Clear final card
  const finalMatch = engine.getMatchingImageId("p_2");
  const finalRes = engine.submitGuess("p_2", finalMatch, engine.roundId, now + 1000);
  assert.equal(finalRes.status, "match");
  assert.equal(finalRes.gameFinished, true);

  const summary = engine.getSummary();
  assert.equal(summary.mode, "solo");
  assert.equal(summary.player.splits.length, 4);
  assert.equal(summary.player.totalMs, now + 1000 - 1000);
});

test("Mode 2 (Card Race): 12 players x 12 cards on 31- and 57-image decks, zero personal repeats, Top 3 finish, stale roundId safe", () => {
  for (const imgCount of [31, 57]) {
    const engine = new SpotGameEngine({
      mode: "race",
      images: makeFakeImages(imgCount),
      players: makeFakePlayers(12),
      deckSize: 12,
      nowMs: 10000,
    });

    const personalSeen = new Map();
    for (let i = 1; i <= 12; i++) {
      const pid = `p_${i}`;
      personalSeen.set(pid, new Set([engine.getPlayerCardPayload(pid).cardId]));
    }

    // Verify all 13 visible cards (TV + 12 phones) are distinct
    const initialVisible = new Set([engine.tvCardId]);
    for (let i = 1; i <= 12; i++) {
      initialVisible.add(engine.getPlayerCardPayload(`p_${i}`).cardId);
    }
    assert.equal(initialVisible.size, 13);

    // Wrong guess locks out player
    const tvSyms = new Set(engine.cards[engine.tvCardId].imageIds);
    const p1Syms = engine.cards[engine.getPlayerCardPayload("p_1").cardId].imageIds;
    const wrongSym = p1Syms.find((id) => !tvSyms.has(id));
    const wrongRes = engine.submitGuess("p_1", wrongSym, engine.roundId, 10500);
    assert.equal(wrongRes.status, "wrong");
    assert.equal(wrongRes.lockoutMs, WRONG_PENALTY_MS);

    // Locked-out tap is rejected
    const matchDuringLock = engine.getMatchingImageId("p_1");
    assert.equal(
      engine.submitGuess("p_1", matchDuringLock, engine.roundId, 11000).status,
      "locked"
    );

    // Stale roundId is ignored (NOT penalized)
    const oldRoundId = engine.roundId;
    const p2Match = engine.getMatchingImageId("p_2");
    assert.equal(
      engine.submitGuess("p_2", p2Match, oldRoundId, 11200).status,
      "match"
    );
    assert.equal(
      engine.submitGuess("p_3", wrongSym, oldRoundId, 11220).status,
      "stale"
    );

    // Play out until Top 3 finish, rotating across all 12 players so everyone draws deep
    let now = 14000;
    let step = 0;
    while (!engine.finished) {
      const activeUnfinished = [];
      for (let i = 1; i <= 12; i++) {
        const pid = `p_${i}`;
        const st = engine.players.get(pid);
        if (st.finishedAt === null) activeUnfinished.push(pid);
      }
      // Bias slightly toward first 3 players so 3 finish cleanly while all others draw many cards
      const pid =
        step % 2 === 0
          ? activeUnfinished[0]
          : activeUnfinished[step % activeUnfinished.length];

      const matchId = engine.getMatchingImageId(pid);
      assert.ok(matchId, `player ${pid} must always share 1 image with TV`);
      const res = engine.submitGuess(pid, matchId, engine.roundId, now);
      assert.equal(res.status, "match");

      // Check zero personal repeats & pairwise distinct visible cards
      const nextPayload = engine.getPlayerCardPayload(pid);
      if (!nextPayload.finished) {
        const seen = personalSeen.get(pid);
        assert.equal(
          seen.has(nextPayload.cardId),
          false,
          `${imgCount}-image deck: player ${pid} got repeat card ${nextPayload.cardId}`
        );
        seen.add(nextPayload.cardId);
      }

      const visibleNow = new Set([engine.tvCardId]);
      let activeCount = 1;
      for (let i = 1; i <= 12; i++) {
        const st = engine.players.get(`p_${i}`);
        if (st.activeCardId !== null) {
          activeCount += 1;
          visibleNow.add(st.activeCardId);
        }
      }
      assert.equal(visibleNow.size, activeCount, "all active screens must have distinct cards");

      now += 400;
      step += 1;
    }

    assert.equal(engine.podium.length, 3, "Race with 12 players ends when Top 3 finish");
    const summary = engine.getSummary();
    assert.equal(summary.standings[0].finishPlace, 1);
    assert.equal(summary.standings[1].finishPlace, 2);
    assert.equal(summary.standings[2].finishPlace, 3);
  }
});

test("Mode 3 (Timed Blitz): endless draws past deck size, cycle postpones, timeline & tie-breaking", () => {
  const engine = new SpotGameEngine({
    mode: "blitz",
    images: makeFakeImages(31),
    players: makeFakePlayers(6),
    durationSec: 60,
    nowMs: 0,
  });

  // Cycle p_1's first card -> should reappear after BLITZ_CYCLE_DELAY (4) draws
  const cycledId = engine.getPlayerCardPayload("p_1").cardId;
  const cycleRes = engine.cycleCard("p_1", 500);
  assert.equal(cycleRes.status, "cycled");
  assert.notEqual(cycleRes.card.cardId, cycledId);

  let sawCycledReturn = false;
  let now = 1000;
  // Let p_1 score 35 times (> 31 card deck!) to test graceful endless recycling
  for (let i = 0; i < 35; i++) {
    const match = engine.getMatchingImageId("p_1");
    assert.ok(match);
    const res = engine.submitGuess("p_1", match, engine.roundId, now);
    assert.equal(res.status, "match");
    if (engine.getPlayerCardPayload("p_1").cardId === cycledId) {
      sawCycledReturn = true;
    }
    now += 1000;
  }
  assert.equal(sawCycledReturn, true, "cycled card returns later in Timed Blitz");

  // Tie-breaker test: p_2 and p_3 both score 1, p_2 reaches 1 earlier
  const p2Match = engine.getMatchingImageId("p_2");
  engine.submitGuess("p_2", p2Match, engine.roundId, 40000);
  const p3Match = engine.getMatchingImageId("p_3");
  engine.submitGuess("p_3", p3Match, engine.roundId, 45000);

  const summary = engine.endBlitz(60000);
  assert.equal(summary.mode, "blitz");
  assert.equal(summary.standings[0].id, "p_1");
  assert.equal(summary.standings[0].score, 35);
  assert.equal(summary.standings[1].id, "p_2", "earlier scorer wins tie");
  assert.equal(summary.standings[2].id, "p_3");
  assert.ok(summary.standings[0].timeline.length >= 36);
});

test("selectDeckTier picks 6/card for <57 images and 8/card for 57+ images", () => {
  assert.deepEqual(selectDeckTier(4), { order: 5, needed: 31, symbolsPerCard: 6 });
  assert.deepEqual(selectDeckTier(31), { order: 5, needed: 31, symbolsPerCard: 6 });
  assert.deepEqual(selectDeckTier(56), { order: 5, needed: 31, symbolsPerCard: 6 });
  assert.deepEqual(selectDeckTier(57), { order: 7, needed: 57, symbolsPerCard: 8 });
  assert.deepEqual(selectDeckTier(80), { order: 7, needed: 57, symbolsPerCard: 8 });
});

test("Built-in default icons provide 57 unique SVG symbols for full 8-per-card play", () => {
  assert.equal(DEFAULT_ICONS.length, 57);
  const uniqueIds = new Set(DEFAULT_ICONS.map((icon) => icon.id));
  assert.equal(uniqueIds.size, 57);
  for (const icon of DEFAULT_ICONS) {
    assert.ok(icon.src.startsWith("data:image/svg+xml;"));
  }
  assert.equal(getDefaultIcons(31).length, 31);
});

test("Match Tap host serves console, controller, and custom image pack upload API", async () => {
  const host = await startTestHost(gamesRoot);
  const consoleClient = await createMockConsole({ port: host.port });
  const player = await createMockController({ playerId: "p_test", port: host.port });
  let createdPackId = null;

  try {
    const sel = await fetch(`http://127.0.0.1:${host.port}/api/launcher/select`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ gameId: "match-tap" }),
    });
    assert.equal(sel.status, 200);

    const consoleRes = await fetch(host.consoleUrl);
    assert.equal(consoleRes.status, 200);
    assert.ok((await consoleRes.text()).includes("Match Tap"));

    const stylesRes = await fetch(`http://127.0.0.1:${host.port}/console/styles.css`);
    assert.equal(stylesRes.status, 200);

    const controllerRes = await fetch(host.controllerUrl);
    assert.equal(controllerRes.status, 200);

    // Create a custom pack, upload an image, verify it serves over /assets/packs/, then delete it
    const createRes = await fetch(`http://127.0.0.1:${host.port}/api/assets/packs`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Integration Test Pack" }),
    });
    assert.equal(createRes.status, 201);
    const { pack: createdPack } = await createRes.json();
    createdPackId = createdPack.id;
    assert.equal(createdPack.name, "Integration Test Pack");
    assert.equal(createdPack.imageCount, 0);

    const uploadRes = await fetch(
      `http://127.0.0.1:${host.port}/api/assets/packs/${encodeURIComponent(createdPackId)}/images`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          images: [{ name: "sample-photo.png", dataUrl: TINY_PNG_DATA_URL }],
        }),
      }
    );
    assert.equal(uploadRes.status, 200);
    const { pack: updatedPack } = await uploadRes.json();
    assert.equal(updatedPack.imageCount, 1);

    const uploadedImage = updatedPack.images[0];
    const imgRes = await fetch(`http://127.0.0.1:${host.port}${uploadedImage.src}`);
    assert.equal(imgRes.status, 200);
    assert.ok((imgRes.headers.get("content-type") ?? "").startsWith("image/"));

    const listRes = await fetch(`http://127.0.0.1:${host.port}/api/assets/packs`);
    assert.equal(listRes.status, 200);
    const { packs } = await listRes.json();
    assert.ok(packs.some((entry) => entry.id === createdPackId && entry.imageCount === 1));

    const deleteImageRes = await fetch(
      `http://127.0.0.1:${host.port}/api/assets/packs/${encodeURIComponent(createdPackId)}/images/${encodeURIComponent(uploadedImage.fileName)}`,
      { method: "DELETE" }
    );
    assert.equal(deleteImageRes.status, 200);
    assert.equal((await deleteImageRes.json()).pack.imageCount, 0);

    // Verify SDK player names & WebSocket message flow with two distinct players sharing the same display name
    const playerTwo = await createMockController({ playerId: "p_test_2", port: host.port });
    try {
      player.setName("Tim");
      playerTwo.setName("Tim");
      await new Promise((r) => setTimeout(r, 50));
      assert.equal(consoleClient.getPlayerName("p_test"), "Tim");
      assert.equal(consoleClient.getPlayerName("p_test_2"), "Tim");

      // Both players share the exact same name "Tim" — host must keep them distinct by playerId
      const p1CardPromise = player.waitForMessage((m) => m.type === "card_state");
      const p2CardPromise = playerTwo.waitForMessage((m) => m.type === "card_state");
      consoleClient.send("p_test", { type: "card_state", cardId: 1 });
      consoleClient.send("p_test_2", { type: "card_state", cardId: 2 });
      assert.equal((await p1CardPromise).cardId, 1);
      assert.equal((await p2CardPromise).cardId, 2);
    } finally {
      await playerTwo.close();
    }
  } finally {
    if (createdPackId) {
      await fetch(
        `http://127.0.0.1:${host.port}/api/assets/packs/${encodeURIComponent(createdPackId)}`,
        { method: "DELETE" }
      );
    }
    await player.close();
    await consoleClient.close();
    await host.stop();
  }
});
