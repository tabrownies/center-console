export type EnginePhase = "playing" | "voting" | "round_over";

export type ScreenPhase =
  | "lobby"
  | "room_full"
  | "playing"
  | "voting"
  | "round_over";

export interface EnginePlayer {
  id: string;
  name: string;
  color: string;
  score: number;
  roundWins: number;
}

export interface WordEntry {
  id: number;
  text: string;
  normalizedText: string;
  playerId: string;
  playerName: string;
  verified: boolean;
}

export interface ActiveChallenge {
  wordEntry: WordEntry;
  challengerId: string;
  challengerName: string;
  eligibleVoterIds: string[];
  votes: Record<string, boolean>;
  remainingSeconds: number;
}

export interface ChallengeOutcome {
  wordId: number;
  wordText: string;
  wordPlayerId: string;
  wordPlayerName: string;
  challengerId: string;
  challengerName: string;
  isValid: boolean;
  validVotes: number;
  invalidVotes: number;
  bonusHolderId: string | null;
  bonusHolderName: string | null;
  lockoutSeconds: number;
  revertedScores: boolean;
}

export interface WordSubmissionResult {
  ok: boolean;
  reason?:
    | "not_playing"
    | "unknown_player"
    | "locked_out"
    | "already_holder"
    | "empty_word"
    | "word_too_long"
    | "duplicate_word"
    | "rejected_word";
  wordEntry?: WordEntry;
}

export interface CallWordResult {
  ok: boolean;
  reason?:
    | "not_playing"
    | "unknown_player"
    | "no_active_word"
    | "stale_word"
    | "cannot_call_own_word"
    | "already_verified"
    | "locked_out";
  challenge?: ActiveChallenge;
}

export interface CastVoteResult {
  ok: boolean;
  reason?: "not_voting" | "ineligible_voter" | "already_voted";
  resolved: boolean;
  outcome?: ChallengeOutcome;
}

export interface EngineSnapshot {
  phase: EnginePhase;
  roundNumber: number;
  category: string;
  winScore: number;
  players: EnginePlayer[];
  currentWord: WordEntry | null;
  wordHistory: WordEntry[];
  usedNormalizedWords: string[];
  rejectedNormalizedWords: string[];
  lockoutHolderId: string | null;
  lockoutRemainingSeconds: number;
  activeChallenge: ActiveChallenge | null;
  lastChallengeOutcome: ChallengeOutcome | null;
  winnerId: string | null;
}

export type LastWordWinGoal = 15 | 20 | 25;

export type LastWordHostAction =
  | "start_round"
  | "new_category"
  | "skip_category"
  | "return_to_lobby"
  | "set_goal";

export type ControllerToConsoleMessage =
  | { type: "submit_word"; word: string }
  | { type: "call_word"; wordId: number }
  | { type: "cast_vote"; counts: boolean }
  | {
      type: "host_action";
      action:
        | "start_round"
        | "new_category"
        | "skip_category"
        | "return_to_lobby";
    }
  | { type: "host_action"; action: "set_goal"; goal: LastWordWinGoal };

export type ConsoleToControllerMessage =
  | {
      type: "state";
      phase: ScreenPhase;
      roundNumber: number;
      category: string;
      winScore: number;
      playerId: string;
      playerName: string;
      playerColor: string;
      score: number;
      roundWins: number;
      rank: number;
      playerCount: number;
      maximumPlayers: number;
      isCurrentHolder: boolean;
      currentWord: WordEntry | null;
      usedNormalizedWords: string[];
      rejectedNormalizedWords: string[];
      lockoutHolderId: string | null;
      lockoutHolderName: string | null;
      lockoutRemainingSeconds: number;
      challenge: {
        wordId: number;
        wordText: string;
        wordPlayerId: string;
        wordPlayerName: string;
        challengerId: string;
        challengerName: string;
        canVote: boolean;
        hasVoted: boolean;
        myVote: boolean | null;
        votesCastCount: number;
        eligibleVoterCount: number;
        remainingSeconds: number;
      } | null;
      lastOutcome: ChallengeOutcome | null;
      winnerId: string | null;
      winnerName: string | null;
    }
  | {
      type: "word_rejected";
      reason: string;
      message: string;
    };
