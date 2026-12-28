export type GamePhase =
  | "lobby"
  | "countdown"
  | "playing"
  | "round_end"
  | "match_end";

export type WallKind = "pagoda" | "stone";

export type SurfaceKind = "pond" | "bamboo" | "sand" | "grass";

export type RenderMode = "tv" | "phone";

export type StealthZonePhase = "holding" | "shrinking";

export interface StealthZoneSnapshot {
  phase: StealthZonePhase;
  stage: number;
  currentX: number;
  currentY: number;
  currentRadius: number;
  targetX: number;
  targetY: number;
  targetRadius: number;
  secondsLeft: number;
}

export interface NinjaColor {
  name: string;
  hood: string;
  dark: string;
  light: string;
}

export interface Point {
  x: number;
  y: number;
}

export interface MapWall {
  kind: WallKind;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface MapPond {
  x: number;
  y: number;
  rx: number;
  ry: number;
}

export interface MapSand {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface MapBamboo {
  x: number;
  y: number;
  r: number;
}

export interface ArenaMap {
  id: string;
  name: string;
  walls: MapWall[];
  ponds: MapPond[];
  sands: MapSand[];
  bamboos: MapBamboo[];
  spawns: Point[];
}

export interface VisionRayHit {
  distance: number;
  x: number;
  y: number;
}

export interface VisionViewer {
  x: number;
  y: number;
  aimAngle: number;
}

export interface ViewerMonkey {
  playerId: string;
  x: number;
  y: number;
  aimAngle: number;
  alive: boolean;
}

export interface RenderedMonkey {
  playerId: string;
  x: number;
  y: number;
  aimAngle: number;
  color: NinjaColor;
  alive: boolean;
  exposed?: boolean;
}

export interface Monkey extends RenderedMonkey {
  name: string;
  shurikensLeft: number;
  reloadTimer: number;
  throwCooldown: number;
  isAiming: boolean;
  clueDistance: number;
}

export interface RenderedShuriken {
  x: number;
  y: number;
  vx: number;
  vy: number;
  spin: number;
}

export interface Shuriken extends RenderedShuriken {
  ownerId: string;
  dead: boolean;
}

export interface WaterRipple {
  x: number;
  y: number;
  age: number;
  life: number;
}

export interface SandFootprint {
  x: number;
  y: number;
  angle: number;
  alpha: number;
}

export interface RenderedBambooLeaf {
  x: number;
  y: number;
  rot: number;
  age: number;
  life: number;
}

export interface BambooLeaf extends RenderedBambooLeaf {
  vx: number;
  vy: number;
  vrot: number;
}

export interface RenderedSmokePoof {
  x: number;
  y: number;
  startRadius: number;
  growRadius: number;
  age: number;
  life: number;
  color?: string;
  outlined?: boolean;
}

export interface SmokePoof extends RenderedSmokePoof {
  vx: number;
  vy: number;
  color: string;
  outlined: boolean;
}

export interface PopBurst {
  x: number;
  y: number;
  age: number;
  life: number;
}

export interface ZenGardenRenderState {
  map: ArenaMap;
  monkeys?: RenderedMonkey[];
  shurikens?: RenderedShuriken[];
  ripples?: WaterRipple[];
  footprints?: SandFootprint[];
  leaves?: RenderedBambooLeaf[];
  smokePoofs?: RenderedSmokePoof[];
  popBursts?: PopBurst[];
  stealthZone?: StealthZoneSnapshot | null;
  time?: number;
  shake?: number;
}

export interface ZenGardenRenderOptions {
  mode?: RenderMode;
  viewerMonkey?: ViewerMonkey | null;
  showVisionCone?: boolean;
}

export interface LobbyPlayerSummary {
  name: string;
  color: string;
}

export interface LobbyStateMessage {
  type: "lobby_state";
  players: LobbyPlayerSummary[];
}

export interface WaitingNextGameMessage {
  type: "waiting_next_game";
}

export interface NinjaStateMessage {
  type: "ninja_state";
  phase: GamePhase;
  name: string;
  colorLight: string;
  alive: boolean;
  exposed: boolean;
  shurikensLeft: number;
  maxShurikens: number;
  wins: number;
  winsNeeded: number;
  mapId: string;
  countdownSecondsLeft?: number;
  stealthZone: StealthZoneSnapshot | null;
  viewerMonkey: ViewerMonkey | null;
  visibleMonkeys: RenderedMonkey[];
  shurikens: RenderedShuriken[];
  ripples: WaterRipple[];
  footprints: SandFootprint[];
  leaves: RenderedBambooLeaf[];
  smokePoofs: RenderedSmokePoof[];
}

export type ControllerToConsoleMessage =
  | { type: "throw_shuriken"; angle?: number }
  | { type: "aim_preview"; active: boolean; angle?: number }
  | { type: "host_start_match" }
  | { type: "host_return_lobby" };

export type ConsoleToControllerMessage =
  | LobbyStateMessage
  | WaitingNextGameMessage
  | NinjaStateMessage;
