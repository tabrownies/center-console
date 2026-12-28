export type GamePhase =
  | "lobby"
  | "countdown"
  | "playing"
  | "round_end"
  | "match_end";

export interface PlayerColor {
  name: string;
  body: string;
  light: string;
}

export interface Point {
  x: number;
  y: number;
}

export interface PoolObstacle {
  kind: "pool";
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ChairObstacle {
  kind: "chair";
  x: number;
  y: number;
  w: number;
  h: number;
  color?: string;
}

export interface CabanaObstacle {
  kind: "cabana";
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface UmbrellaObstacle {
  kind: "umbrella";
  x: number;
  y: number;
  r: number;
  colorA: string;
  colorB: string;
}

export type ArenaObstacle =
  | PoolObstacle
  | ChairObstacle
  | CabanaObstacle
  | UmbrellaObstacle;

export interface ArenaMap {
  id: string;
  name: string;
  obstacles: ArenaObstacle[];
}

export interface RenderableCharacter {
  id: string;
  x: number;
  y: number;
  facing?: number;
  walkPhase?: number;
  posing?: boolean;
  throwAnim?: number;
  exposed?: boolean;
  alive: boolean;
}

export interface MiniMapCharacter {
  id: string;
  x: number;
  y: number;
  facing: number;
  walkPhase: number;
  posing: boolean;
  throwAnim: number;
  exposed?: boolean;
  alive: boolean;
}

export interface PlayerCharacter {
  id: string;
  playerId: string;
  name: string;
  isNpc: false;
  x: number;
  y: number;
  facing: number;
  walkPhase: number;
  posing: boolean;
  throwAnim: number;
  alive: boolean;
  balloonsLeft: number;
  reloadTimer: number;
  throwCooldown: number;
  exposedTimer: number;
  streak: number;
  personalBanner: string;
  personalBannerTimer: number;
}

export interface NonPlayerCharacter {
  id: string;
  playerId: null;
  name: string;
  isNpc: true;
  x: number;
  y: number;
  facing: number;
  walkPhase: number;
  posing: boolean;
  throwAnim: number;
  alive: boolean;
  aiTimer: number;
  aiAngle: number;
}

export type ArenaCharacter = PlayerCharacter | NonPlayerCharacter;

export interface WaterBalloon {
  ownerId: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  distance: number;
  maxDistance: number;
  mega: boolean;
  done: boolean;
}

export interface Puddle {
  x: number;
  y: number;
  radius: number;
  rot?: number;
  color?: string;
  alpha: number;
}

export interface SplashEffect {
  x: number;
  y: number;
  radius: number;
  mega: boolean;
  age: number;
  life: number;
}

export interface ArcadePopup {
  x: number;
  y: number;
  text: string;
  color?: string;
  tilt?: number;
  age: number;
  life: number;
}

export interface PoolArenaRenderState {
  map: ArenaMap;
  characters?: RenderableCharacter[];
  balloons?: WaterBalloon[];
  puddles?: Puddle[];
  splashes?: SplashEffect[];
  popups?: ArcadePopup[];
  safeRadius?: number | null;
  umbrellaBlowProgress?: number;
  time?: number;
  shake?: number;
}

export interface PoolArenaRenderOptions {
  highlightCharacterId?: string | null;
  isMiniMap?: boolean;
  aimPreviewAngle?: number | null;
  aimPreviewMega?: boolean;
}

export interface LobbyPlayer {
  name: string;
  color: string;
}

export interface LobbyStateMessage {
  type: "lobby_state";
  players: LobbyPlayer[];
}

export interface WaitingNextGameMessage {
  type: "waiting_next_game";
}

export interface BrawlStateMessage {
  type: "brawl_state";
  phase: GamePhase;
  name: string;
  colorLight: string;
  alive: boolean;
  exposed: boolean;
  posing: boolean;
  balloonsLeft: number;
  maxBalloons: number;
  onFire: boolean;
  dryCooldown: number;
  banner: string;
  wins: number;
  winsNeeded: number;
  mapId: string;
  myCharacterId: string;
  safeRadius: number | null;
  umbrellaBlowProgress: number;
  characters: MiniMapCharacter[];
  balloons: WaterBalloon[];
  splashes: SplashEffect[];
  puddles: Puddle[];
  popups: ArcadePopup[];
}

export type ControllerToConsoleMessage =
  | { type: "snap_aim" }
  | { type: "toss_balloon"; angle?: number }
  | { type: "host_start_match" }
  | { type: "host_return_to_lobby" };

export type ConsoleToControllerMessage =
  | LobbyStateMessage
  | WaitingNextGameMessage
  | BrawlStateMessage;
