export type GameMode = "pvp" | "campaign";

export type GamePhase =
  | "lobby"
  | "countdown"
  | "playing"
  | "round_end"
  | "match_end";

export type MapPoolSize = "small" | "large";

export type PowerUpId = "triple" | "ricochet" | "fast";

export type ShellKind = "normal" | PowerUpId;

export type TileKind = "wood" | "cork";

export type CampaignOutcome = "cleared" | "failed";

export type EnemyTypeId =
  | "brown"
  | "gray"
  | "teal"
  | "yellow"
  | "pink"
  | "green"
  | "purple"
  | "white"
  | "black";

export type GridCoordinate = [number, number];

export interface Point {
  x: number;
  y: number;
}

export interface PowerUpDefinition {
  id: PowerUpId;
  burstWord: string;
  shortLabel: string;
  color: string;
  light: string;
}

export interface TankPalette {
  body: string;
  dark: string;
  light: string;
}

export interface NamedTankColor extends TankPalette {
  name: string;
}

export interface MapGridSource {
  grid: string[];
}

export interface MapDefinition extends MapGridSource {
  id: string;
  name: string;
  size?: MapPoolSize;
}

export interface MapDrawHelpers {
  cols: number;
  rows: number;
  set: (column: number, row: number, character: string) => void;
  rect: (
    column: number,
    row: number,
    width: number,
    height: number,
    character: string
  ) => void;
  mirror4: (
    column: number,
    row: number,
    width: number,
    height: number,
    character: string
  ) => void;
  mirrorX: (
    column: number,
    row: number,
    width: number,
    height: number,
    character: string
  ) => void;
  mirrorY: (
    column: number,
    row: number,
    width: number,
    height: number,
    character: string
  ) => void;
}

export interface MapTile {
  row: number;
  col: number;
  x: number;
  y: number;
  size: number;
  kind: TileKind;
  alive: boolean;
}

export interface ParsedMap {
  id: string;
  name: string;
  size: MapPoolSize;
  cols: number;
  rows: number;
  width: number;
  height: number;
  tiles: MapTile[];
  tileGrid: Array<Array<MapTile | null>>;
  spawns: Point[];
  grid?: string[];
}

export interface CampaignParsedMap extends ParsedMap {
  grid: string[];
}

export interface EnemyTypeSpecification {
  id: EnemyTypeId;
  name: string;
  role: string;
  body: string;
  dark: string;
  light: string;
  speedMult: number;
  shellSpeedMult: number;
  shellKind: ShellKind;
  maxShells: number;
  maxBounces: number;
  maxMines: number;
  fireCooldown: number;
  turnSpeed: number;
  aimJitter: number;
  dodgeSkill: number;
  bankShotSkill: number;
  invisible: boolean;
}

export interface CampaignBlueprint {
  id: string;
  name: string;
  grid: string[];
  playerSpawns: GridCoordinate[];
  enemySpawns: GridCoordinate[];
}

export interface CampaignMission {
  level: number;
  chapter: string;
  name: string;
  map: CampaignParsedMap;
  playerSpawns: Point[];
  enemySpawns: Point[];
  enemyRoster: EnemyTypeId[];
}

export interface ActivePowerUp {
  type: PowerUpId;
  remaining: number;
}

export interface BaseTank {
  playerId: string;
  name: string;
  color: TankPalette;
  x: number;
  y: number;
  bodyAngle: number;
  turretAngle: number;
  isAiming?: boolean;
  alive: boolean;
  fireCooldown: number;
  mineCooldown: number;
  trackDistance: number;
  powerUp: ActivePowerUp | null;
}

export interface PlayerTank extends BaseTank {
  isEnemy: false;
  isAiming: boolean;
}

export interface EnemyTank extends BaseTank {
  isEnemy: true;
  enemyType: EnemyTypeId;
  invisible: boolean;
  revealTimer: number;
  aiMoveAngle: number;
  aiMoveTimer: number;
  aiAimTimer: number;
  aiMineThinkTimer: number;
  aiDesiredAim: number;
  aiHasShot: boolean;
}

export type Tank = PlayerTank | EnemyTank;

export interface Shell {
  ownerId: string;
  kind: ShellKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  bounces: number;
  maxBounces: number;
  age: number;
  dead?: boolean;
}

export interface Mine {
  ownerId: string;
  x: number;
  y: number;
  age: number;
  armed: boolean;
  fuseRemaining: number;
  exploded: boolean;
}

export interface PowerUpCrate {
  x: number;
  y: number;
  altitude: number;
  swayPhase: number;
  age: number;
  landed: boolean;
  destroyed: boolean;
}

export interface TreadTrack {
  x: number;
  y: number;
  angle: number;
  alpha: number;
}

export interface SmokePuff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  startRadius: number;
  growRadius: number;
  age: number;
  life: number;
  color: string;
}

export interface ComicBurst {
  x: number;
  y: number;
  word: string;
  fill: string | null;
  compact: boolean;
  tilt: number;
  age: number;
  life: number;
}

export interface BurstOptions {
  fill?: string | null;
  compact?: boolean;
  shake?: number;
  life?: number;
}

export interface TabletopRenderState {
  mode: GameMode;
  map: ParsedMap;
  tanks: Tank[];
  shells: Shell[];
  mines: Mine[];
  crates?: PowerUpCrate[];
  tracks: TreadTrack[];
  puffs: SmokePuff[];
  bursts: ComicBurst[];
  shake: number;
}

export interface EnemyUpdateContext {
  tanks: Tank[];
  shells: Shell[];
  mines: Mine[];
  pointHitsTile: (x: number, y: number) => MapTile | null;
  resolveCircleVsTiles: (entity: Point, radius: number) => void;
  fireShell: (tank: Tank) => void;
  dropMine: (tank: Tank) => void;
  tracks: TreadTrack[];
}

export type ControllerToConsoleMessage =
  | { type: "aim_fire"; angle: number }
  | { type: "quick_fire" }
  | { type: "snap_aim" }
  | { type: "host_start_match" }
  | { type: "host_retry_campaign" }
  | { type: "host_return_lobby" }
  | { type: "host_set_mode"; mode: GameMode }
  | { type: "host_set_map_pool"; mapPool: MapPoolSize }
  | { type: "host_select_map"; mapId: string }
  | { type: "host_toggle_powerups" }
  | { type: "host_set_campaign_mission"; mission: number };

export interface LobbyPlayerSummary {
  name: string;
  color: string;
}

export interface LobbyMapOption {
  id: string;
  name: string;
}

export interface TankPowerUpState {
  type: PowerUpId;
  label: string;
  color: string;
  remaining: number;
}

export interface LobbyStateMessage {
  type: "lobby_state";
  players: LobbyPlayerSummary[];
  mode?: GameMode;
  mapPool?: MapPoolSize;
  selectedMapId?: string;
  maps?: LobbyMapOption[];
  powerupsEnabled?: boolean;
  campaignStartMission?: number;
  maxCampaignMission?: number;
}

export interface WaitingNextGameMessage {
  type: "waiting_next_game";
}

export interface TankStateMessage {
  type: "tank_state";
  dragAim: boolean;
  mode: GameMode;
  solo: boolean;
  phase: GamePhase;
  mission: number;
  lives: number;
  campaignWon: boolean;
  campaignSummary: string;
  name: string;
  colorBody: string;
  colorLight: string;
  alive: boolean;
  ammoLeft: number;
  maxAmmo: number;
  minesLeft: number;
  maxMines: number;
  powerUp: TankPowerUpState | null;
  wins: number;
  winsNeeded: number;
}

export type ConsoleToControllerMessage =
  | LobbyStateMessage
  | WaitingNextGameMessage
  | TankStateMessage;
