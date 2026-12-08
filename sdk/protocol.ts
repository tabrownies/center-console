export type Stick = "left" | "right";

export type Button =
  | "a"
  | "b"
  | "x"
  | "y"
  | "l"
  | "r"
  | "up"
  | "down"
  | "left"
  | "right"
  | "start"
  | "select";

export interface StickState {
  x: number;
  y: number;
}

/** Standard gamepad messages sent inside the opaque payload by the SDK. */
export type StandardInput =
  | { __cc: "stick"; stick: Stick; x: number; y: number }
  | { __cc: "button"; button: Button; down: boolean };

/** Player identity managed by the SDK host. */
export interface PlayerInformation {
  playerId: string;
  name: string | null;
}

/** Wire envelopes between clients and the opaque host router. */
export type HostToConsoleMessage =
  | { kind: "players"; players: PlayerInformation[] }
  | { kind: "player_join"; playerId: string; name: string | null }
  | { kind: "player_name"; playerId: string; name: string }
  | { kind: "player_reconnect"; playerId: string }
  | { kind: "player_leave"; playerId: string }
  | { kind: "game_message"; playerId: string; payload: unknown };

export type ConsoleToHostMessage =
  | { kind: "send"; playerId: string; payload: unknown }
  | { kind: "broadcast"; payload: unknown };

export type PlayerToHostMessage =
  | { kind: "set_name"; name: string }
  | { kind: "game_message"; payload: unknown }
  | { kind: "ping" };

export type HostToPlayerMessage =
  | { kind: "player_profile"; name: string | null }
  | { kind: "game_message"; payload: unknown }
  | { kind: "console_status"; connected: boolean }
  | { kind: "game_context"; activeGameId: string | null }
  | { kind: "pong"; activeGameId: string | null }
  | { kind: "reload"; activeGameId?: string | null };

export interface GameLauncherMetadata {
  icon?: string;
  accent?: string;
  tagline?: string;
}

export interface GameMetadata {
  name: string;
  minimumPlayers?: number;
  maximumPlayers?: number;
  launcher?: GameLauncherMetadata;
}
