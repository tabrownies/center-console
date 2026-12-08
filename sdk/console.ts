import type {
  Button,
  ConsoleToHostMessage,
  HostToConsoleMessage,
  StandardInput,
  Stick,
  StickState,
} from "./protocol.js";
import {
  createConsoleAudioManager,
  type ConsoleAudio,
} from "./console/audio.js";
import { mountConsoleOverlayControls } from "./console/overlay_controls.js";

interface PlayerInputState {
  sticks: Record<Stick, StickState>;
  buttons: Partial<Record<Button, boolean>>;
}

function emptyInput(): PlayerInputState {
  return {
    sticks: { left: { x: 0, y: 0 }, right: { x: 0, y: 0 } },
    buttons: {},
  };
}

function isStandardInput(payload: unknown): payload is StandardInput {
  return (
    typeof payload === "object" &&
    payload !== null &&
    "__cc" in payload &&
    ((payload as StandardInput).__cc === "stick" ||
      (payload as StandardInput).__cc === "button")
  );
}

export interface ConsoleClient<
  TControllerToConsoleMessage = unknown,
  TConsoleToControllerMessage = unknown,
> {
  readonly qrCodeUrl: string;
  readonly audio: ConsoleAudio;

  // Queries (for 60fps game loops)
  getPlayers(): string[];
  getPlayerName(playerId: string): string | undefined;
  getStick(playerId: string, stick: Stick): StickState;
  isButtonDown(playerId: string, button: Button): boolean;

  // Events (for discrete actions & lifecycle)
  onPlayerJoin(
    callback: (playerId: string, name: string | null) => void
  ): () => void;
  onPlayerNameChange(
    callback: (playerId: string, name: string) => void
  ): () => void;
  onPlayerReconnect(callback: (playerId: string) => void): () => void;
  onPlayerLeave(callback: (playerId: string) => void): () => void;
  onButtonDown(
    callback: (playerId: string, button: Button) => void
  ): () => void;
  onMessage(
    callback: (playerId: string, payload: TControllerToConsoleMessage) => void
  ): () => void;

  // Sending
  send(playerId: string, payload: TConsoleToControllerMessage): void;
  broadcast(payload: TConsoleToControllerMessage): void;
}

export function createConsoleClient<
  TControllerToConsoleMessage = unknown,
  TConsoleToControllerMessage = unknown,
>(
  websocketUrl?: string
): ConsoleClient<TControllerToConsoleMessage, TConsoleToControllerMessage> {
  const url =
    websocketUrl ??
    `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws?role=console`;

  const audio = createConsoleAudioManager();

  const players = new Map<string, PlayerInputState>();
  const playerNames = new Map<string, string>();

  const joinListeners = new Set<
    (playerId: string, name: string | null) => void
  >();
  const nameChangeListeners = new Set<
    (playerId: string, name: string) => void
  >();
  const reconnectListeners = new Set<(playerId: string) => void>();
  const leaveListeners = new Set<(playerId: string) => void>();
  const buttonDownListeners = new Set<
    (playerId: string, button: Button) => void
  >();
  const messageListeners = new Set<
    (playerId: string, payload: TControllerToConsoleMessage) => void
  >();

  let socket: WebSocket;

  const sendRaw = (message: ConsoleToHostMessage) => {
    if (socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(message));
    }
  };

  const ensurePlayerState = (playerId: string): PlayerInputState => {
    let state = players.get(playerId);
    if (!state) {
      state = emptyInput();
      players.set(playerId, state);
    }
    return state;
  };

  const handleHostMessage = (message: HostToConsoleMessage) => {
    switch (message.kind) {
      case "players":
        for (const entry of message.players) {
          if (entry.name) {
            playerNames.set(entry.playerId, entry.name);
          }
          if (!players.has(entry.playerId)) {
            players.set(entry.playerId, emptyInput());
            joinListeners.forEach((callback) =>
              callback(entry.playerId, entry.name)
            );
          }
        }
        return;

      case "player_join":
        if (message.name) {
          playerNames.set(message.playerId, message.name);
        }
        ensurePlayerState(message.playerId);
        joinListeners.forEach((callback) =>
          callback(message.playerId, message.name)
        );
        return;

      case "player_name":
        playerNames.set(message.playerId, message.name);
        ensurePlayerState(message.playerId);
        nameChangeListeners.forEach((callback) =>
          callback(message.playerId, message.name)
        );
        return;

      case "player_reconnect":
        ensurePlayerState(message.playerId);
        reconnectListeners.forEach((callback) => callback(message.playerId));
        return;

      case "player_leave":
        players.delete(message.playerId);
        leaveListeners.forEach((callback) => callback(message.playerId));
        return;

      case "game_message": {
        const state = ensurePlayerState(message.playerId);

        if (isStandardInput(message.payload)) {
          if (message.payload.__cc === "stick") {
            state.sticks[message.payload.stick] = {
              x: message.payload.x,
              y: message.payload.y,
            };
          } else {
            const buttonInput = message.payload;
            const wasDown = Boolean(state.buttons[buttonInput.button]);
            state.buttons[buttonInput.button] = buttonInput.down;
            if (buttonInput.down && !wasDown) {
              buttonDownListeners.forEach((callback) =>
                callback(message.playerId, buttonInput.button)
              );
            }
          }
          return;
        }

        messageListeners.forEach((callback) =>
          callback(
            message.playerId,
            message.payload as TControllerToConsoleMessage
          )
        );
        return;
      }

      default: {
        const unhandledMessage: never = message;
        void unhandledMessage;
      }
    }
  };

  const connect = () => {
    socket = new WebSocket(url);

    socket.addEventListener("message", (event) => {
      let message: HostToConsoleMessage;
      try {
        message = JSON.parse(String(event.data));
      } catch {
        return;
      }
      handleHostMessage(message);
    });

    socket.addEventListener("close", () => {
      setTimeout(connect, 1000);
    });
  };

  connect();
  mountConsoleOverlayControls(audio);

  const subscribe = <T>(listeners: Set<T>, callback: T) => {
    listeners.add(callback);
    return () => listeners.delete(callback);
  };

  return {
    qrCodeUrl: "/qr.svg",
    audio,
    getPlayers: () => Array.from(players.keys()),
    getPlayerName: (playerId) => playerNames.get(playerId),
    getStick: (playerId, stick) =>
      players.get(playerId)?.sticks[stick] ?? { x: 0, y: 0 },
    isButtonDown: (playerId, button) =>
      Boolean(players.get(playerId)?.buttons[button]),

    onPlayerJoin: (callback) => subscribe(joinListeners, callback),
    onPlayerNameChange: (callback) => subscribe(nameChangeListeners, callback),
    onPlayerReconnect: (callback) => subscribe(reconnectListeners, callback),
    onPlayerLeave: (callback) => subscribe(leaveListeners, callback),
    onButtonDown: (callback) => subscribe(buttonDownListeners, callback),
    onMessage: (callback) => subscribe(messageListeners, callback),

    send: (playerId, payload) => sendRaw({ kind: "send", playerId, payload }),
    broadcast: (payload) => sendRaw({ kind: "broadcast", payload }),
  };
}
