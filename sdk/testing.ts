import fs from "node:fs";
import net, { type AddressInfo } from "node:net";
import path from "node:path";
import QRCode from "qrcode";
import WebSocket from "ws";
import type {
  Button,
  ConsoleToHostMessage,
  HostToConsoleMessage,
  HostToPlayerMessage,
  PlayerToHostMessage,
  StandardInput,
  Stick,
  StickState,
} from "./protocol.js";
import { GameCatalog } from "./server/game_catalog.js";
import { createHttpServer } from "./server/http_server.js";
import { SessionHub } from "./server/session_hub.js";
import { attachWebSocketTransport } from "./server/websocket_transport.js";
import { createHttpUrl } from "./tools/network.js";

export interface MockControllerOptions {
  playerId: string;
  name?: string;
  websocketUrl?: string;
  port?: number;
}

export interface MockController<TConsoleToControllerMessage = unknown> {
  readonly playerId: string;
  setName(name: string): void;
  setStick(stick: Stick, x: number, y: number): void;
  setButton(button: Button, down: boolean): void;
  waitForMessage(
    predicate?: (payload: TConsoleToControllerMessage) => boolean,
    timeoutMilliseconds?: number
  ): Promise<TConsoleToControllerMessage>;
  close(): Promise<void>;
}

export async function createMockController<
  TConsoleToControllerMessage = unknown,
>(
  options: MockControllerOptions
): Promise<MockController<TConsoleToControllerMessage>> {
  const port = options.port ?? 3000;
  const baseUrl = options.websocketUrl ?? `ws://127.0.0.1:${port}/ws`;
  const url = `${baseUrl}?role=player&id=${encodeURIComponent(options.playerId)}`;

  const socket = new WebSocket(url);

  const messageListeners = new Set<
    (payload: TConsoleToControllerMessage) => void
  >();

  socket.on("message", (rawData) => {
    let message: HostToPlayerMessage;
    try {
      message = JSON.parse(String(rawData));
    } catch {
      return;
    }
    if (message.kind === "game_message") {
      const payload = message.payload as TConsoleToControllerMessage;
      messageListeners.forEach((callback) => callback(payload));
    }
  });

  await new Promise<void>((resolve, reject) => {
    socket.once("open", () => resolve());
    socket.once("error", reject);
  });

  const sendPayload = (payload: unknown) => {
    if (socket.readyState === WebSocket.OPEN) {
      const message: PlayerToHostMessage = { kind: "game_message", payload };
      socket.send(JSON.stringify(message));
    }
  };

  const setName = (name: string) => {
    const trimmed = name.trim().slice(0, 20);
    if (!trimmed) return;
    if (socket.readyState === WebSocket.OPEN) {
      const message: PlayerToHostMessage = { kind: "set_name", name: trimmed };
      socket.send(JSON.stringify(message));
    }
  };

  if (options.name) {
    setName(options.name);
  }

  return {
    playerId: options.playerId,
    setName,
    setStick: (stick, x, y) => {
      const input: StandardInput = { __cc: "stick", stick, x, y };
      sendPayload(input);
    },
    setButton: (button, down) => {
      const input: StandardInput = { __cc: "button", button, down };
      sendPayload(input);
    },
    waitForMessage: (predicate, timeoutMilliseconds = 2000) =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          unsubscribe();
          reject(
            new Error(
              `Timed out after ${timeoutMilliseconds}ms waiting for message on ${options.playerId}`
            )
          );
        }, timeoutMilliseconds);

        const unsubscribe = () => messageListeners.delete(listener);
        const listener = (payload: TConsoleToControllerMessage) => {
          if (!predicate || predicate(payload)) {
            clearTimeout(timer);
            unsubscribe();
            resolve(payload);
          }
        };
        messageListeners.add(listener);
      }),
    close: () =>
      new Promise<void>((resolve) => {
        if (socket.readyState === WebSocket.CLOSED) {
          resolve();
          return;
        }
        socket.once("close", () => resolve());
        socket.close();
      }),
  };
}

export interface MockConsoleOptions {
  websocketUrl?: string;
  port?: number;
}

export interface MockConsole<TConsoleToControllerMessage = unknown> {
  getPlayers(): string[];
  getPlayerName(playerId: string): string | undefined;
  getStick(playerId: string, stick: Stick): StickState;
  isButtonDown(playerId: string, button: Button): boolean;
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
  send(playerId: string, payload: TConsoleToControllerMessage): void;
  close(): Promise<void>;
}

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

export async function createMockConsole<TConsoleToControllerMessage = unknown>(
  options: MockConsoleOptions = {}
): Promise<MockConsole<TConsoleToControllerMessage>> {
  const port = options.port ?? 3000;
  const baseUrl = options.websocketUrl ?? `ws://127.0.0.1:${port}/ws`;
  const socket = new WebSocket(`${baseUrl}?role=console`);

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
                  }
                  return;
                }

      case "latency_results":
      case "main_controller":
      case "main_controller_message":
      case "return_to_launcher":
        return;

      default: {
                    const unhandledMessage: never = message;
                    void unhandledMessage;
                  }
                }
              };

                socket.on("message", (rawData) => {
                  let message: HostToConsoleMessage;
                  try {
                    message = JSON.parse(String(rawData));
                  } catch {
                    return;
                  }
                  handleHostMessage(message);
                });

                await new Promise<void>((resolve, reject) => {
                  socket.once("open", () => resolve());
                  socket.once("error", reject);
                });

                const subscribe = <T>(listeners: Set<T>, callback: T) => {
                  listeners.add(callback);
                  return () => listeners.delete(callback);
                };

                return {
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

                  send: (playerId, payload) => sendRaw({ kind: "send", playerId, payload }),
                  close: () =>
                    new Promise<void>((resolve) => {
                      if (socket.readyState === WebSocket.CLOSED) {
                        resolve();
                        return;
                      }
                      socket.once("close", () => resolve());
                      socket.close();
                    }),
                };
              }

              export interface TestHost {
                readonly port: number;
                readonly consoleUrl: string;
                readonly controllerUrl: string;
                readonly websocketUrl: string;
                stop(): Promise<void>;
              }

              export interface StartTestHostOptions {
                disconnectGraceMilliseconds?: number;
              }

              function reserveAvailablePort(): Promise<number> {
                return new Promise((resolve, reject) => {
                  const probeServer = net.createServer();
                  probeServer.once("error", reject);
                  probeServer.listen(0, "127.0.0.1", () => {
                    const address = probeServer.address() as AddressInfo;
                    const availablePort = address.port;
                    probeServer.close((error) => {
                      if (error) reject(error);
                      else resolve(availablePort);
                    });
                  });
                });
              }

              function resolveSdkRootDirectory(): string {
                return fs.existsSync(path.join(import.meta.dirname, "package.json"))
                  ? import.meta.dirname
                  : path.resolve(import.meta.dirname, "..");
              }

              export async function startTestHost(
                gameDirectory: string,
                port?: number,
                options: StartTestHostOptions = {}
              ): Promise<TestHost> {
                const resolvedPort = port ?? (await reserveAvailablePort());
                const sdkRootDirectory = resolveSdkRootDirectory();
                const sdkBuildDirectory = path.join(sdkRootDirectory, "dist");
                const launcherDirectory = path.join(sdkRootDirectory, "launcher");

                  const catalog = new GameCatalog(path.resolve(gameDirectory));
                  const joinUrl = createHttpUrl("127.0.0.1", resolvedPort);
                  const qrCodeSvg = await QRCode.toString(joinUrl, { type: "svg", margin: 1 });

                  const hub = new SessionHub({
                    disconnectGraceMilliseconds: options.disconnectGraceMilliseconds ?? 0,
                    isLauncherLobbyActive: () => catalog.isLauncherLobbyActive(),
                    getCurrentGameContext: () => catalog.activeGameId,
                  });

                  const server = createHttpServer({
                    catalog,
                    hub,
                    joinUrl,
                    qrCodeSvg,
                    sdkRootDirectory,
                    sdkBuildDirectory,
                    launcherDirectory,
                  });

                  const websocketServer = attachWebSocketTransport(server, hub);

                  await new Promise<void>((resolve, reject) => {
                    server.once("error", reject);
                    server.listen(resolvedPort, "127.0.0.1", () => resolve());
                  });

                  const boundPort = (server.address() as AddressInfo).port;

                  return {
                    port: boundPort,
                    consoleUrl: `http://127.0.0.1:${boundPort}/console/`,
                    controllerUrl: `http://127.0.0.1:${boundPort}/controller/`,
                    websocketUrl: `ws://127.0.0.1:${boundPort}/ws`,
                    stop: async () => {
                      for (const client of websocketServer.clients) {
                        client.terminate();
                      }
                      await new Promise<void>((resolve) => {
                        websocketServer.close(() => resolve());
                      });
                      server.closeAllConnections();
                      await new Promise<void>((resolve) => {
                        server.close(() => resolve());
                      });
                    },
                  };
                }
