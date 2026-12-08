export type GamePhase = "lobby" | "countdown" | "playing" | "ended";

export type GameMode = "solo" | "race" | "blitz";

export interface CatalogImageReference {
  id: string;
  src: string;
  name?: string;
}

export interface CatalogImage extends CatalogImageReference {
  name: string;
  isPlaceholder: boolean;
}

export interface AssetPackImage {
  id: string;
  fileName: string;
  name: string;
  src: string;
}

export interface AssetPack {
  id: string;
  name: string;
  imageCount: number;
  images: AssetPackImage[];
}

export interface DeckTier {
  order: number;
  needed: number;
  symbolsPerCard: number;
}

export interface CardLayoutItem {
  imageId: string;
  x: number;
  y: number;
  r: number;
  rot: number;
}

export interface RenderableCardItem {
  imageId: string;
  x: number;
  y: number;
  r: number;
  rot?: number;
  src?: string;
}

export interface EnrichedCardLayoutItem extends CardLayoutItem {
  src: string;
}

export interface CardDefinition {
  cardId: number;
  imageIds: string[];
}

export interface SpotPlayerInput {
  id: string;
  name: string;
  color?: string;
}

export interface TimelinePoint {
  tMs: number;
  score: number;
}

export interface SoloSplit {
  imageId: string;
  splitMs: number;
  elapsedMs: number;
}

export interface SoloSplitWithImage extends SoloSplit {
  image: CatalogImageReference | undefined;
}

export interface BlitzCycleEntry {
  cardId: number;
  dueAtDraw: number;
}

export interface SpotPlayerState {
  id: string;
  name: string;
  color: string;
  isActive: boolean;
  activeCardId: number | null;
  activeLayout: CardLayoutItem[] | null;
  cardSeq: number;
  remaining: number;
  drawnNewCount: number;
  postponedQueue: number[];
  blitzCycleQueue: BlitzCycleEntry[];
  blitzDrawCount: number;
  seenOrder: number[];
  seenSet: Set<number>;
  score: number;
  lastScoreAt: number;
  timeline: TimelinePoint[];
  splits: SoloSplit[];
  cardShownAt: number;
  lockoutUntil: number;
  finishedAt: number | null;
  finishPlace: number | null;
}

export interface SpotGameEngineOptions {
  mode: GameMode;
  images: CatalogImageReference[];
  players: SpotPlayerInput[];
  deckSize?: number;
  durationSec?: number;
  soloPlayerId?: string | null;
  preferredOrder?: number | null;
  randomRotation?: boolean;
  nowMs?: number;
  rng?: () => number;
}

export interface ConsoleCardPayload {
  roundId: number;
  cardId: number;
  items: CardLayoutItem[];
}

export interface PlayerCardPayload {
  roundId: number;
  mode: GameMode;
  isActive: boolean;
  cardId: number | null;
  cardSeq: number;
  items: CardLayoutItem[] | null;
  remaining: number | null;
  score: number;
  canCycle: boolean;
  finished: boolean;
  finishPlace: number | null;
  finishedAt: number | null;
}

export type CycleCardResult =
  | { status: "ignored" }
  | { status: "cycled"; card: PlayerCardPayload | null };

export interface MatchGuessResult {
  status: "match";
  playerId: string;
  playerName: string;
  playerColor: string;
  imageId: string;
  image: CatalogImageReference | undefined;
  roundId: number;
  elapsedMs: number;
  splitMs: number;
  playerFinished: boolean;
  finishPlace: number | null;
  gameFinished: boolean;
  tvCard: ConsoleCardPayload;
}

export type SubmitGuessResult =
  | { status: "ended" }
  | { status: "ignored" }
  | { status: "locked"; remainingMs: number }
  | { status: "stale" }
  | { status: "wrong"; lockoutMs: number }
  | MatchGuessResult;

export interface SoloSummary {
  mode: "solo";
  deckSize: number;
  player: {
    id: string;
    name: string;
    color: string;
    totalMs: number;
    splits: SoloSplitWithImage[];
  };
}

export interface StandingGraphEntry {
  rank: number;
  id: string;
  name: string;
  color: string;
  score: number;
  remaining?: number;
  finishedAt?: number | null;
  timeline: TimelinePoint[];
}

export interface RaceStandingEntry extends StandingGraphEntry {
  remaining: number;
  finishedAt: number | null;
  finishPlace: number | null;
}

export interface RaceSummary {
  mode: "race";
  deckSize: number;
  durationMs: number;
  standings: RaceStandingEntry[];
}

export interface BlitzStandingEntry extends StandingGraphEntry {
  lastScoreAt: number;
}

export interface BlitzSummary {
  mode: "blitz";
  durationMs: number;
  standings: BlitzStandingEntry[];
}

export type GameSummary = SoloSummary | RaceSummary | BlitzSummary;

export interface PlayerPreloadState {
  loaded: number;
  total: number;
  ready: boolean;
}

export interface SessionHighScoreEntry {
  name: string;
  color: string;
  timeMs: number;
  achievedAt: number;
}

export type ControllerToConsoleMessage =
  | { type: "preload_progress"; loaded: number; total: number; ready: boolean }
  | { type: "guess"; imageId: string; roundId: number }
  | { type: "cycle" };

export interface CatalogMessage {
  type: "catalog";
  images: Array<{ id: string; src: string }>;
}

export interface FoundFlashMessage {
  type: "found_flash";
  playerId: string;
  playerName: string;
  playerColor: string;
  imageId: string;
  imageSrc: string;
}

export interface LobbyControllerState {
  type: "state";
  screen: "lobby";
  name: string;
  mode: GameMode;
  subtitle: string;
}

export interface CountdownControllerState {
  type: "state";
  screen: "countdown";
  name: string;
  mode: GameMode;
  subtitle: string;
}

export interface EndedControllerState {
  type: "state";
  screen: "ended";
  name: string;
  mode: GameMode;
  title: string;
  subtitle: string;
}

export interface SpectatorControllerState {
  type: "state";
  screen: "spectator";
  name: string;
  mode: GameMode;
  title: string;
  subtitle: string;
}

export interface FinishedControllerState {
  type: "state";
  screen: "finished";
  name: string;
  mode: GameMode;
  title: string;
  subtitle: string;
}

export interface PlayControllerState {
  type: "state";
  screen: "play";
  name: string;
  gameId: number;
  roundId: number;
  mode: GameMode;
  cardId: number | null;
  cardSeq: number;
  items: EnrichedCardLayoutItem[];
  remaining: number | null;
  score: number;
  canCycle: boolean;
  justScored: boolean;
  lockoutMs: number;
}

export type ControllerStateMessage =
  | LobbyControllerState
  | CountdownControllerState
  | EndedControllerState
  | SpectatorControllerState
  | FinishedControllerState
  | PlayControllerState;

export type ConsoleToControllerMessage =
  | CatalogMessage
  | FoundFlashMessage
  | ControllerStateMessage;
