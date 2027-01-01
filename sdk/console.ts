import type {
  Button,
  ConsoleToHostMessage,
  GameToShellBridgeMessage,
  HostToConsoleMessage,
  PlayerLatencyMeasurement,
  QueuePolicy,
  ShellToGameBridgeMessage,
  StandardInput,
  StateSyncEnvelope,
  Stick,
  StickState,
} from "./protocol.js";
import {
  createConsoleAudioManager,
  type ConsoleAudio,
} from "./console/audio.js";
import { mountConsoleOverlayControls } from "./console/overlay_controls.js";
import {
  createConsoleGameStorage,
  type ConsoleGameStorage,
} from "./console/storage.js";

function isPostMessageBridgeMode(): boolean {
  if (typeof window === "undefined") return false;
  if (!window.parent || window.parent === window) return false;
  return (
    window.location.protocol === "about:" ||
    document.documentElement?.dataset?.ccBridge === "postmessage"
  );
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

export interface ConsoleJoinInformation {
  joinUrl: string | null;
  qrCodeUrl: string;
}

export interface ConsoleClient<
  TControllerToConsoleMessage = unknown,
  TConsoleToControllerMessage = unknown,
> {
  readonly qrCodeUrl: string;
  readonly audio: ConsoleAudio;
  readonly storage: ConsoleGameStorage;

  // Queries (for 60fps game loops)
  getPlayers(): string[];
  getPlayerName(playerId: string): string | undefined;
  getMainControllerId(): string | null;
  getJoinUrl(): string | null;
  isProMode(): boolean;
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
  onMainControllerChange(
    callback: (playerId: string | null) => void
  ): () => void;
  onReturnToLauncher(callback: (playerId: string) => void): () => void;
  onMainControllerMessage(
    callback: (payload: TControllerToConsoleMessage, playerId: string) => void
  ): () => void;
  onJoinInfoChange(
    callback: (information: ConsoleJoinInformation) => void
  ): () => void;
  onProModeChange(callback: (isProMode: boolean) => void): () => void;
  onButtonDown(
    callback: (playerId: string, button: Button) => void
  ): () => void;
  onMessage(
    callback: (playerId: string, payload: TControllerToConsoleMessage) => void
  ): () => void;
  onLatencyResults(
    callback: (results: PlayerLatencyMeasurement[]) => void
  ): () => void;

  // Automatic reconnect state replay
  setSharedState(state: unknown): void;
  clearSharedState(): void;
  setPlayerState(playerId: string, state: unknown): void;
  clearPlayerState(playerId: string): void;

  // Sending & diagnostics
  send(playerId: string, payload: TConsoleToControllerMessage): void;
  broadcast(payload: TConsoleToControllerMessage): void;
  pingControllers(): void;
  setQueuePolicy(policy: QueuePolicy): void;
  returnToLauncher(): Promise<void>;
  returnToLobby(): Promise<void>;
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
  let mainControllerPlayerId: string | null = null;
  let currentGameId = "default";

  let hasSharedState = false;
  let latestSharedState: unknown = undefined;
  const latestPlayerStates = new Map<string, unknown>();

  const joinListeners = new Set<
    (playerId: string, name: string | null) => void
  >();
  const nameChangeListeners = new Set<
    (playerId: string, name: string) => void
  >();
  const reconnectListeners = new Set<(playerId: string) => void>();
  const leaveListeners = new Set<(playerId: string) => void>();
  const mainControllerListeners = new Set<(playerId: string | null) => void>();
  const returnToLauncherListeners = new Set<(playerId: string) => void>();
  const mainControllerMessageListeners = new Set<
    (payload: TControllerToConsoleMessage, playerId: string) => void
  >();
  const buttonDownListeners = new Set<
    (playerId: string, button: Button) => void
  >();
  const messageListeners = new Set<
    (playerId: string, payload: TControllerToConsoleMessage) => void
  >();
  const latencyListeners = new Set<
    (results: PlayerLatencyMeasurement[]) => void
  >();
  const joinInfoListeners = new Set<
    (information: ConsoleJoinInformation) => void
  >();
  const proModeListeners = new Set<(isProMode: boolean) => void>();

  const bridgeMode = !websocketUrl && isPostMessageBridgeMode();
  let socket: WebSocket | null = null;
  let dynamicJoinUrl: string | null = null;
  let dynamicIsProMode =
    !bridgeMode &&
    typeof location !== "undefined" &&
    new URLSearchParams(location.search).get("pro") === "1";
  let launcherJoinInfoFetchStarted = false;
  let dynamicQrCodeUrl =
    (typeof document !== "undefined" &&
      document.documentElement?.dataset?.ccQrUrl) ||
    "/qr.svg";

  const notifyJoinInfoListeners = () => {
    const snapshot: ConsoleJoinInformation = {
      joinUrl: dynamicJoinUrl,
      qrCodeUrl: dynamicQrCodeUrl,
    };
    joinInfoListeners.forEach((callback) => callback(snapshot));
  };

  const updateQrCodeImages = (qrCodeDataUrl: string) => {
    if (typeof document === "undefined") return;
    const images = document.querySelectorAll<HTMLImageElement>(
      'img[src="/qr.svg"], img[data-cc-qr]'
    );
    images.forEach((image) => {
      image.src = qrCodeDataUrl;
      image.dataset.ccQr = "true";
    });
  };

  const postToShell = (payload: GameToShellBridgeMessage) => {
    if (typeof window !== "undefined" && window.parent) {
      window.parent.postMessage(payload, "*");
    }
  };

  const storage = createConsoleGameStorage({
    bridgeMode,
    getGameId: () => currentGameId,
    postToShell,
  });

  const sendRaw = (message: ConsoleToHostMessage) => {
    if (bridgeMode) {
      postToShell({ __ccBridge: true, channel: "console", message });
      return;
    }
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(message));
    }
  };

  const replayStateToPlayer = (playerId: string) => {
    if (hasSharedState) {
      const sharedEnvelope: StateSyncEnvelope = {
        __cc: "state_sync",
        scope: "shared",
        state: latestSharedState,
      };
      sendRaw({ kind: "send", playerId, payload: sharedEnvelope });
    }
    if (latestPlayerStates.has(playerId)) {
      const playerEnvelope: StateSyncEnvelope = {
        __cc: "state_sync",
        scope: "player",
        state: latestPlayerStates.get(playerId),
      };
      sendRaw({ kind: "send", playerId, payload: playerEnvelope });
    }
  };

  const setMainController = (nextPlayerId: string | null) => {
    if (nextPlayerId === mainControllerPlayerId) return;
    mainControllerPlayerId = nextPlayerId;
    mainControllerListeners.forEach((callback) => callback(nextPlayerId));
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
        if (message.mainControllerPlayerId !== undefined) {
          setMainController(message.mainControllerPlayerId);
        }
        for (const entry of message.players) {
          if (entry.name) {
            playerNames.set(entry.playerId, entry.name);
          }
          if (!players.has(entry.playerId)) {
            players.set(entry.playerId, emptyInput());
            joinListeners.forEach((callback) =>
              callback(entry.playerId, entry.name)
            );
            replayStateToPlayer(entry.playerId);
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
        replayStateToPlayer(message.playerId);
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
        replayStateToPlayer(message.playerId);
        return;

      case "player_leave":
        players.delete(message.playerId);
        latestPlayerStates.delete(message.playerId);
        leaveListeners.forEach((callback) => callback(message.playerId));
        return;

      case "main_controller":
        setMainController(message.playerId);
        return;

      case "return_to_launcher":
        returnToLauncherListeners.forEach((callback) =>
          callback(message.requestedByPlayerId)
        );
        return;

      case "main_controller_message":
        ensurePlayerState(message.playerId);
        mainControllerMessageListeners.forEach((callback) =>
          callback(
            message.payload as TControllerToConsoleMessage,
            message.playerId
          )
        );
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

      case "latency_results":
        latencyListeners.forEach((callback) => callback(message.results));
        return;

      default: {
        const unhandledMessage: never = message;
        void unhandledMessage;
      }
    }
  };

  const connect = () => {
    if (bridgeMode) {
      window.addEventListener("message", (event) => {
        const data = event.data as ShellToGameBridgeMessage | undefined;
        if (!data || data.__ccBridge !== true) return;
        if (data.channel === "console") {
          handleHostMessage(data.message);
        } else if (data.channel === "context") {
          let joinInfoChanged = false;
          if (data.qrCodeDataUrl) {
            if (data.qrCodeDataUrl !== dynamicQrCodeUrl) {
              dynamicQrCodeUrl = data.qrCodeDataUrl;
              joinInfoChanged = true;
            }
            updateQrCodeImages(data.qrCodeDataUrl);
          }
          if (data.joinUrl !== undefined) {
            const nextJoinUrl = data.joinUrl || null;
            if (nextJoinUrl !== dynamicJoinUrl) {
              dynamicJoinUrl = nextJoinUrl;
              joinInfoChanged = true;
            }
          }
          if (data.gameId) {
            currentGameId = data.gameId;
          }
          if (
            typeof data.isProMode === "boolean" &&
            data.isProMode !== dynamicIsProMode
          ) {
            dynamicIsProMode = data.isProMode;
            proModeListeners.forEach((callback) => callback(dynamicIsProMode));
          }
          if (joinInfoChanged) {
            notifyJoinInfoListeners();
          }
        }
      });
      postToShell({ __ccBridge: true, channel: "action", action: "ready" });
      return;
    }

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
  mountConsoleOverlayControls(audio, { bridgeMode });

  const subscribe = <T>(listeners: Set<T>, callback: T) => {
    listeners.add(callback);
    return () => listeners.delete(callback);
  };

  const returnToLauncher = async () => {
    if (bridgeMode) {
      postToShell({
        __ccBridge: true,
        channel: "action",
        action: "return_to_lobby",
      });
      return;
    }
    try {
      await fetch("/api/launcher/select", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gameId: null }),
      });
    } finally {
      if (typeof window !== "undefined") {
        window.location.reload();
      }
    }
  };

  return {
    get qrCodeUrl() {
      return dynamicQrCodeUrl;
    },
    audio,
    storage,
    getPlayers: () => Array.from(players.keys()),
    getPlayerName: (playerId) => playerNames.get(playerId),
    getMainControllerId: () => mainControllerPlayerId,
    getJoinUrl: () => dynamicJoinUrl,
    isProMode: () => dynamicIsProMode,
    getStick: (playerId, stick) =>
      players.get(playerId)?.sticks[stick] ?? { x: 0, y: 0 },
    isButtonDown: (playerId, button) =>
      Boolean(players.get(playerId)?.buttons[button]),

    onPlayerJoin: (callback) => subscribe(joinListeners, callback),
    onPlayerNameChange: (callback) => subscribe(nameChangeListeners, callback),
    onPlayerReconnect: (callback) => subscribe(reconnectListeners, callback),
    onPlayerLeave: (callback) => subscribe(leaveListeners, callback),
    onMainControllerChange: (callback) =>
      subscribe(mainControllerListeners, callback),
    onReturnToLauncher: (callback) =>
      subscribe(returnToLauncherListeners, callback),
    onMainControllerMessage: (callback) =>
      subscribe(mainControllerMessageListeners, callback),
    onJoinInfoChange: (callback) => {
      const unsubscribe = subscribe(joinInfoListeners, callback);
      if (
        !bridgeMode &&
        !launcherJoinInfoFetchStarted &&
        typeof fetch === "function"
      ) {
        launcherJoinInfoFetchStarted = true;
        void fetch("/api/launcher")
          .then((response) => (response.ok ? response.json() : null))
          .then((payload: { joinUrl?: string } | null) => {
            if (payload && typeof payload.joinUrl === "string") {
              dynamicJoinUrl = payload.joinUrl;
              notifyJoinInfoListeners();
            }
          })
          .catch(() => {});
      } else if (dynamicJoinUrl !== null || dynamicQrCodeUrl !== "/qr.svg") {
        callback({
          joinUrl: dynamicJoinUrl,
          qrCodeUrl: dynamicQrCodeUrl,
        });
      }
      return unsubscribe;
    },
    onProModeChange: (callback) => subscribe(proModeListeners, callback),
    onButtonDown: (callback) => subscribe(buttonDownListeners, callback),
    onMessage: (callback) => subscribe(messageListeners, callback),
    onLatencyResults: (callback) => subscribe(latencyListeners, callback),

    setSharedState: (state) => {
      hasSharedState = true;
      latestSharedState = state;
      const envelope: StateSyncEnvelope = {
        __cc: "state_sync",
        scope: "shared",
        state,
      };
      sendRaw({ kind: "broadcast", payload: envelope });
    },
    clearSharedState: () => {
      hasSharedState = false;
      latestSharedState = undefined;
    },
    setPlayerState: (playerId, state) => {
      latestPlayerStates.set(playerId, state);
      const envelope: StateSyncEnvelope = {
        __cc: "state_sync",
        scope: "player",
        state,
      };
      sendRaw({ kind: "send", playerId, payload: envelope });
    },
    clearPlayerState: (playerId) => {
      latestPlayerStates.delete(playerId);
    },

    send: (playerId, payload) => sendRaw({ kind: "send", playerId, payload }),
    broadcast: (payload) => sendRaw({ kind: "broadcast", payload }),
    pingControllers: () => sendRaw({ kind: "ping_controllers" }),
    setQueuePolicy: (policy) =>
      sendRaw({ kind: "set_queue_policy", policy }),
    returnToLauncher,
    returnToLobby: returnToLauncher,
  };
}
