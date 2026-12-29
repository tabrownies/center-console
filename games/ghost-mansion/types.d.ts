export type GamePhase = "lobby" | "countdown" | "playing" | "ended";

export type MatchWinner = "seekers" | "ghost" | "draw";

export type PlayerRole = "ghost" | "seeker";

export type PlayerStatus = "playing" | "downed" | "won" | "lost" | "draw";

export type PlayerRange = "2–5P" | "6–9P";

export type DangerZoneStage = "warning" | "active" | "clearing";

export interface Point {
  x: number;
  y: number;
}

export interface Wall {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CircleObstacle {
  x: number;
  y: number;
  radius: number;
}

export interface MapDefinition {
  id: string;
  name: string;
  playerRange: PlayerRange;
  width: number;
  height: number;
  walls: Wall[];
  circles?: CircleObstacle[];
  seekerSpawns: Point[];
  ghostSpawns: Point[];
}

export interface RayCastHit {
  distance: number;
  x: number;
  y: number;
}

export interface DangerZone {
  x: number;
  y: number;
  stage: DangerZoneStage;
  timeRemaining: number;
  progress: number;
}

export interface SeekerState {
  playerId: string;
  color: string;
  x: number;
  y: number;
  angle: number;
  battery: number;
  flashlightOn: boolean;
  minOnTimer: number;
  rechargeLockout: number;
  downed: boolean;
  reviveProgress: number;
  invulnerableTimer: number;
  damageDealt: number;
  revives: number;
  reviveSecondsGiven: number;
  distanceTraveled: number;
}

export interface GhostState {
  playerId: string;
  x: number;
  y: number;
  hp: number;
  visible: boolean;
  beingBurned: boolean;
  escapeBoostTimer: number;
  touchRevealTimer: number;
  chargeTime: number;
  chargeReady: boolean;
  distanceTraveled: number;
}

export interface RenderGhostState {
  x: number;
  y: number;
  visible: boolean;
  beingBurned: boolean;
  chargeProgress: number;
  chargeReady: boolean;
}

export interface RenderState {
  seekers: SeekerState[];
  dangerZones: DangerZone[];
  lightningAlpha: number;
  ghost: RenderGhostState | null;
}

export interface DrawArenaOptions {
  showGhostAlways?: boolean;
  level?: MapDefinition;
}

export interface LobbyPlayer {
  playerId: string;
  name: string;
  color: string;
  isGhost: boolean;
}

export interface LobbyMapOption {
  id: string;
  name: string;
}

export type ControllerToConsoleMessage =
  | { type: "leave_lobby" }
  | { type: "main_select_ghost"; playerId: string }
  | { type: "main_select_map"; mapId: string }
  | { type: "main_start_game" }
  | { type: "main_random_ghost" }
  | { type: "main_return_to_lobby" };

export interface LobbyStateMessage {
  type: "lobby_state";
  players: LobbyPlayer[];
  selectedMapId: string;
  maps: LobbyMapOption[];
}

export interface ResumeGameMessage {
  type: "resume_game";
}

export interface WaitingNextGameMessage {
  type: "waiting_next_game";
}

export interface GameStateMessage {
  type?: undefined;
  role: PlayerRole;
  mapId: string | null;
  phase: GamePhase;
  countdown: number;
  winner: MatchWinner | null;
  status: PlayerStatus;
  proximity: number;
  meterRatio: number;
  color?: string;
  state: RenderState;
}

export type ConsoleToControllerMessage =
  | LobbyStateMessage
  | ResumeGameMessage
  | WaitingNextGameMessage
  | GameStateMessage;
