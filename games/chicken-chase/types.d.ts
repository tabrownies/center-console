import type * as THREE from "/console/lib/three.module.js";

export type GamePhase = "lobby" | "headstart" | "playing" | "ended";

export type MatchWinner = "chicken" | "cowboys";

export type ControllerScreenName = "wait" | "chicken" | "cowboy";

export interface GameConfiguration {
  headStartSeconds: number;
  roundSeconds: number;
  roundSecondsByCowboys: Record<number, number>;
  chickenSpeed: number;
  chickenBoostSpeed: number;
  cowboySpeed: number;
  flutterDuration: number;
  flutterCooldown: number;
  chickenHitInvulnSeconds: number;
  chickenHitBoostSeconds: number;
  diveSpeed: number;
  diveDuration: number;
  diveRecoverDuration: number;
  radarPulseSeconds: number;
  radarCloseYards: number;
  radarWarmYards: number;
  chiliFirstSpawnSeconds: number;
  chiliRespawnSeconds: number;
  chiliBoostDuration: number;
  arenaHalfSize: number;
  playerRadius: number;
  catchDistance: number;
  diveCatchDistance: number;
}

export interface RadarHeat {
  label: string;
  color: string;
}

export interface CowboyColorDefinition {
  name: string;
  hex: string;
  num: number;
}

export interface CorralGate {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
}

export interface WorldPoint {
  x: number;
  z: number;
}

export interface MapZone {
  id: string;
  name: string;
  color: string;
  floor: number;
  qx: number;
  qz: number;
}

export interface ConveyorBelt {
  x: number;
  z: number;
  w: number;
  d: number;
  dirX: number;
  dirZ: number;
  speed: number;
}

export interface MapObstacle {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  color: number;
  kind: string;
}

export interface MapDefinition {
  id: string;
  name: string;
  subtitle: string;
  skyColor: number;
  fogColor: number;
  corralFloorColor: number;
  pathColor: number;
  gateColor: number;
  centerZoneName: string;
  zones: MapZone[];
  conveyors: ConveyorBelt[];
  chiliSpawns: WorldPoint[];
  obstacles: MapObstacle[];
}

export type ChickenMeshUserData = {
  leftWing: THREE.Mesh;
  rightWing: THREE.Mesh;
  boostRing: THREE.Mesh;
};

export interface ChickenMeshGroup extends THREE.Group {
  userData: ChickenMeshUserData;
}

export type CowboyMeshUserData = {
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
};

export interface CowboyMeshGroup extends THREE.Group {
  userData: CowboyMeshUserData;
}

export interface GateMeshEntry {
  mesh: THREE.Mesh;
  height: number;
}

export interface ConveyorStrip {
  belt: ConveyorBelt;
  horizontal: boolean;
  length: number;
  spacing: number;
  phase: number;
  bars: THREE.Mesh[];
}

export interface MapSceneResult {
  scene: THREE.Scene;
  gateMeshes: GateMeshEntry[];
  conveyorStrips: ConveyorStrip[];
}

export interface ChickenState {
  playerId: string;
  name: string;
  x: number;
  z: number;
  angle: number;
  boostTimer: number;
  flutterCooldown: number;
  feathers: number;
  maxFeathers: number;
  invulnTimer: number;
  animTime: number;
}

export interface CowboyState {
  playerId: string;
  name: string;
  colorName: string;
  colorHex: string;
  colorNum: number;
  x: number;
  z: number;
  angle: number;
  cameraAngle: number;
  camX: number;
  camY: number;
  camZ: number;
  diveTimer: number;
  recoverTimer: number;
  diveDirX: number;
  diveDirZ: number;
  radarHeat: RadarHeat;
  animTime: number;
  mesh: CowboyMeshGroup;
}

export interface ChickenSnapshot {
  x: number;
  z: number;
  angle: number;
  boostTimer: number;
  invulnTimer: number;
  animTime: number;
}

export interface CowboySnapshot {
  x: number;
  z: number;
  angle: number;
  colorHex: string;
  colorNum: number;
  diveTimer: number;
  recoverTimer: number;
  animTime: number;
}

export interface MatchSnapshot {
  mapId: string;
  chicken: ChickenSnapshot;
  cowboys: CowboySnapshot[];
  chili: WorldPoint | null;
  gateOpenProgress: number;
}

export interface SmoothCowboyState {
  x: number;
  z: number;
  angle: number;
}

export interface ChickenThreeContext {
  mapId: string;
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  gateMeshes: GateMeshEntry[];
  conveyorStrips: ConveyorStrip[];
  chickenMesh: ChickenMeshGroup;
  chiliMesh: THREE.Group;
  cowboyMeshes: Map<number, CowboyMeshGroup>;
}

export interface ViewportRectangle {
  x: number;
  y: number;
  w: number;
  h: number;
  topCss: number;
  leftCss: number;
}

export interface LobbyPlayerSummary {
  playerId: string;
  name: string;
  isChicken: boolean;
}

export interface LobbyMapSummary {
  id: string;
  name: string;
}

export interface LobbyStateMessage {
  type: "lobby_state";
  players: LobbyPlayerSummary[];
  selectedMapId: string;
  maps: LobbyMapSummary[];
}

export interface WaitingNextGameMessage {
  type: "waiting_next_game";
}

export interface ResumeGameMessage {
  type: "resume_game";
}

export interface ChickenGameStateMessage {
  type: "game_state";
  role: "chicken";
  phase: GamePhase;
  winner: MatchWinner | null;
  caughtByName: string;
  headStartTimer: number;
  roundTimer: number;
  zone: string;
  feathers: number;
  maxFeathers: number;
  flutterCooldown: number;
  state: MatchSnapshot;
}

export interface CowboyGameStateMessage {
  type: "game_state";
  role: "cowboy";
  phase: GamePhase;
  winner: MatchWinner | null;
  caughtByName: string;
  headStartTimer: number;
  roundTimer: number;
  colorHex: string;
  colorName: string;
  zone: string;
  radarLabel: string;
  radarColor: string;
  diving: boolean;
  recovering: boolean;
}

export type ControllerToConsoleMessage =
  | { type: "host_select_chicken"; playerId: string }
  | { type: "host_random_chicken" }
  | { type: "host_select_map"; mapId: string }
  | { type: "host_start_match" }
  | { type: "host_return_lobby" };

export type ConsoleToControllerMessage =
  | LobbyStateMessage
  | WaitingNextGameMessage
  | ResumeGameMessage
  | ChickenGameStateMessage
  | CowboyGameStateMessage;

export interface ChaseAudio {
  unlock(): AudioContext | null;
  startMusic(isFast?: boolean): void;
  stopMusic(): void;
  playCountdownTick(urgent?: boolean): void;
  playGatesOpen(): void;
  playDiveUmph(): void;
  playChiliBoost(): void;
  playFlutterDash(): void;
  playFeatherHit(): void;
  playChickenWin(): void;
  playCowboyWin(): void;
}
