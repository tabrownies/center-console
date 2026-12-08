import type {
  ConsoleToHostMessage,
  HostToConsoleMessage,
  HostToPlayerMessage,
  PlayerInformation,
  PlayerToHostMessage,
} from "../protocol.js";

const MAXIMUM_PLAYER_NAME_LENGTH = 20;

/** Transport-agnostic connection interface injected by WebSocket, HTTP fallback, or mock adapters. */
export interface ClientConnection {
  isOpen(): boolean;
  sendRaw(serialized: string): void;
  close(): void;
}

export interface RosterEntry {
  playerId: string;
  name: string;
}

export interface SessionHubDependencies {
  disconnectGraceMilliseconds: number;
  isLauncherLobbyActive: () => boolean;
  getCurrentGameContext: () => string | null;
}

/**
 * Stateful host session manager and opaque message router.
 * Independent of WebSocket and HTTP libraries — all connections are injected as `ClientConnection`.
 */
export class SessionHub {
  private readonly disconnectGraceMilliseconds: number;
  private readonly isLauncherLobbyActive: () => boolean;
  private readonly getCurrentGameContext: () => string | null;

  private consoleConnection: ClientConnection | null = null;
  private readonly players = new Map<string, ClientConnection>();
  private readonly activePlayers = new Set<string>();
  private readonly disconnectTimers = new Map<
    string,
    ReturnType<typeof setTimeout>
  >();
  private readonly playerNames = new Map<string, string>(); // Persistent across game switches!

  constructor(dependencies: SessionHubDependencies) {
    this.disconnectGraceMilliseconds = dependencies.disconnectGraceMilliseconds;
    this.isLauncherLobbyActive = dependencies.isLauncherLobbyActive;
    this.getCurrentGameContext = dependencies.getCurrentGameContext;
  }

  private sendConsoleMessage(message: HostToConsoleMessage): void {
    if (this.consoleConnection && this.consoleConnection.isOpen()) {
      this.consoleConnection.sendRaw(JSON.stringify(message));
    }
  }

  private sendPlayerMessage(
    connection: ClientConnection | null | undefined,
    message: HostToPlayerMessage
  ): void {
    if (connection && connection.isOpen()) {
      connection.sendRaw(JSON.stringify(message));
    }
  }

  private broadcastToPlayers(message: HostToPlayerMessage): void {
    const serialized = JSON.stringify(message);
    for (const playerConnection of this.players.values()) {
      if (playerConnection.isOpen()) {
        playerConnection.sendRaw(serialized);
      }
    }
  }

  private sendPlayerProfile(
    playerId: string,
    connection: ClientConnection | null | undefined = this.players.get(playerId)
  ): void {
    this.sendPlayerMessage(connection, {
      kind: "player_profile",
      name: this.playerNames.get(playerId) ?? null,
    });
  }

  private getActivePlayerInformation(): PlayerInformation[] {
    return Array.from(this.activePlayers).map((playerId) => ({
      playerId,
      name: this.playerNames.get(playerId) ?? null,
    }));
  }

  private broadcastLauncherRoster(): void {
    if (!this.isLauncherLobbyActive()) return;
    this.broadcastToPlayers({
      kind: "game_message",
      payload: {
        type: "launcher_state",
        players: this.getConnectedRoster(),
      },
    });
  }

  getConnectedRoster(): RosterEntry[] {
    const roster: RosterEntry[] = [];
    for (const playerId of this.activePlayers) {
      const name = this.playerNames.get(playerId);
      if (name) {
        roster.push({ playerId, name });
      }
    }
    return roster;
  }

  connectConsole(connection: ClientConnection): void {
    this.consoleConnection = connection;
    this.sendConsoleMessage({
      kind: "players",
      players: this.getActivePlayerInformation(),
    });
    this.broadcastToPlayers({ kind: "console_status", connected: true });
  }

  disconnectConsole(connection: ClientConnection): void {
    if (this.consoleConnection !== connection) return;
    this.consoleConnection = null;
    this.broadcastToPlayers({ kind: "console_status", connected: false });
  }

  handleConsoleMessage(message: ConsoleToHostMessage): void {
    if (message.kind === "send") {
      this.sendPlayerMessage(this.players.get(message.playerId), {
        kind: "game_message",
        payload: message.payload,
      });
    } else if (message.kind === "broadcast") {
      this.broadcastToPlayers({
        kind: "game_message",
        payload: message.payload,
      });
    }
  }

  private clearDisconnectTimer(playerId: string): boolean {
    const existingTimer = this.disconnectTimers.get(playerId);
    if (!existingTimer) return false;
    clearTimeout(existingTimer);
    this.disconnectTimers.delete(playerId);
    return true;
  }

  connectPlayer(playerId: string, connection: ClientConnection): void {
    const previousConnection = this.players.get(playerId);
    const hadPendingDisconnect = this.clearDisconnectTimer(playerId);

    const wasActive = this.activePlayers.has(playerId);
    this.activePlayers.add(playerId);
    this.players.set(playerId, connection);
    if (previousConnection && previousConnection !== connection) {
      try {
        previousConnection.close();
      } catch {
        // ignore
      }
    }

    const savedName = this.playerNames.get(playerId) ?? null;

    this.sendPlayerMessage(connection, {
      kind: "game_context",
      activeGameId: this.getCurrentGameContext(),
    });
    this.sendPlayerProfile(playerId, connection);

    if (wasActive && hadPendingDisconnect) {
      this.sendConsoleMessage({ kind: "player_reconnect", playerId });
    } else if (!wasActive) {
      this.sendConsoleMessage({
        kind: "player_join",
        playerId,
        name: savedName,
      });
    }

    this.sendPlayerMessage(connection, {
      kind: "console_status",
      connected: this.consoleConnection !== null,
    });
    this.broadcastLauncherRoster();
  }

  private finalizePlayerLeave(playerId: string): void {
    this.disconnectTimers.delete(playerId);
    if (this.players.has(playerId)) return;
    if (!this.activePlayers.delete(playerId)) return;
    this.sendConsoleMessage({ kind: "player_leave", playerId });
    this.broadcastLauncherRoster();
  }

  disconnectPlayer(playerId: string, connection: ClientConnection): void {
    if (this.players.get(playerId) !== connection) return;
    this.players.delete(playerId);
    this.clearDisconnectTimer(playerId);

    if (this.disconnectGraceMilliseconds <= 0) {
      this.finalizePlayerLeave(playerId);
      return;
    }

    const timer = setTimeout(() => {
      this.finalizePlayerLeave(playerId);
    }, this.disconnectGraceMilliseconds);
    timer.unref();
    this.disconnectTimers.set(playerId, timer);
  }

  handlePlayerMessage(
    playerId: string,
    message: PlayerToHostMessage,
    connection: ClientConnection | undefined = this.players.get(playerId)
  ): void {
    if (message.kind === "ping") {
      this.sendPlayerMessage(connection, {
        kind: "pong",
        activeGameId: this.getCurrentGameContext(),
      });
      return;
    }
    if (message.kind === "set_name") {
      const trimmed =
        typeof message.name === "string"
          ? message.name.trim().slice(0, MAXIMUM_PLAYER_NAME_LENGTH)
          : "";
      if (!trimmed) return;
      this.playerNames.set(playerId, trimmed);
      this.sendPlayerProfile(playerId, connection ?? this.players.get(playerId));
      this.sendConsoleMessage({ kind: "player_name", playerId, name: trimmed });
      this.broadcastLauncherRoster();
      return;
    }
    if (message.kind === "game_message") {
      this.sendConsoleMessage({
        kind: "game_message",
        playerId,
        payload: message.payload,
      });
    }
  }

  reloadAllPlayers(activeGameId: string | null): void {
    this.broadcastToPlayers({ kind: "reload", activeGameId });
  }
}
