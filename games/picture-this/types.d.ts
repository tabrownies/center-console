export type GamePhase = "lobby" | "intro" | "step" | "showcase";

export type StepKind = "prompt" | "draw" | "guess";

export type ControllerView = "wait" | "prompt" | "draw" | "guess";

export interface PictureThisConfiguration {
  promptSeconds: number;
  drawSeconds: number;
  guessSeconds: number;
  canvasWidth: number;
  canvasHeight: number;
}

export interface LobbyPlayerSummary {
  name: string;
  color: string;
}

export interface TextSketchbookPage {
  kind: "prompt" | "guess";
  authorId: string;
  text: string;
}

export interface DrawingSketchbookPage {
  kind: "draw";
  authorId: string;
  image: string;
}

export type SketchbookPage = TextSketchbookPage | DrawingSketchbookPage;

export interface Sketchbook {
  ownerId: string;
  groupIndex: number;
  pages: SketchbookPage[];
}

export interface StepSubmission {
  submitted: boolean;
  text?: string;
  image?: string;
}

export interface DrawingPoint {
  x: number;
  y: number;
}

export interface DrawingStroke {
  color: string;
  size: number;
  points: DrawingPoint[];
}

export interface BrushSizeOption {
  label: string;
  size: number;
}

export type ControllerToConsoleMessage =
  | { type: "draft_text"; text: string }
  | { type: "submit_text"; text: string }
  | { type: "draft_drawing"; image: string }
  | { type: "submit_drawing"; image: string }
  | { type: "host_start_match" }
  | { type: "host_start_first_step" }
  | { type: "host_advance_step" }
  | { type: "host_showcase_next" }
  | { type: "host_showcase_previous" }
  | { type: "host_return_to_lobby" };

export interface LobbyStateMessage {
  type: "lobby_state";
  players: LobbyPlayerSummary[];
}

export interface WaitingNextGameMessage {
  type: "waiting_next_game";
}

export interface IntroductionMessage {
  type: "intro";
  name: string;
  color: string;
}

export interface StepPromptMessage {
  type: "step_prompt";
  step: number;
  totalSteps: number;
  secondsLeft: number;
  submitted: boolean;
  draftText: string;
  name: string;
  color: string;
}

export interface StepDrawMessage {
  type: "step_draw";
  step: number;
  totalSteps: number;
  secondsLeft: number;
  promptText: string;
  submitted: boolean;
  name: string;
  color: string;
}

export interface StepGuessMessage {
  type: "step_guess";
  step: number;
  totalSteps: number;
  secondsLeft: number;
  image: string;
  submitted: boolean;
  draftText: string;
  name: string;
  color: string;
}

export interface ShowcaseMessage {
  type: "showcase";
  ownerName: string;
  bookNumber: number;
  totalBooks: number;
  name: string;
  color: string;
}

export interface TimerTickMessage {
  type: "timer_tick";
  secondsLeft: number;
}

export type ConsoleToControllerMessage =
  | LobbyStateMessage
  | WaitingNextGameMessage
  | IntroductionMessage
  | StepPromptMessage
  | StepDrawMessage
  | StepGuessMessage
  | ShowcaseMessage
  | TimerTickMessage;
