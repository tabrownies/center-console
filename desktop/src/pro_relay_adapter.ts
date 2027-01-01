import WebSocket from "ws";
import QRCode from "qrcode";
import type { PlayerToHostMessage } from "@centerconsole/sdk";
import type { ClientConnection, SessionHub } from "@centerconsole/sdk/server";

export interface ProRoomState {
  connected: boolean;
  reconnecting: boolean;
  roomCode: string | null;
  joinUrl: string | null;
  qrCodeSvg: string | null;
  error: string | null;
}

export interface ProRelayAdapterOptions {
  hub: SessionHub;
  relayWebSocketUrl: string;
  webAppBaseUrl: string;
  bundlesBaseUrl: string;
  onStateChange: (state: ProRoomState) => void;
}

/**
 * Transport adapter that connects the Electron host to the dumb-pipe Rust Pro Relay
 * and registers each remote phone as a standard `ClientConnection` in `SessionHub`.
 */
export class ProRelayAdapter {
  private readonly options: ProRelayAdapterOptions;
  private socket: WebSocket | null = null;
  private activeToken: string | null = null;
  private activeGameId: string | null = null;
  private intentionallyDisconnected = true;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempts = 0;
  private readonly playerConnections = new Map<string, ClientConnection>();
  private state: ProRoomState = {
    connected: false,
    reconnecting: false,
    roomCode: null,
    joinUrl: null,
    qrCodeSvg: null,
    error: null,
  };

  constructor(options: ProRelayAdapterOptions) {
    this.options = options;
  }

  getState(): ProRoomState {
    return this.state;
  }

  private updateState(partial: Partial<ProRoomState>): void {
    this.state = { ...this.state, ...partial };
    this.options.onStateChange(this.state);
  }

  private sendEnvelope(envelope: Record<string, unknown>): void {
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(envelope));
    }
  }

  private buildJoinUrl(roomCode: string): string {
    const cleanWebBase = this.options.webAppBaseUrl.replace(/\/+$/, "");
    const cleanRelayUrl = this.options.relayWebSocketUrl.replace(/\/+$/, "");
    const parameters = new URLSearchParams({ roomCode });
    if (cleanRelayUrl !== "wss://relay.centerconsole.games") {
      parameters.set("relay", cleanRelayUrl);
    }
    return `${cleanWebBase}/play?${parameters.toString()}`;
  }

  private buildBundleBaseUrl(gameId: string | null): string | null {
    if (!gameId) return null;
    const cleanBundlesBase = this.options.bundlesBaseUrl.replace(/\/+$/, "");
    return `${cleanBundlesBase}/${encodeURIComponent(gameId)}`;
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private registerRemotePlayer(playerId: string): void {
    const existing = this.playerConnections.get(playerId);
    if (existing) {
      this.playerConnections.delete(playerId);
    }

    let open = true;
    const connection: ClientConnection = {
      isOpen: () =>
        open && this.socket !== null && this.socket.readyState === WebSocket.OPEN,
      sendRaw: (serialized: string) => {
        if (!open) return;
        this.sendEnvelope({
          kind: "to_player",
          playerId,
          payload: serialized,
        });
      },
      close: () => {
        if (!open) return;
        open = false;
        this.playerConnections.delete(playerId);
        this.sendEnvelope({
          kind: "disconnect_player",
          playerId,
        });
      },
    };

    this.playerConnections.set(playerId, connection);
    this.options.hub.connectPlayer(playerId, connection);
  }

  private unregisterRemotePlayer(playerId: string): void {
    const connection = this.playerConnections.get(playerId);
    if (!connection) return;
    this.playerConnections.delete(playerId);
    this.options.hub.disconnectPlayer(playerId, connection);
  }

  connect(proToken: string): void {
    if (
      !this.intentionallyDisconnected &&
      this.activeToken === proToken &&
      this.socket &&
      (this.socket.readyState === WebSocket.CONNECTING ||
        this.socket.readyState === WebSocket.OPEN)
    ) {
      return;
    }
    this.disconnect();
    this.activeToken = proToken;
    this.intentionallyDisconnected = false;
    this.reconnectAttempts = 0;
    this.openSocket(null);
  }

  private openSocket(existingRoomCode: string | null): void {
    this.clearReconnectTimer();
    if (!this.activeToken || this.intentionallyDisconnected) return;

    const cleanRelay = this.options.relayWebSocketUrl.replace(/\/+$/, "");
    const parameters = new URLSearchParams({ token: this.activeToken });
    if (existingRoomCode) {
      parameters.set("roomCode", existingRoomCode);
    }
    const url = `${cleanRelay}/ws/host?${parameters.toString()}`;

    const socket = new WebSocket(url);
    this.socket = socket;

    socket.on("open", () => {
      if (this.socket !== socket) return;
      this.reconnectAttempts = 0;
      this.updateState({ connected: true, reconnecting: false, error: null });
    });

    socket.on("message", async (rawData) => {
      if (this.socket !== socket) return;
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(String(rawData)) as Record<string, unknown>;
      } catch {
        return;
      }

      if (
        (parsed.kind === "room_created" || parsed.kind === "room_reattached") &&
        typeof parsed.roomCode === "string"
      ) {
        const roomCode = parsed.roomCode;
        const joinUrl = this.buildJoinUrl(roomCode);
        const qrCodeSvg = await QRCode.toString(joinUrl, {
          type: "svg",
          margin: 1,
        });
        this.updateState({
          connected: true,
          reconnecting: false,
          roomCode,
          joinUrl,
          qrCodeSvg,
          error: null,
        });
        this.sendEnvelope({
          kind: "set_active_game",
          gameId: this.activeGameId,
          bundleBaseUrl: this.buildBundleBaseUrl(this.activeGameId),
        });
        return;
      }

      if (
        parsed.kind === "player_connected" &&
        typeof parsed.playerId === "string"
      ) {
        this.registerRemotePlayer(parsed.playerId);
        return;
      }

      if (
        parsed.kind === "player_disconnected" &&
        typeof parsed.playerId === "string"
      ) {
        this.unregisterRemotePlayer(parsed.playerId);
        return;
      }

      if (
        parsed.kind === "from_player" &&
        typeof parsed.playerId === "string" &&
        typeof parsed.payload === "string"
      ) {
        let playerMessage: PlayerToHostMessage;
        try {
          playerMessage = JSON.parse(parsed.payload) as PlayerToHostMessage;
        } catch {
          return;
        }
        const connection = this.playerConnections.get(parsed.playerId);
        if (!connection) {
          this.registerRemotePlayer(parsed.playerId);
        }
        this.options.hub.handlePlayerMessage(
          parsed.playerId,
          playerMessage,
          this.playerConnections.get(parsed.playerId)
        );
        return;
      }

      if (parsed.kind === "room_closed") {
        this.intentionallyDisconnected = true;
        this.updateState({
          connected: false,
          reconnecting: false,
          roomCode: null,
          joinUrl: null,
          qrCodeSvg: null,
          error: "Pro room was closed by the relay.",
        });
        return;
      }

      if (parsed.kind === "error" && typeof parsed.message === "string") {
        this.updateState({ error: parsed.message });
      }
    });

    let lastSocketError: string | null = null;

    socket.on("unexpected-response", (_request, response) => {
      if (this.socket !== socket) return;
      let responseBody = "";
      response.on("data", (chunk) => {
        responseBody += String(chunk);
      });
      response.on("end", () => {
        const detail = responseBody.trim();
        lastSocketError = detail
          ? `Relay rejected connection (${response.statusCode}): ${detail}`
          : `Relay rejected connection (HTTP ${response.statusCode})`;
        this.updateState({ error: lastSocketError });
      });
    });

    socket.on("error", (error) => {
      if (this.socket !== socket) return;
      lastSocketError = error.message || "Could not connect to Pro relay";
      this.updateState({ error: lastSocketError });
    });

    socket.on("close", () => {
      if (this.socket !== socket) return;
      this.socket = null;

      if (this.intentionallyDisconnected) {
        return;
      }

      // Attempt to reattach to the same room code during the relay's 60s grace window
      this.reconnectAttempts += 1;
      const delayMilliseconds = Math.min(8_000, 1_000 * this.reconnectAttempts);
      const roomCodeToReattach = this.state.roomCode;
      this.updateState({
        connected: false,
        reconnecting: true,
        error: lastSocketError ?? "Relay connection dropped — reconnecting…",
      });
      this.reconnectTimer = setTimeout(() => {
        this.reconnectTimer = null;
        if (!this.intentionallyDisconnected) {
          this.openSocket(roomCodeToReattach);
        }
      }, delayMilliseconds);
    });
  }

  setActiveGame(gameId: string | null): void {
    this.activeGameId = gameId;
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      this.sendEnvelope({
        kind: "set_active_game",
        gameId,
        bundleBaseUrl: this.buildBundleBaseUrl(gameId),
      });
    }
  }

  disconnect(): void {
    this.intentionallyDisconnected = true;
    this.activeToken = null;
    this.clearReconnectTimer();

    // Notify every connected remote phone that the host switched modes / closed
    // the room while the host relay socket is still open, then kick each player
    // and request immediate room teardown so phones never auto-reconnect into
    // the relay's 60-second host-reconnect grace window.
    const roomClosedPayload = JSON.stringify({
      kind: "room_closed",
      reason: "mode_switched",
    });
    const activeEntries = Array.from(this.playerConnections.entries());
    for (const [playerId, connection] of activeEntries) {
      try {
        this.sendEnvelope({
          kind: "to_player",
          playerId,
          payload: roomClosedPayload,
        });
        connection.close();
      } catch {
        // ignore
      }
    }
    this.playerConnections.clear();

    this.sendEnvelope({
      kind: "close_room",
      reason: "mode_switched",
    });

    if (this.socket) {
      const oldSocket = this.socket;
      this.socket = null;
      try {
        oldSocket.close();
      } catch {
        // ignore
      }
    }

    this.updateState({
      connected: false,
      reconnecting: false,
      roomCode: null,
      joinUrl: null,
      qrCodeSvg: null,
      error: null,
    });
  }
}
