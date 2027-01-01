import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import {
  createMockConsole,
  createMockController,
  startTestHost,
} from "../../sdk/dist/testing.js";
import {
  buildTeamSeats,
  CutTheWireEngine,
  EngineState,
  WIRE_PALETTE,
} from "./console/engine.js";

const gameDirectory = path.resolve(import.meta.dirname);

function makePlayers(count) {
  return Array.from({ length: count }, (_, i) => ({
    id: `p_${i + 1}`,
    name: `Player ${i + 1}`,
  }));
}

test("Wire count equals min(alive+1, 8) with exactly 1 boom wire and no secret leak", () => {
  for (let count = 2; count <= 10; count++) {
    const eng = new CutTheWireEngine({ players: makePlayers(count) });
    const expectedWires = Math.min(count + 1, WIRE_PALETTE.length);
    assert.equal(eng.wires.length, expectedWires, `${count} players -> ${expectedWires} wires`);

    const boomCount = eng.wires.filter((w) => w.isBoom).length;
    assert.equal(boomCount, 1, "exactly 1 boom wire per bomb");

    const publicWires = eng.getPublicWires();
    for (const pw of publicWires) {
      assert.equal("isBoom" in pw, false, "public wire payload must not leak isBoom");
    }
  }
});

test("Full 10-player game: hover/cut validation, safe cuts stay cut, boom eliminates & drops new bomb until 1 winner", () => {
  const eng = new CutTheWireEngine({ players: makePlayers(10) });

  // Out-of-turn player cannot hover or cut
  const firstId = eng.getCurrentPlayerId();
  const otherId = eng.turnOrder.find((id) => id !== firstId);
  assert.equal(eng.hoverWire(otherId, eng.wires[0].id).status, "not_your_turn");
  assert.equal(eng.cutWire(otherId, eng.wires[0].id).status, "not_your_turn");

  // Play all 9 eliminations cleanly down to 1 survivor
  let totalCuts = 0;
  while (eng.state !== EngineState.GAME_OVER) {
    const aliveBefore = eng.getAlivePlayers().length;
    const currentId = eng.getCurrentPlayerId();
    assert.ok(eng.players.get(currentId).alive, "current player must be alive");

    const uncut = eng.wires.filter((w) => !w.cut);
    assert.ok(uncut.length >= 1);

    // Pick a wire (alternate safe first then boom so we exercise both paths!)
    const target =
      totalCuts % 2 === 0
        ? (uncut.find((w) => !w.isBoom) ?? uncut[0])
        : uncut[0];

    assert.equal(eng.hoverWire(currentId, target.id).status, "hovered");
    const cutRes = eng.cutWire(currentId, target.id);
    assert.equal(cutRes.status, "cut");
    assert.equal(target.cut, true, "wire must stay cut");

    // Cannot cut while resolving
    assert.equal(eng.cutWire(currentId, uncut[0].id).status, "ignored");

    const outcome = eng.completeResolution();
    if (!cutRes.isBoom) {
      assert.equal(eng.getAlivePlayers().length, aliveBefore);
      if (cutRes.remainingUncut <= 1) {
        assert.equal(outcome.status, "defused_new_bomb");
        assert.equal(eng.wires.every((w) => !w.cut), true, "defused bomb resets to fresh uncut wires");
        assert.equal(eng.wires.filter((w) => w.isBoom).length, 1);
      } else {
        assert.equal(outcome.status, "next_turn");
        // Already-cut wire stays cut and cannot be picked again
        assert.equal(eng.cutWire(eng.getCurrentPlayerId(), target.id).status, "invalid_wire");
      }
    } else if (aliveBefore === 2) {
      assert.equal(outcome.status, "game_over");
      assert.equal(eng.getAlivePlayers().length, 1);
      assert.equal(outcome.winner.id, eng.winnerId);
    } else {
      assert.equal(outcome.status, "new_bomb");
      assert.equal(eng.getAlivePlayers().length, aliveBefore - 1);
      assert.equal(
        eng.wires.length,
        Math.min(aliveBefore, WIRE_PALETTE.length),
        "new bomb has fresh wire count for remaining survivors"
      );
      assert.equal(eng.wires.every((w) => !w.cut), true, "new bomb wires start uncut");
      assert.equal(eng.wires.filter((w) => w.isBoom).length, 1);
    }

    totalCuts += 1;
    assert.ok(totalCuts < 200, "game should terminate cleanly");
  }

  const standings = eng.getStandings();
  assert.equal(standings.length, 10);
  assert.equal(standings[0].alive, true);
  assert.equal(standings[0].rank, 1);
  assert.equal(standings.slice(1).every((p) => !p.alive), true);
});

test("Cutting all safe wires down to 1 wire left defuses the bomb and spawns a fresh bomb", () => {
  const eng = new CutTheWireEngine({ players: makePlayers(2) });
  assert.equal(eng.wires.length, 3);
  assert.equal(eng.roundNumber, 1);

  // Cut both safe wires (leaving only the 1 live wire)
  const safeWires = eng.wires.filter((w) => !w.isBoom);
  assert.equal(safeWires.length, 2);

  const cut1 = eng.cutWire(eng.getCurrentPlayerId(), safeWires[0].id);
  assert.equal(cut1.isBoom, false);
  assert.equal(cut1.remainingUncut, 2);
  assert.equal(eng.completeResolution().status, "next_turn");

  const cut2 = eng.cutWire(eng.getCurrentPlayerId(), safeWires[1].id);
  assert.equal(cut2.isBoom, false);
  assert.equal(cut2.remainingUncut, 1);
  const res2 = eng.completeResolution();
  assert.equal(res2.status, "defused_new_bomb");
  assert.equal(eng.roundNumber, 2);
  assert.equal(eng.wires.length, 3);
  assert.equal(eng.wires.every((w) => !w.cut), true);
  assert.equal(eng.wires.filter((w) => w.isBoom).length, 1);
  assert.equal(eng.getAlivePlayers().length, 2);
});

test("Cut the Wire host serves console, controller, QR, and syncs with Launcher (maxPlayers=10)", async () => {
  const gamesRoot = path.resolve(gameDirectory, "..");
  const host = await startTestHost(gamesRoot);
  const p1 = await createMockController({ playerId: "p_wire_1", port: host.port });

  try {
    // Launcher discovers Cut the Wire! with 2-10 players
    const info = await fetch(`http://127.0.0.1:${host.port}/api/launcher`).then((r) => r.json());
    const meta = info.games.find((g) => g.id === "cut-the-wire");
    assert.ok(meta, "launcher should discover cut-the-wire");
    assert.equal(meta.name, "Cut the Wire!");
    assert.equal(meta.minimumPlayers, 2);
    assert.equal(meta.maximumPlayers, 10);

    // Sign in via Launcher, select Cut the Wire!, verify stay-in + HTTP serving
    p1.setName("Tim");
    await new Promise((r) => setTimeout(r, 40));

    const sel = await fetch(`http://127.0.0.1:${host.port}/api/launcher/select`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ gameId: "cut-the-wire" }),
    });
    assert.equal(sel.status, 200);

    const consoleRes = await fetch(host.consoleUrl);
    assert.equal(consoleRes.status, 200);
    const controllerRes = await fetch(host.controllerUrl);
    assert.equal(controllerRes.status, 200);

    const con = await createMockConsole({ port: host.port });
    await new Promise((r) => setTimeout(r, 60));

    assert.equal(
      con.getPlayerName("p_wire_1"),
      "Tim",
      "SDK console should receive saved launcher player name for Cut the Wire!"
    );

    await con.close();
  } finally {
    await p1.close();
    await host.stop();
  }
});

test("Super Party teams split evenly into N/N-1, use plurality voting, crowd votes, and lives", () => {
  const players = makePlayers(25);
  const seats = buildTeamSeats(players, 4, null, () => 0.1);
  assert.deepEqual(
    seats.map((seat) => seat.memberIds?.length),
    [7, 6, 6, 6]
  );
  assert.deepEqual(
    seats.map((seat) => seat.lives),
    [7, 6, 6, 6]
  );

  const engine = new CutTheWireEngine({ players: seats, rng: () => 0.1 });
  const activeSeat = engine.getCurrentPlayer();
  assert.ok(activeSeat && engine.isCurrentTurnTeamVote());
  const boomWire = engine.wires.find((w) => w.isBoom);
  const safeWire = engine.wires.find((w) => !w.isBoom);
  assert.ok(boomWire && safeWire);

  // Active team members vote: plurality picks boomWire
  engine.castGroupVote(activeSeat.memberIds[0], safeWire.id);
  engine.castGroupVote(activeSeat.memberIds[1], boomWire.id);
  const thirdVote = engine.castGroupVote(activeSeat.memberIds[2], boomWire.id);
  assert.equal(thirdVote.status, "voted");
  assert.equal(thirdVote.leaderWireId, boomWire.id);

  // Non-active player sends Option B crowd pressure vote
  const otherSeat = Array.from(engine.players.values()).find((s) => s.id !== activeSeat.id);
  assert.ok(otherSeat);
  const crowdResult = engine.castCrowdVote(otherSeat.memberIds[0], safeWire.id);
  assert.equal(crowdResult.status, "crowd_voted");
  assert.equal(engine.getVoteTallies().crowdVotesByWire[safeWire.id], 1);

  // Resolving plurality cuts boomWire, costing 1 life without eliminating the team
  const startingLives = activeSeat.lives;
  const cutResult = engine.resolveGroupVote();
  assert.equal(cutResult.status, "cut");
  assert.equal(cutResult.wire.id, boomWire.id);

  const outcome = engine.completeResolution();
  assert.equal(outcome.status, "new_bomb");
  assert.equal(activeSeat.lives, startingLives - 1);
  assert.equal(activeSeat.alive, true);
});
