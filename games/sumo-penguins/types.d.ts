export type MapId = "classic" | "donut" | "star";

export type MapSelection = "random" | MapId;

export interface MapDefinition {
  id: MapId;
  name: string;
  subtitle: string;
}

export type ActiveGamePhase =
  | "aiming"
  | "countdown"
  | "launching"
  | "breaking"
  | "ended";

export type GamePhase = "lobby" | "intro" | ActiveGamePhase;

export interface Vector2D {
  x: number;
  y: number;
}

export interface SpawnTransform {
  x: number;
  y: number;
  angle: number;
}

export interface IceState {
  iceRadius: number;
  innerHoleRadius: number;
}

export interface NextIceState {
  nextIceRadius: number;
  nextInnerHoleRadius: number;
}

export interface RenderIceBounds {
  mapId: MapId;
  iceRadius: number;
  nextIceRadius: number;
  innerHoleRadius: number;
  nextInnerHoleRadius: number;
}

export interface AimVector {
  dx: number;
  dy: number;
  power: number;
}

export interface PublicPenguin {
  id: string;
  playerId: string;
  color: string;
  x: number;
  y: number;
  angle: number;
  alive: boolean;
  fallProgress: number;
  aim: AimVector | null;
}

export interface Penguin extends PublicPenguin {
  vx: number;
  vy: number;
  aim: AimVector;
}

export interface ArenaEffect {
  x: number;
  y: number;
  progress: number;
}

export interface IceChunk {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
  size: number;
  progress: number;
}

export interface PublicArenaState {
  mapId: MapId;
  iceRadius: number;
  nextIceRadius: number;
  innerHoleRadius: number;
  nextInnerHoleRadius: number;
  splashes: ArenaEffect[];
  bonks: ArenaEffect[];
  snowPuffs: ArenaEffect[];
  iceChunks: IceChunk[];
  penguins: PublicPenguin[];
}

export interface DrawArenaOptions {
  ownerPlayerId?: string | null;
  localAims?: Map<string, AimVector> | null;
  touchedPenguinIds?: Set<string> | null;
  showAllArrows?: boolean;
  time?: number;
  shakeOffset?: Vector2D;
}

export interface LobbyPlayer {
  name: string;
  color: string;
}

export interface LobbyMapSummary {
  id: MapId;
  name: string;
}

export type ControllerToConsoleMessage =
  | { type: "aim_update"; aims: Record<string, AimVector> }
  | { type: "lock_in"; aims: Record<string, AimVector> }
  | { type: "host_select_map"; mapId: MapSelection }
  | { type: "host_start_game" }
  | { type: "host_launch_now" }
  | { type: "host_play_again" }
  | { type: "host_return_lobby" };

export interface LobbyStateControllerMessage {
  type: "lobby_state";
  players: LobbyPlayer[];
  selectedMapId: MapSelection;
  maps: LobbyMapSummary[];
}

export interface WaitingNextGameControllerMessage {
  type: "waiting_next_game";
}

export interface IntroControllerMessage {
  type: "intro";
  name: string;
  color: string;
}

export interface GameStateControllerMessage {
  type: "game_state";
  phase: ActiveGamePhase;
  turnNumber: number;
  playerId: string;
  name: string;
  color: string;
  aliveCount: number;
  locked: boolean;
  winnerName: string | null;
  isWinner: boolean;
  arena: PublicArenaState;
}

export type ConsoleToControllerMessage =
  | LobbyStateControllerMessage
  | WaitingNextGameControllerMessage
  | IntroControllerMessage
  | GameStateControllerMessage;
