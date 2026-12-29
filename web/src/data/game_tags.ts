export const GAME_ORIGINS = [
  "built-in",
  "first-party",
  "third-party",
] as const;

export type GameOrigin = (typeof GAME_ORIGINS)[number];

export const GAME_PLAY_STYLE_TAGS = [
  "competitive",
  "team",
  "cooperative",
  "non-competitive",
] as const;

export const GAME_TAGS = [
  // Play styles (always sorted first)
  ...GAME_PLAY_STYLE_TAGS,
  // Genres and vibes
  "party",
  "action",
  "asymmetric",
  "drawing",
  "word",
  "bluffing",
  "stealth",
  "strategy",
  "quick-rounds",
  "tournament",
] as const;

export type GameTag = (typeof GAME_TAGS)[number];

const GAME_TAG_LABELS: Record<GameTag, string> = {
  competitive: "Competitive",
  team: "Team",
  cooperative: "Cooperative",
  "non-competitive": "Non-Competitive",
  party: "Party",
  action: "Action",
  asymmetric: "Asymmetric",
  drawing: "Drawing",
  word: "Word",
  bluffing: "Bluffing",
  stealth: "Stealth",
  strategy: "Strategy",
  "quick-rounds": "Quick Rounds",
  tournament: "Tournament",
};

const GAME_ORIGIN_LABELS: Record<GameOrigin, string> = {
  "built-in": "Built-in",
  "first-party": "First-Party",
  "third-party": "Third-Party",
};

const PLAY_STYLE_TAG_SET = new Set<string>(GAME_PLAY_STYLE_TAGS);

export function sortGameTags(tags: readonly GameTag[]): GameTag[] {
  const uniqueTags = Array.from(new Set(tags));
  return uniqueTags.sort(
    (firstTag, secondTag) =>
      GAME_TAGS.indexOf(firstTag) - GAME_TAGS.indexOf(secondTag)
  );
}

export function isPlayStyleTag(tag: GameTag): boolean {
  return PLAY_STYLE_TAG_SET.has(tag);
}

export function formatTagLabel(tag: GameTag): string {
  return GAME_TAG_LABELS[tag];
}

export function formatOriginLabel(origin: GameOrigin): string {
  return GAME_ORIGIN_LABELS[origin];
}

export const SHOW_PRICE_TAG = false;

export function formatPriceLabel(priceCents: number): string {
  if (priceCents <= 0) {
    return "Free";
  }
  return `$${(priceCents / 100).toFixed(2)}`;
}
