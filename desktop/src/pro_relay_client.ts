import WebSocket from "ws";
import QRCode from "qrcode";

export interface ProRoomState {
  connected: boolean;
  roomCode: string | null;
  joinUrl: string | null;
  qrCodeSvg: string | null;
  error: string | null;
}

export interface ProRelayClientOptions {
  relayWebSocketUrl: string;
  playWebBaseUrl: string;
  onStateChange: (state: ProRoomState) => void;
  onHostMessage: (message: unknown) => void;
}

/**
 * Manages the Electron host's WebSocket connection to the Rust Pro Relay server.
 */
export class ProRelayClient {
  private readonly options: ProRelayClientOptions;
  private socket: WebSocket | null = null;
  private state: ProRoomState = {
    connected: false,
    roomCode: null,
    joinUrl: null,
    qrCodeSvg: null,
    error: null,
  };

  constructor(options: ProRelayClientOptions) {
    this.options = options;
  }

  getState(): ProRoomState {
    return this.state;
  }

  private updateState(partial: Partial<ProRoomState>): void {
    this.state = { ...this.state, ...partial };
    this.options.onStateChange(this.state);
  }

  connect(proToken: string): void {
    this.disconnect();
    const url = `${this.options.relayWebSocketUrl.replace(/\/+$/, "")}/ws/host?token=${encodeURIComponent(proToken)}`;
    const socket = new WebSocket(url);
    this.socket = socket;

    socket.on("open", () => {
      this.updateState({ connected: true, error: null });
    });

    socket.on("message", async (rawData) => {
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(String(rawData)) as Record<string, unknown>;
      } catch {
        return;
      }

      if (parsed.kind === "room_created" && typeof parsed.roomCode === "string") {
        const joinUrl = `${this.options.playWebBaseUrl.replace(/\/+$/, "")}/?room=${encodeURIComponent(parsed.roomCode)}`;
        const qrCodeSvg = await QRCode.toString(joinUrl, {
          type: "svg",
          margin: 1,
        });
        this.updateState({
          connected: true,
          roomCode: parsed.roomCode,
          joinUrl,
          qrCodeSvg,
          error: null,
        });
        return;
      }

      if (parsed.kind === "error" && typeof parsed.message === "string") {
        this.updateState({ error: parsed.message });
        return;
      }

      this.options.onHostMessage(parsed);
    });

    socket.on("close", () => {
      if (this.socket === socket) {
        this.socket = null;
        this.updateState({
          connected: false,
          roomCode: null,
          joinUrl: null,
          qrCodeSvg: null,
        });
      }
    });

    socket.on("error", (error) => {
      this.updateState({ error: error.message });
    });
  }

  sendToRelay(message: unknown): void {
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(message));
    }
  }

  setActiveGame(
    gameId: string | null,
    controllerBundleBaseUrl: string | null
  ): void {
    this.sendToRelay({
      kind: "set_active_game",
      gameId,
      controllerBundleBaseUrl,
    });
  }

  disconnect(): void {
    if (this.socket) {
      try {
        this.socket.close();
      } catch {
        // ignore
      }
      this.socket = null;
    }
    this.updateState({
      connected: false,
      roomCode: null,
      joinUrl: null,
      qrCodeSvg: null,
      error: null,
    });
  }
}
