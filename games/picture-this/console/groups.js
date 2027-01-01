export const MINIMUM_PLAYERS_PER_GROUP = 3;
export const DEFAULT_TARGET_GROUP_SIZE = 6;

/**
 * Maximum number of valid groups (each with at least 3 players).
 * @param {number} playerCount
 * @returns {number}
 */
export function getMaximumGroupCount(playerCount) {
  return Math.max(1, Math.floor(playerCount / MINIMUM_PLAYERS_PER_GROUP));
}

/**
 * Recommended group count for a lobby size in Pro Super Party mode.
 * Single group up to 8 players; otherwise targets ~6 players per group.
 * @param {number} playerCount
 * @returns {number}
 */
export function getRecommendedGroupCount(playerCount) {
  if (playerCount <= 8) return 1;
  const maxGroups = getMaximumGroupCount(playerCount);
  return Math.min(
    maxGroups,
    Math.max(2, Math.round(playerCount / DEFAULT_TARGET_GROUP_SIZE))
  );
}

/**
 * Split players evenly into `groupCount` groups of size N or N-1.
 * @param {readonly string[]} playerIds
 * @param {number} requestedGroupCount
 * @returns {{
 *   groups: string[][];
 *   totalSteps: number;
 *   groupOffsets: number[];
 *   playerPlacement: Map<string, { groupIndex: number; indexInGroup: number }>;
 * }}
 */
export function splitPlayersIntoGroups(playerIds, requestedGroupCount) {
  const maxGroups = getMaximumGroupCount(playerIds.length);
  const groupCount = Math.max(1, Math.min(maxGroups, Math.floor(requestedGroupCount || 1)));
  const baseSize = Math.floor(playerIds.length / groupCount);
  const remainder = playerIds.length % groupCount;

  /** @type {string[][]} */
  const groups = [];
  /** @type {number[]} */
  const groupOffsets = [];
  /** @type {Map<string, { groupIndex: number; indexInGroup: number }>} */
  const playerPlacement = new Map();

  let cursor = 0;
  for (let groupIndex = 0; groupIndex < groupCount; groupIndex += 1) {
    const size = baseSize + (groupIndex < remainder ? 1 : 0);
    const members = playerIds.slice(cursor, cursor + size);
    groupOffsets.push(cursor);
    groups.push(members);
    for (let indexInGroup = 0; indexInGroup < members.length; indexInGroup += 1) {
      playerPlacement.set(members[indexInGroup], { groupIndex, indexInGroup });
    }
    cursor += size;
  }

  const totalSteps =
    groups.length > 0 ? Math.min(...groups.map((group) => group.length)) : 0;

  return { groups, totalSteps, groupOffsets, playerPlacement };
}

/**
 * Compute the global sketchbook index assigned to a player on a given step
 * so sketchbooks only circulate within the player's own group.
 * @param {string} playerId
 * @param {number} step
 * @param {{
 *   groups: string[][];
 *   groupOffsets: number[];
 *   playerPlacement: Map<string, { groupIndex: number; indexInGroup: number }>;
 * }} layout
 * @returns {number}
 */
export function getBookIndexForPlayerInGroups(playerId, step, layout) {
  const placement = layout.playerPlacement.get(playerId);
  if (!placement) return -1;
  const group = layout.groups[placement.groupIndex];
  if (!group || group.length === 0) return -1;
  const groupSize = group.length;
  const localBookIndex =
    (placement.indexInGroup - (step % groupSize) + groupSize) % groupSize;
  return layout.groupOffsets[placement.groupIndex] + localBookIndex;
}
