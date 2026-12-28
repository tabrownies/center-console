export type SpectrumPair = [string, string];

export type GamePhase =
  | "lobby"
  | "intro"
  | "write"
  | "guess"
  | "reveal"
  | "round_scores"
  | "final";

export type ScreenName = "lobby" | "intro" | "write" | "wheel" | "scores";

export type ControllerViewName = "wait" | "write" | "guess" | "own" | "score";

export interface WheelNeedle {
  value: number;
  color?: string;
  label?: string;
  highlight?: boolean;
}

export interface DrawWheelOptions {
  target?: number | null;
  revealProgress?: number;
  needles?: WheelNeedle[];
  leftLabel?: string;
  rightLabel?: string;
}

export interface RoundEntry {
  playerId: string;
  pair: SpectrumPair;
  target: number;
  clue: string | null;
}

export interface PlayerGuess {
  value: number;
  locked: boolean;
}

export interface TurnResult {
  authorPoints: number;
  guesserScores: Map<string, number>;
  sumPoints: number;
  guesserCount: number;
}

export interface StandingRow {
  playerId: string;
  name: string;
  color: string;
  score: number;
}

export interface LobbyPlayer {
  name: string;
  color: string;
}

export interface GuessWheelState {
  leftLabel: string;
  rightLabel: string;
  value: number;
  locked: boolean;
  color: string;
}

export type SamePageHostAction =
  | "start_game"
  | "advance_phase"
  | "return_to_lobby";

export type ControllerToConsoleMessage =
  | { type: "submit_clue"; clue: string }
  | { type: "draft_guess"; value: number }
  | { type: "submit_guess"; value: number }
  | { type: "host_action"; action: SamePageHostAction };

export interface LobbyStateMessage {
  type: "lobby_state";
  players: LobbyPlayer[];
}

export interface WaitingNextGameMessage {
  type: "waiting_next_game";
}

export interface IntroMessage {
  type: "intro";
  totalScore: number;
  color: string;
  name: string;
}

export interface WriteClueMessage {
  type: "write_clue";
  round: number;
  totalRounds: number;
  leftLabel: string;
  rightLabel: string;
  target: number;
  maxWords: number;
  submitted: boolean;
  clue: string;
  totalScore: number;
  color: string;
  name: string;
}

export interface WatchingOwnClueMessage {
  type: "watching_own_clue";
  round: number;
  leftLabel: string;
  rightLabel: string;
  target: number;
  clue: string;
  totalScore: number;
  color: string;
  name: string;
}

export interface GuessClueMessage {
  type: "guess_clue";
  round: number;
  authorName: string;
  authorColor: string;
  leftLabel: string;
  rightLabel: string;
  clue: string;
  guess: number;
  locked: boolean;
  totalScore: number;
  color: string;
  name: string;
}

export interface RevealResultMessage {
  type: "reveal_result";
  isAuthor: boolean;
  earned: number;
  guesserSum: number;
  guesserCount: number;
  totalScore: number;
  color: string;
  name: string;
}

export interface StandingsMessage {
  type: "standings";
  isFinal: boolean;
  round: number;
  totalRounds: number;
  rank: number;
  totalScore: number;
  color: string;
  name: string;
}

export type ConsoleToControllerMessage =
  | LobbyStateMessage
  | WaitingNextGameMessage
  | IntroMessage
  | WriteClueMessage
  | WatchingOwnClueMessage
  | GuessClueMessage
  | RevealResultMessage
  | StandingsMessage;
