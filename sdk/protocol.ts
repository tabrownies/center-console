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

/** Standard gamepad & SDK control messages sent inside the opaque payload by the SDK. */
export type StandardInput =
  | { __cc: "stick"; stick: Stick; x: number; y: number }
  | { __cc: "button"; button: Button; down: boolean };

export interface StateSyncEnvelope {
  __cc: "state_sync";
  scope: "shared" | "player";
  state: unknown;
}

/** Player identity managed by the SDK host. */
export interface PlayerInformation {
  playerId: string;
  name: string | null;
}

/** Round-trip latency measurement for a single connected controller. */
export interface PlayerLatencyMeasurement {
  playerId: string;
  name: string | null;
  roundTripMilliseconds: number | null;
  measuredAtMilliseconds: number;
}

/** Device/role categories for the built-in Beta bug filing system. */
export type BugReportRole = "console" | "controller" | "main_controller";

export interface BugReportDiagnostics {
  appVersion?: string;
  gameVersion?: string;
  userAgent?: string;
  viewport?: string;
  mode?: "lan" | "pro" | "web";
  recentErrors?: string[];
}

export interface BugReportPayload {
  targetType: "game" | "platform";
  gameId: string | null;
  gameName?: string | null;
  section?: string | null;
  role: BugReportRole;
  title: string;
  description: string;
  diagnostics?: BugReportDiagnostics;
  createdAtIso?: string;
}

/** Wire envelopes between clients and the opaque host router. */
export type HostToConsoleMessage =
  | {
      kind: "players";
      players: PlayerInformation[];
      mainControllerPlayerId?: string | null;
    }
  | { kind: "player_join"; playerId: string; name: string | null }
  | { kind: "player_name"; playerId: string; name: string }
  | { kind: "player_reconnect"; playerId: string }
  | { kind: "player_leave"; playerId: string }
  | { kind: "main_controller"; playerId: string | null }
  | { kind: "return_to_launcher"; requestedByPlayerId: string }
  | { kind: "main_controller_message"; playerId: string; payload: unknown }
  | { kind: "game_message"; playerId: string; payload: unknown }
  | { kind: "latency_results"; results: PlayerLatencyMeasurement[] };

/** Controls whether queued overflow players can backfill seats when a player leaves. */
export type QueuePolicy = "open" | "locked";

export type ConsoleToHostMessage =
  | { kind: "send"; playerId: string; payload: unknown }
  | { kind: "broadcast"; payload: unknown }
  | { kind: "ping_controllers" }
  | { kind: "set_queue_policy"; policy: QueuePolicy };

export type PlayerToHostMessage =
  | { kind: "set_name"; name: string }
  | { kind: "game_message"; payload: unknown }
  | { kind: "ping" }
  | { kind: "controller_ready" }
  | { kind: "latency_pong"; pingId: string; sentAtMilliseconds: number }
  | { kind: "return_to_launcher" }
  | { kind: "main_controller_message"; payload: unknown }
  | { kind: "launcher_select_game"; gameId: string };

export type HostToPlayerMessage =
  | { kind: "player_profile"; name: string | null }
  | { kind: "main_controller"; isMainController: boolean }
  | {
      kind: "queue_status";
      queued: boolean;
      position?: number;
      totalQueued?: number;
      maximumPlayers?: number;
    }
  | { kind: "game_message"; payload: unknown }
  | { kind: "console_status"; connected: boolean }
  | { kind: "game_context"; activeGameId: string | null }
  | { kind: "pong"; activeGameId: string | null }
  | { kind: "latency_ping"; pingId: string; sentAtMilliseconds: number }
  | { kind: "reload"; activeGameId?: string | null };

/**
 * Sandboxed iframe <-> host shell postMessage bridge envelopes.
 * Allows games to run with `connect-src 'none'` and zero network/auth access.
 */
export type ShellToGameBridgeMessage =
  | {
      __ccBridge: true;
      channel: "console";
      message: HostToConsoleMessage;
    }
  | {
      __ccBridge: true;
      channel: "controller";
      message: HostToPlayerMessage;
    }
  | {
      __ccBridge: true;
      channel: "connection";
      connected: boolean;
    }
  | {
      __ccBridge: true;
      channel: "context";
      joinUrl?: string;
      qrCodeDataUrl?: string;
      gameId?: string | null;
      gameName?: string | null;
      gameVersion?: string | null;
      role?: BugReportRole;
      isProMode?: boolean;
    }
  | {
      __ccBridge: true;
      channel: "storage_response";
      requestId: string;
      ok: boolean;
      value?: unknown;
      keys?: string[];
      error?: string;
    };

export type GameToShellBridgeMessage =
  | {
      __ccBridge: true;
      channel: "console";
      message: ConsoleToHostMessage;
    }
  | {
      __ccBridge: true;
      channel: "controller";
      message: PlayerToHostMessage;
    }
  | {
      __ccBridge: true;
      channel: "action";
      action: "ready" | "return_to_lobby" | "open_bug_report";
      payload?: unknown;
    }
  | {
      __ccBridge: true;
      channel: "storage_request";
      requestId: string;
      operation: "get" | "set" | "delete" | "list";
      key?: string;
      value?: unknown;
    };

export interface GameLauncherMetadata {
  icon?: string;
  accent?: string;
  tagline?: string;
}

export interface GameMetadata {
  name: string;
  version?: string;
  minimumPlayers?: number;
  maximumPlayers?: number;
  proMaximumPlayers?: number;
  maximumLatencyMilliseconds?: number;
  launcher?: GameLauncherMetadata;
}
