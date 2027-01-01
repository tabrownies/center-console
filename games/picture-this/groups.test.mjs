import test from "node:test";
import assert from "node:assert/strict";
import {
  getBookIndexForPlayerInGroups,
  getMaximumGroupCount,
  getRecommendedGroupCount,
  splitPlayersIntoGroups,
} from "./console/groups.js";

test("splitPlayersIntoGroups splits evenly into N or N-1 sizes with synchronized steps", () => {
  const players = Array.from({ length: 17 }, (_, index) => `p${index + 1}`);
  const layout = splitPlayersIntoGroups(players, 3);

  assert.deepEqual(
    layout.groups.map((group) => group.length),
    [6, 6, 5]
  );
  assert.equal(layout.totalSteps, 5);
  assert.deepEqual(layout.groupOffsets, [0, 6, 12]);
});

test("sketchbooks stay strictly within each group and never collide on a step", () => {
  const players = Array.from({ length: 20 }, (_, index) => `p${index + 1}`);
  const layout = splitPlayersIntoGroups(players, 4);
  assert.equal(layout.totalSteps, 5);

  for (let step = 0; step < layout.totalSteps; step += 1) {
    const assignedBooks = new Set();
    for (let groupIndex = 0; groupIndex < layout.groups.length; groupIndex += 1) {
      const start = layout.groupOffsets[groupIndex];
      const end = start + layout.groups[groupIndex].length - 1;
      for (const playerId of layout.groups[groupIndex]) {
        const bookIndex = getBookIndexForPlayerInGroups(playerId, step, layout);
        assert.ok(bookIndex >= start && bookIndex <= end);
        assert.ok(!assignedBooks.has(bookIndex));
        assignedBooks.add(bookIndex);
      }
    }
    assert.equal(assignedBooks.size, 20);
  }
});

test("group count clamps cleanly for small and 60-player lobbies", () => {
  assert.equal(getMaximumGroupCount(5), 1);
  assert.equal(getMaximumGroupCount(60), 20);
  assert.equal(getRecommendedGroupCount(6), 1);
  assert.equal(getRecommendedGroupCount(60), 10);
});
