export type EngineStateValue = "picking_wire" | "resolving_cut" | "game_over";

export type GamePhase = "lobby" | "playing" | "ended";

export type VisualStage =
  | "picking"
  | "snipping"
  | "suspense"
  | "safe"
  | "countdown"
  | "boom";

export interface WireColorDefinition {
  key: string;
  name: string;
  hex: string;
  dark: string;
  light: string;
}

export interface PublicWire extends WireColorDefinition {
  id: string;
  index: number;
  cut: boolean;
  cutBy: string | null;
}

export interface Wire extends PublicWire {
  isBoom: boolean;
}

export interface EnginePlayerInput {
  id: string;
  name: string;
  color?: string;
  avatar?: string;
}

export interface EnginePlayer {
  id: string;
  name: string;
  color: string;
  avatar: string;
  alive: boolean;
  cutsSurvived: number;
  eliminatedRound: number | null;
}

export interface StandingEntry {
  rank: number;
  id: string;
  name: string;
  color: string;
  avatar: string;
  alive: boolean;
  cutsSurvived: number;
  eliminatedRound: number | null;
}

export interface PendingCut {
  playerId: string;
  wireId: string;
  isBoom: boolean;
}

export type HoverWireResult =
  | { status: "ignored" }
  | { status: "not_your_turn" }
  | { status: "invalid_wire" }
  | { status: "hovered"; wire: Wire };

export interface CutWireSuccessResult {
  status: "cut";
  player: EnginePlayer | undefined;
  wire: Wire;
  isBoom: boolean;
  remainingUncut: number;
}

export type CutWireResult =
  | { status: "ignored" }
  | { status: "not_your_turn" }
  | { status: "invalid_wire" }
  | CutWireSuccessResult;

export interface GameOverOutcome {
  status: "game_over";
  eliminatedPlayer: EnginePlayer | undefined;
  wire: Wire | undefined;
  winner: EnginePlayer | null;
  standings: StandingEntry[];
}

export type ResolutionOutcome =
  | { status: "ignored" }
  | {
      status: "defused_new_bomb";
      roundNumber: number;
      nextPlayer: EnginePlayer | null;
    }
  | { status: "next_turn"; nextPlayer: EnginePlayer | null }
  | GameOverOutcome
  | {
      status: "new_bomb";
      eliminatedPlayer: EnginePlayer | undefined;
      wire: Wire | undefined;
      roundNumber: number;
      nextPlayer: EnginePlayer | null;
    };

export type ControllerToConsoleMessage =
  | { type: "hover_wire"; wireId: string }
  | { type: "cut_wire"; wireId: string }
  | { type: "host_start_game" }
  | { type: "host_return_to_lobby" };

export interface LobbyControllerState {
  type: "state";
  screen: "lobby";
  name: string;
  avatar: string;
  playerCount: number;
}

export interface PickControllerState {
  type: "state";
  screen: "pick";
  name: string;
  avatar: string;
  roundNumber: number;
  wires: PublicWire[];
  selectedWireId: string | null;
  cutsSurvived: number;
  turnDurationMs: number;
  turnRemainingMs: number;
}

export interface WatchControllerState {
  type: "state";
  screen: "watch";
  name: string;
  avatar: string;
  isMyTurn: boolean;
  currentPlayerName: string;
  currentPlayerAvatar: string;
  hoveredWireName: string | null;
  hoveredWireHex: string | null;
  lastCutWireName: string | null;
  lastCutPlayerName: string | null;
  visualStage: VisualStage;
  countdownVal: number | null;
}

export interface EliminatedControllerState {
  type: "state";
  screen: "eliminated";
  name: string;
  avatar: string;
  cutsSurvived: number;
  currentPlayerName: string;
  visualStage: VisualStage;
  countdownVal: number | null;
}

export interface SpectatorControllerState {
  type: "state";
  screen: "spectator";
  name: string;
  avatar: string;
  title: string;
  subtitle: string;
}

export interface EndedControllerState {
  type: "state";
  screen: "ended";
  name: string;
  avatar: string;
  isWinner: boolean;
  winnerName: string;
  myRank: number | null;
  myCuts: number;
}

export type ConsoleToControllerMessage =
  | LobbyControllerState
  | PickControllerState
  | WatchControllerState
  | EliminatedControllerState
  | SpectatorControllerState
  | EndedControllerState;
