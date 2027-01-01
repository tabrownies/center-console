import type {
  ConsoleToHostMessage,
  HostToConsoleMessage,
  HostToPlayerMessage,
  PlayerInformation,
  PlayerLatencyMeasurement,
  PlayerToHostMessage,
  QueuePolicy,
} from "../protocol.js";

const MAXIMUM_PLAYER_NAME_LENGTH = 20;
const DEFAULT_PING_TIMEOUT_MILLISECONDS = 2_000;
export const MODE_SWITCHED_CLOSE_CODE = 4001;
export const MODE_SWITCHED_CLOSE_REASON = "mode_switched";

/** Transport-agnostic connection interface injected by WebSocket, HTTP fallback, or mock adapters. */
export interface ClientConnection {
  isOpen(): boolean;
  sendRaw(serialized: string): void;
  close(code?: number, reason?: string): void;
}

export interface RosterEntry {
  playerId: string;
  name: string;
}

export interface SessionHubDependencies {
  disconnectGraceMilliseconds: number;
  isLauncherLobbyActive: () => boolean;
  getCurrentGameContext: () => string | null;
  getCurrentGameMaximumPlayers?: () => number | null;
  getLauncherGames?: () => unknown[];
  onMainControllerReturnToLauncher?: (playerId: string) => void;
  onSelectGame?: (gameId: string, requestedByPlayerId: string) => void;
}

/**
 * Stateful host session manager and opaque message router.
 * Independent of WebSocket and HTTP libraries — all connections are injected as `ClientConnection`.
 */
export class SessionHub {
  private readonly disconnectGraceMilliseconds: number;
  private readonly isLauncherLobbyActive: () => boolean;
  private readonly getCurrentGameContext: () => string | null;
  private readonly getCurrentGameMaximumPlayers?: () => number | null;
  private readonly getLauncherGames?: () => unknown[];
  private readonly onMainControllerReturnToLauncher?: (playerId: string) => void;
  private readonly onSelectGame?: (
    gameId: string,
    requestedByPlayerId: string
  ) => void;

  private consoleConnection: ClientConnection | null = null;
  private mainControllerPlayerId: string | null = null;
  private queuePolicy: QueuePolicy = "open";
  private readonly players = new Map<string, ClientConnection>();
  private readonly activePlayers = new Set<string>();
  private readonly queuedPlayerIds: string[] = [];
  private readonly reservedDisconnectedPlayerIds = new Set<string>();
  private readonly disconnectTimers = new Map<
    string,
    ReturnType<typeof setTimeout>
  >();
  private readonly playerNames = new Map<string, string>(); // Persistent across game switches!
  private readonly pendingLatencyPings = new Map<
    string,
    {
      startedAtMilliseconds: number;
      expectedPlayerIds: Set<string>;
      measurements: Map<string, number>;
      timer: ReturnType<typeof setTimeout>;
      resolve: (results: PlayerLatencyMeasurement[]) => void;
    }
  >();
  private latencyPingSequence = 0;

  constructor(dependencies: SessionHubDependencies) {
    this.disconnectGraceMilliseconds = dependencies.disconnectGraceMilliseconds;
    this.isLauncherLobbyActive = dependencies.isLauncherLobbyActive;
    this.getCurrentGameContext = dependencies.getCurrentGameContext;
    this.getCurrentGameMaximumPlayers =
      dependencies.getCurrentGameMaximumPlayers;
    this.getLauncherGames = dependencies.getLauncherGames;
    this.onMainControllerReturnToLauncher =
      dependencies.onMainControllerReturnToLauncher;
    this.onSelectGame = dependencies.onSelectGame;
  }

  getQueuedPlayerIds(): string[] {
    return [...this.queuedPlayerIds];
  }

  getQueuePolicy(): QueuePolicy {
    return this.queuePolicy;
  }

  setQueuePolicy(policy: QueuePolicy): void {
    if (policy !== "open" && policy !== "locked") return;
    this.queuePolicy = policy;
    if (policy === "open") {
      this.reservedDisconnectedPlayerIds.clear();
      this.promoteQueuedPlayersUpToCapacity();
      this.reconcileMainController();
      this.broadcastLauncherRoster();
    }
  }

  private getPositiveMaximumPlayers(): number | null {
    const maximumPlayers = this.getCurrentGameMaximumPlayers?.() ?? null;
    return typeof maximumPlayers === "number" && maximumPlayers > 0
      ? maximumPlayers
      : null;
  }

  private isPlayerQueued(playerId: string): boolean {
    return this.queuedPlayerIds.includes(playerId);
  }

  private removePlayerFromQueue(playerId: string): boolean {
    const queueIndex = this.queuedPlayerIds.indexOf(playerId);
    if (queueIndex === -1) return false;
    this.queuedPlayerIds.splice(queueIndex, 1);
    return true;
  }

  private notifyQueuedPlayers(): void {
    const maximumPlayers = this.getPositiveMaximumPlayers() ?? undefined;
    const totalQueued = this.queuedPlayerIds.length;
    this.queuedPlayerIds.forEach((queuedPlayerId, index) => {
      this.sendPlayerMessage(this.players.get(queuedPlayerId), {
        kind: "queue_status",
        queued: true,
        position: index + 1,
        totalQueued,
        maximumPlayers,
      });
    });
  }

  private promoteQueuedPlayersUpToCapacity(): void {
    if (this.queuePolicy === "locked") return;
    const maximumPlayers = this.getPositiveMaximumPlayers();
    while (
      this.queuedPlayerIds.length > 0 &&
      (maximumPlayers === null ||
        this.activePlayers.size + this.reservedDisconnectedPlayerIds.size <
          maximumPlayers)
    ) {
      const promotedPlayerId = this.queuedPlayerIds.shift();
      if (!promotedPlayerId) break;
      const promotedConnection = this.players.get(promotedPlayerId);
      if (!promotedConnection) continue;

      this.activePlayers.add(promotedPlayerId);
      this.sendPlayerMessage(promotedConnection, {
        kind: "queue_status",
        queued: false,
      });
      this.sendConsoleMessage({
        kind: "player_join",
        playerId: promotedPlayerId,
        name: this.playerNames.get(promotedPlayerId) ?? null,
      });
    }
    if (this.queuedPlayerIds.length > 0) {
      this.notifyQueuedPlayers();
    }
  }

  syncGameCapacity(): void {
    this.queuePolicy = "open";
    this.reservedDisconnectedPlayerIds.clear();
    const maximumPlayers = this.getPositiveMaximumPlayers();
    if (maximumPlayers === null) {
      this.promoteQueuedPlayersUpToCapacity();
      this.reconcileMainController();
      this.broadcastLauncherRoster();
      return;
    }

    if (this.activePlayers.size > maximumPlayers) {
      const orderedActivePlayerIds = Array.from(this.activePlayers);
      const keptPlayerIds = new Set<string>();
      if (
        this.mainControllerPlayerId &&
        this.activePlayers.has(this.mainControllerPlayerId)
      ) {
        keptPlayerIds.add(this.mainControllerPlayerId);
      }
      for (const activePlayerId of orderedActivePlayerIds) {
        if (keptPlayerIds.size >= maximumPlayers) break;
        keptPlayerIds.add(activePlayerId);
      }

      const overflowPlayerIds = orderedActivePlayerIds.filter(
        (activePlayerId) => !keptPlayerIds.has(activePlayerId)
      );
      for (const overflowPlayerId of overflowPlayerIds) {
        this.activePlayers.delete(overflowPlayerId);
        if (!this.queuedPlayerIds.includes(overflowPlayerId)) {
          this.queuedPlayerIds.push(overflowPlayerId);
        }
        this.sendConsoleMessage({
          kind: "player_leave",
          playerId: overflowPlayerId,
        });
      }
      this.notifyQueuedPlayers();
      this.reconcileMainController();
      return;
    }

    if (
      this.activePlayers.size < maximumPlayers &&
      this.queuedPlayerIds.length > 0
    ) {
      this.promoteQueuedPlayersUpToCapacity();
      this.reconcileMainController();
    }
  }

  getMainControllerPlayerId(): string | null {
    return this.mainControllerPlayerId;
  }

  setMainControllerPlayerId(playerId: string): boolean {
    if (!this.activePlayers.has(playerId)) return false;
    if (this.mainControllerPlayerId === playerId) return true;
    this.mainControllerPlayerId = playerId;
    this.notifyMainControllerAssignment();
    return true;
  }

  private notifyMainControllerAssignment(): void {
    this.sendConsoleMessage({
      kind: "main_controller",
      playerId: this.mainControllerPlayerId,
    });
    for (const [playerId, connection] of this.players.entries()) {
      this.sendPlayerMessage(connection, {
        kind: "main_controller",
        isMainController: playerId === this.mainControllerPlayerId,
      });
    }
  }

  private reconcileMainController(): void {
    if (
      this.mainControllerPlayerId &&
      this.activePlayers.has(this.mainControllerPlayerId)
    ) {
      return;
    }
    const nextMainController = this.activePlayers.values().next().value ?? null;
    if (nextMainController !== this.mainControllerPlayerId) {
      this.mainControllerPlayerId = nextMainController;
      this.notifyMainControllerAssignment();
    }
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
        games: this.getLauncherGames?.() ?? [],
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
      mainControllerPlayerId: this.mainControllerPlayerId,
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
    } else if (message.kind === "ping_controllers") {
      void this.pingAllControllers();
    } else if (message.kind === "set_queue_policy") {
      this.setQueuePolicy(message.policy);
    }
  }

  /**
   * Measure round-trip latency (RTT) for all currently connected controllers.
   * Broadcasts `latency_results` to the console and resolves with the results.
   */
  pingAllControllers(
    timeoutMilliseconds: number = DEFAULT_PING_TIMEOUT_MILLISECONDS
  ): Promise<PlayerLatencyMeasurement[]> {
    const connectedPlayerIds = Array.from(this.players.entries())
      .filter(([, connection]) => connection.isOpen())
      .map(([playerId]) => playerId);

    const startedAtMilliseconds = Date.now();
    if (connectedPlayerIds.length === 0) {
      this.sendConsoleMessage({ kind: "latency_results", results: [] });
      return Promise.resolve([]);
    }

    const pingId = `ping_${++this.latencyPingSequence}_${startedAtMilliseconds}`;

    return new Promise((resolve) => {
      const finalize = () => {
        const pending = this.pendingLatencyPings.get(pingId);
        if (!pending) return;
        clearTimeout(pending.timer);
        this.pendingLatencyPings.delete(pingId);

        const measuredAtMilliseconds = Date.now();
        const results: PlayerLatencyMeasurement[] = Array.from(
          pending.expectedPlayerIds
        ).map((playerId) => ({
          playerId,
          name: this.playerNames.get(playerId) ?? null,
          roundTripMilliseconds: pending.measurements.has(playerId)
            ? (pending.measurements.get(playerId) ?? null)
            : null,
          measuredAtMilliseconds,
        }));

        this.sendConsoleMessage({ kind: "latency_results", results });
        pending.resolve(results);
      };

      const timer = setTimeout(finalize, timeoutMilliseconds);
      timer.unref();

      this.pendingLatencyPings.set(pingId, {
        startedAtMilliseconds,
        expectedPlayerIds: new Set(connectedPlayerIds),
        measurements: new Map(),
        timer,
        resolve,
      });

      this.broadcastToPlayers({
        kind: "latency_ping",
        pingId,
        sentAtMilliseconds: startedAtMilliseconds,
      });
    });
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
    const wasQueued = this.isPlayerQueued(playerId);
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
    this.sendPlayerMessage(connection, {
      kind: "console_status",
      connected: this.consoleConnection !== null,
    });

    const maximumPlayers = this.getPositiveMaximumPlayers();
    const reclaimedReservedSeat =
      this.reservedDisconnectedPlayerIds.delete(playerId);
    if (reclaimedReservedSeat) {
      this.removePlayerFromQueue(playerId);
    }
    const occupiedSeats =
      this.activePlayers.size + this.reservedDisconnectedPlayerIds.size;
    const shouldQueuePlayer =
      !wasActive &&
      !reclaimedReservedSeat &&
      (wasQueued ||
        (maximumPlayers !== null && occupiedSeats >= maximumPlayers));

    if (shouldQueuePlayer) {
      if (!wasQueued) {
        this.queuedPlayerIds.push(playerId);
      }
      this.sendPlayerMessage(connection, {
        kind: "main_controller",
        isMainController: false,
      });
      this.notifyQueuedPlayers();
      return;
    }

    this.activePlayers.add(playerId);
    this.sendPlayerMessage(connection, {
      kind: "queue_status",
      queued: false,
    });

    if (wasActive && hadPendingDisconnect) {
      this.sendConsoleMessage({ kind: "player_reconnect", playerId });
    } else if (!wasActive) {
      this.sendConsoleMessage({
        kind: "player_join",
        playerId,
        name: savedName,
      });
    }

    this.reconcileMainController();
    this.sendPlayerMessage(connection, {
      kind: "main_controller",
      isMainController: playerId === this.mainControllerPlayerId,
    });
    this.broadcastLauncherRoster();
  }

  private finalizePlayerLeave(playerId: string): void {
    this.disconnectTimers.delete(playerId);
    if (this.players.has(playerId)) return;
    if (this.removePlayerFromQueue(playerId)) {
      this.notifyQueuedPlayers();
      return;
    }
    if (!this.activePlayers.delete(playerId)) return;
    this.sendConsoleMessage({ kind: "player_leave", playerId });
    if (this.queuePolicy === "locked") {
      this.reservedDisconnectedPlayerIds.add(playerId);
    } else {
      this.promoteQueuedPlayersUpToCapacity();
    }
    this.reconcileMainController();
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
    if (message.kind === "controller_ready") {
      this.resyncPlayer(playerId, connection);
      return;
    }
    if (message.kind === "latency_pong") {
      const pending = this.pendingLatencyPings.get(message.pingId);
      if (pending && pending.expectedPlayerIds.has(playerId)) {
        const roundTripMilliseconds = Math.max(
          0,
          Date.now() - pending.startedAtMilliseconds
        );
        pending.measurements.set(playerId, roundTripMilliseconds);
        if (pending.measurements.size >= pending.expectedPlayerIds.size) {
          clearTimeout(pending.timer);
          this.pendingLatencyPings.delete(message.pingId);
          const measuredAtMilliseconds = Date.now();
          const results: PlayerLatencyMeasurement[] = Array.from(
            pending.expectedPlayerIds
          ).map((expectedPlayerId) => ({
            playerId: expectedPlayerId,
            name: this.playerNames.get(expectedPlayerId) ?? null,
            roundTripMilliseconds:
              pending.measurements.get(expectedPlayerId) ?? null,
            measuredAtMilliseconds,
          }));
          this.sendConsoleMessage({ kind: "latency_results", results });
          pending.resolve(results);
        }
      }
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
      if (this.activePlayers.has(playerId)) {
        this.sendConsoleMessage({ kind: "player_name", playerId, name: trimmed });
        this.broadcastLauncherRoster();
      }
      return;
    }
    if (message.kind === "return_to_launcher") {
      if (playerId !== this.mainControllerPlayerId) return;
      this.sendConsoleMessage({
        kind: "return_to_launcher",
        requestedByPlayerId: playerId,
      });
      this.onMainControllerReturnToLauncher?.(playerId);
      return;
    }
    if (message.kind === "launcher_select_game") {
      if (playerId !== this.mainControllerPlayerId) return;
      if (!this.isLauncherLobbyActive()) return;
      if (typeof message.gameId === "string" && message.gameId.trim()) {
        this.onSelectGame?.(message.gameId.trim(), playerId);
      }
      return;
    }
    if (message.kind === "main_controller_message") {
      if (playerId !== this.mainControllerPlayerId) return;
      if (!this.activePlayers.has(playerId)) return;
      this.sendConsoleMessage({
        kind: "main_controller_message",
        playerId,
        payload: message.payload,
      });
      return;
    }
    if (message.kind === "game_message") {
      if (!this.activePlayers.has(playerId)) return;
      this.sendConsoleMessage({
        kind: "game_message",
        playerId,
        payload: message.payload,
      });
    }
  }

  resyncPlayer(
    playerId: string,
    connection: ClientConnection | undefined = this.players.get(playerId)
  ): void {
    if (!connection) return;
    this.sendPlayerMessage(connection, {
      kind: "game_context",
      activeGameId: this.getCurrentGameContext(),
    });
    this.sendPlayerProfile(playerId, connection);
    this.sendPlayerMessage(connection, {
      kind: "console_status",
      connected: this.consoleConnection !== null,
    });

    if (this.isPlayerQueued(playerId)) {
      const queueIndex = this.queuedPlayerIds.indexOf(playerId);
      this.sendPlayerMessage(connection, {
        kind: "queue_status",
        queued: true,
        position: queueIndex + 1,
        totalQueued: this.queuedPlayerIds.length,
        maximumPlayers: this.getPositiveMaximumPlayers() ?? undefined,
      });
      this.sendPlayerMessage(connection, {
        kind: "main_controller",
        isMainController: false,
      });
      return;
    }

    this.sendPlayerMessage(connection, {
      kind: "queue_status",
      queued: false,
    });
    this.sendPlayerMessage(connection, {
      kind: "main_controller",
      isMainController: playerId === this.mainControllerPlayerId,
    });

    if (this.isLauncherLobbyActive()) {
      this.broadcastLauncherRoster();
    } else if (this.activePlayers.has(playerId)) {
      this.sendConsoleMessage({ kind: "player_reconnect", playerId });
    }
  }

  disconnectAllPlayers(
    closeCode: number = MODE_SWITCHED_CLOSE_CODE,
    closeReason: string = MODE_SWITCHED_CLOSE_REASON
  ): void {
    for (const timer of this.disconnectTimers.values()) {
      clearTimeout(timer);
    }
    this.disconnectTimers.clear();

    const activePlayerIds = Array.from(this.activePlayers);
    const connections = Array.from(this.players.values());
    this.players.clear();
    this.activePlayers.clear();
    this.queuedPlayerIds.length = 0;
    this.reservedDisconnectedPlayerIds.clear();
    this.playerNames.clear();

    for (const connection of connections) {
      try {
        connection.close(closeCode, closeReason);
      } catch {
        // ignore
      }
    }

    for (const playerId of activePlayerIds) {
      this.sendConsoleMessage({ kind: "player_leave", playerId });
    }

    this.reconcileMainController();
    this.broadcastLauncherRoster();
  }

  reloadAllPlayers(activeGameId: string | null): void {
    this.syncGameCapacity();
    this.broadcastToPlayers({ kind: "reload", activeGameId });
  }
}
