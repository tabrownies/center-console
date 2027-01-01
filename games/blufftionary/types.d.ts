export type GameMode = "target_score" | "fixed_rounds";

export type EnginePhase =
  | "writing"
  | "reading"
  | "voting"
  | "revealing"
  | "round_summary"
  | "game_over";

export type ScreenPhase = "lobby" | "room_full" | EnginePhase;

export interface WordPrompt {
  word: string;
  definition: string;
}

export interface EnginePlayer {
  id: string;
  name: string;
  color: string;
  score: number;
  roundDelta: number;
  connected: boolean;
}

export interface DefinitionOption {
  id: string;
  text: string;
  authorId: string | null;
  authorName: string | null;
  isReal: boolean;
}

export interface RevealBeat {
  optionId: string;
  text: string;
  isReal: boolean;
  authorId: string | null;
  authorName: string | null;
  voterIds: string[];
  voterNames: string[];
  pointsAwardedByPlayerId: Record<string, number>;
}

export interface SubmissionResult {
  ok: boolean;
  reason?:
    | "not_writing"
    | "unknown_player"
    | "already_submitted"
    | "empty_definition"
    | "definition_too_long";
  allSubmitted: boolean;
}

export interface VoteResult {
  ok: boolean;
  reason?:
    | "not_voting"
    | "unknown_player"
    | "already_voted"
    | "unknown_option"
    | "cannot_vote_for_self";
  allVoted: boolean;
}

export interface EngineSnapshot {
  phase: EnginePhase;
  mode: GameMode;
  targetScore: number;
  totalRounds: number;
  roundNumber: number;
  currentWord: string;
  realDefinition: string;
  players: EnginePlayer[];
  submittedPlayerIds: string[];
  votedPlayerIds: string[];
  options: DefinitionOption[];
  readingIndex: number;
  readingRemainingSeconds: number;
  readingTotalSeconds: number;
  readingPaused: boolean;
  revealBeats: RevealBeat[];
  revealIndex: number;
  revealStage: "votes" | "author";
  winnerIds: string[];
}

export type BlufftionaryHostAction =
  | "start_game"
  | "next_round"
  | "advance_reading"
  | "toggle_reading_pause"
  | "advance_reveal"
  | "return_to_lobby"
  | "reset_words";

export type ControllerToConsoleMessage =
  | { type: "submit_definition"; definition: string }
  | { type: "lock_vote"; optionId: string }
  | { type: "host_action"; action: BlufftionaryHostAction }
  | { type: "host_action"; action: "set_mode"; mode: GameMode }
  | { type: "host_action"; action: "set_target_score"; targetScore: number }
  | { type: "host_action"; action: "set_total_rounds"; totalRounds: number };

export type ConsoleToControllerMessage =
  | {
      type: "state";
      phase: ScreenPhase;
      mode: GameMode;
      targetScore: number;
      totalRounds: number;
      roundNumber: number;
      currentWord: string;
      playerId: string;
      playerName: string;
      playerColor: string;
      score: number;
      roundDelta: number;
      rank: number;
      playerCount: number;
      maximumPlayers: number;
      hasSubmitted: boolean;
      submittedCount: number;
      activePlayerCount: number;
      readingIndex: number;
      readingTotalCount: number;
      readingPaused: boolean;
      playedWordsCount: number;
      totalWordsCount: number;
      votingOptions: Array<{ id: string; label: string; text: string }>;
      hasVoted: boolean;
      lockedOptionId: string | null;
      votedCount: number;
      winnerIds: string[];
      winnerNames: string[];
    }
  | {
      type: "submission_error";
      message: string;
    };
