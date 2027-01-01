import type {
  Button,
  GameToShellBridgeMessage,
  HostToPlayerMessage,
  PlayerToHostMessage,
  ShellToGameBridgeMessage,
  StateSyncEnvelope,
  Stick,
} from "./protocol.js";
import {
  createControllerAudioManager,
  type ControllerAudio,
} from "./controller/audio.js";
import { vibrate } from "./controller/haptics.js";
import { createInputThrottler } from "./controller/input_throttler.js";
import { mountMainControllerMenuButton } from "./controller/main_menu_button.js";
import {
  createConnectionStatusBanner,
  createNamePromptOverlay,
} from "./controller/overlays.js";
import {
  MAXIMUM_PLAYER_NAME_LENGTH,
  readPreferFallbackTransport,
  readSavedPlayerId,
  readSavedPlayerName,
  writePreferFallbackTransport,
  writeSavedPlayerId,
  writeSavedPlayerName,
} from "./controller/storage.js";
import { keepScreenAwake } from "./controller/wake_lock.js";

const MAXIMUM_QUEUED_MESSAGES = 20;
const CONNECT_TIMEOUT_MILLISECONDS = 2_500;
const RECONNECT_DELAY_MILLISECONDS = 1_000;
const WEBSOCKET_RETRY_DELAY_MILLISECONDS = 600;
const WEBSOCKET_PONG_TIMEOUT_MILLISECONDS = 2_000;
const FALLBACK_PONG_TIMEOUT_MILLISECONDS = 2_500;
const RELOAD_HANDSHAKE_TIMEOUT_MILLISECONDS = 220;
const NORMAL_CLOSE_CODE = 1000;
const MODE_SWITCHED_CLOSE_CODE = 4001;
const MODE_SWITCHED_CLOSE_REASON = "mode_switched";
const MODE_SWITCHED_HTTP_STATUS = 409;

function getOrCreatePlayerId(): string {
  if (typeof document !== "undefined") {
    const bridgedPlayerId = document.documentElement?.dataset?.ccPlayerId?.trim();
    if (bridgedPlayerId) {
      return bridgedPlayerId.slice(0, 64);
    }
  }
  if (typeof location !== "undefined") {
    try {
      const simulatedPlayerId = new URLSearchParams(location.search).get(
        "simPlayer"
      );
      if (simulatedPlayerId && simulatedPlayerId.trim()) {
        return `sim_${simulatedPlayerId.trim().slice(0, 20)}`;
      }
    } catch {
      // ignore
    }
  }
  const existing = readSavedPlayerId();
  if (existing) return existing;
  const playerId = `p_${Math.random().toString(36).slice(2, 8)}`;
  writeSavedPlayerId(playerId);
  return playerId;
}

export interface ControllerClientOptions {
  websocketUrl?: string;
  /** Automatically show an SDK-managed name prompt overlay when the player has no name yet. Defaults to true. */
  promptName?: boolean;
  /** Automatically keep the phone screen awake after the first user gesture. Defaults to true. */
  keepAwake?: boolean;
  /** Automatically show a floating connection status banner on disconnect. Defaults to true. */
  showConnectionStatus?: boolean;
}

function isStateSyncEnvelope(payload: unknown): payload is StateSyncEnvelope {
  return (
    typeof payload === "object" &&
    payload !== null &&
    "__cc" in payload &&
    (payload as StateSyncEnvelope).__cc === "state_sync" &&
    ((payload as StateSyncEnvelope).scope === "shared" ||
      (payload as StateSyncEnvelope).scope === "player")
  );
}

export interface ControllerClient<
  TControllerToConsoleMessage = unknown,
  TConsoleToControllerMessage = unknown,
> {
  readonly playerId: string;
  readonly audio: ControllerAudio;
  setName(name: string): void;
  promptName(): void;
  onNameChange(callback: (name: string | null) => void): () => void;
  isMainController(): boolean;
  onMainControllerChange(
    callback: (isMainController: boolean) => void
  ): () => void;
  returnToLauncher(): void;
  selectLauncherGame(gameId: string): void;
  sendMainControllerMessage(payload: TControllerToConsoleMessage): void;
  mountMenuButton(
    onOpenMenu: () => void,
    options?: { label?: string }
  ): { setVisible: (visible: boolean) => void; destroy: () => void };
  getSharedState<T = unknown>(): T | undefined;
  getPlayerState<T = unknown>(): T | undefined;
  onSharedStateChange<T = unknown>(callback: (state: T) => void): () => void;
  onPlayerStateChange<T = unknown>(callback: (state: T) => void): () => void;
  vibrate(pattern: number | number[]): void;
  setStick(stick: Stick, x: number, y: number): void;
  setButton(button: Button, down: boolean): void;
  send(payload: TControllerToConsoleMessage): void;
  onMessage(
    callback: (payload: TConsoleToControllerMessage) => void
  ): () => void;
  onConnectionChange(callback: (connected: boolean) => void): () => void;
  onConsoleChange(callback: (connected: boolean) => void): () => void;
}

export function createControllerClient<
  TControllerToConsoleMessage = unknown,
  TConsoleToControllerMessage = unknown,
>(
  websocketUrlOrOptions?: string | ControllerClientOptions
): ControllerClient<TControllerToConsoleMessage, TConsoleToControllerMessage> {
  const options: ControllerClientOptions =
    typeof websocketUrlOrOptions === "string"
      ? { websocketUrl: websocketUrlOrOptions }
      : (websocketUrlOrOptions ?? {});
  const websocketUrl = options.websocketUrl;
  const shouldPromptName = options.promptName ?? true;
  const shouldKeepAwake = options.keepAwake ?? true;
  const shouldShowConnectionStatus = options.showConnectionStatus ?? true;

  const playerId = getOrCreatePlayerId();
  const url =
    websocketUrl ??
    `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws?role=player&id=${encodeURIComponent(playerId)}`;

  const messageListeners = new Set<
    (payload: TConsoleToControllerMessage) => void
  >();
  const nameListeners = new Set<(name: string | null) => void>();
  const mainControllerListeners = new Set<
    (isMainController: boolean) => void
  >();
  const sharedStateListeners = new Set<(state: unknown) => void>();
  const playerStateListeners = new Set<(state: unknown) => void>();
  const connectionListeners = new Set<(connected: boolean) => void>();
  const consoleListeners = new Set<(connected: boolean) => void>();

  const audio = createControllerAudioManager();
  let mainController = false;
  let latestSharedState: unknown = undefined;
  let latestPlayerState: unknown = undefined;

  const bridgeMode =
    !websocketUrl &&
    typeof window !== "undefined" &&
    window.parent !== null &&
    window.parent !== window &&
    (window.location.protocol === "about:" ||
      document.documentElement?.dataset?.ccBridge === "postmessage");

  const canUseFallbackTransport =
    !bridgeMode &&
    !websocketUrl &&
    typeof EventSource !== "undefined" &&
    typeof fetch !== "undefined";

  let socket: WebSocket | null = null;
  let eventSource: EventSource | null = null;
  let transportMode: "websocket" | "server-sent-events" =
    canUseFallbackTransport && readPreferFallbackTransport()
      ? "server-sent-events"
      : "websocket";
  let eventStreamOpen = false;
  let websocketEverOpened = false;
  let closed = false;
  let modeSwitched = false;
  let pendingReload = false;
  let pendingReloadGameId: string | null | undefined = undefined;
  let serverSupportsPing = false;
  let connectAttempt = 0;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let connectTimer: ReturnType<typeof setTimeout> | null = null;
  let pongTimer: ReturnType<typeof setTimeout> | null = null;

  const isLauncherPage =
    typeof document !== "undefined" &&
    document.documentElement?.dataset?.ccPage === "launcher";
  const urlGameParameter = (() => {
    if (typeof location === "undefined") return undefined;
    try {
      const value = new URL(location.href).searchParams.get("game");
      if (!value) return undefined;
      return value === "launcher" ? null : value;
    } catch {
      return undefined;
    }
  })();
  let loadedGameId: string | null | undefined = isLauncherPage
    ? null
    : urlGameParameter;

  let currentName: string | null = null;
  let desiredName: string | null = null;
  let hostConnected = false;
  let consoleConnected = true;
  let everHostConnected = false;

  keepScreenAwake({ autoAttach: shouldKeepAwake });

  const statusBanner = createConnectionStatusBanner(
    shouldShowConnectionStatus && !isLauncherPage
  );
  const syncStatusBanner = () => {
    statusBanner.update({
      hostConnected: modeSwitched ? true : hostConnected,
      everHostConnected: modeSwitched ? false : everHostConnected,
      consoleConnected: modeSwitched ? true : consoleConnected,
    });
  };

  const MODE_SWITCHED_OVERLAY_ID = "cc-mode-switched-overlay";
  const showModeSwitchedOverlay = () => {
    if (typeof document === "undefined") return;
    const existingOverlay = document.getElementById(MODE_SWITCHED_OVERLAY_ID);
    if (existingOverlay) return;

    const overlay = document.createElement("div");
    overlay.id = MODE_SWITCHED_OVERLAY_ID;
    Object.assign(overlay.style, {
      position: "fixed",
      inset: "0",
      zIndex: "99995",
      backgroundColor: "#f5efe2",
      backgroundImage: "radial-gradient(#ddd2bc 1.25px, transparent 1.25px)",
      backgroundSize: "20px 20px",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      padding: "20px",
      fontFamily:
        '"Avenir Next", ui-rounded, system-ui, -apple-system, sans-serif',
      color: "#18181b",
    });

    const card = document.createElement("div");
    Object.assign(card.style, {
      width: "100%",
      maxWidth: "380px",
      background: "#fffdf7",
      border: "3px solid #18181b",
      boxShadow: "6px 6px 0 #18181b",
      borderRadius: "20px",
      padding: "26px 22px",
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      gap: "12px",
      textAlign: "center",
    });

    const badge = document.createElement("div");
    badge.textContent = "Disconnected";
    Object.assign(badge.style, {
      padding: "6px 14px",
      borderRadius: "999px",
      background: "#ffcf56",
      border: "2.5px solid #18181b",
      boxShadow: "2.5px 2.5px 0 #18181b",
      fontWeight: "900",
      fontSize: "0.9rem",
    });

    const heading = document.createElement("h2");
    heading.textContent = "Host Switched Modes";
    Object.assign(heading.style, {
      fontSize: "1.5rem",
      fontWeight: "900",
      margin: "0",
    });

    const messageParagraph = document.createElement("p");
    messageParagraph.textContent =
      "The host switched connection modes. Please scan the new QR code on the TV to rejoin.";
    Object.assign(messageParagraph.style, {
      margin: "0",
      fontSize: "0.95rem",
      fontWeight: "700",
      color: "#57534e",
      lineHeight: "1.45",
    });

    card.append(badge, heading, messageParagraph);
    overlay.appendChild(card);

    const mountOverlay = () => {
      if (document.body && !document.getElementById(MODE_SWITCHED_OVERLAY_ID)) {
        document.body.appendChild(overlay);
      }
    };
    if (document.body) {
      mountOverlay();
    } else {
      document.addEventListener("DOMContentLoaded", mountOverlay, { once: true });
    }
  };

  const QUEUE_OVERLAY_ID = "cc-queue-status-overlay";
  const updateQueueStatusOverlay = (
    queued: boolean,
    position?: number,
    totalQueued?: number,
    maximumPlayers?: number
  ) => {
    if (typeof document === "undefined") return;
    const existingOverlay = document.getElementById(QUEUE_OVERLAY_ID);
    if (!queued) {
      existingOverlay?.remove();
      return;
    }

    const overlay = existingOverlay ?? document.createElement("div");
    overlay.id = QUEUE_OVERLAY_ID;
    Object.assign(overlay.style, {
      position: "fixed",
      inset: "0",
      zIndex: "99990",
      backgroundColor: "#f5efe2",
      backgroundImage: "radial-gradient(#ddd2bc 1.25px, transparent 1.25px)",
      backgroundSize: "20px 20px",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      padding: "20px",
      fontFamily:
        '"Avenir Next", ui-rounded, system-ui, -apple-system, sans-serif',
      color: "#18181b",
    });

    const queuePosition =
      typeof position === "number" && position > 0 ? position : 1;
    const capacityHint =
      typeof maximumPlayers === "number" && maximumPlayers > 0
        ? `This game fits up to ${maximumPlayers} players.`
        : "";
    const queueCountHint =
      typeof totalQueued === "number" && totalQueued > 1
        ? ` (${queuePosition} of ${totalQueued} waiting)`
        : "";

    overlay.innerHTML = "";
    const card = document.createElement("div");
    Object.assign(card.style, {
      width: "100%",
      maxWidth: "380px",
      background: "#fffdf7",
      border: "3px solid #18181b",
      boxShadow: "6px 6px 0 #18181b",
      borderRadius: "20px",
      padding: "26px 22px",
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      gap: "12px",
      textAlign: "center",
    });

    const badge = document.createElement("div");
    badge.textContent = `You're #${queuePosition} in line!`;
    Object.assign(badge.style, {
      padding: "6px 14px",
      borderRadius: "999px",
      background: "#ffcf56",
      border: "2.5px solid #18181b",
      boxShadow: "2.5px 2.5px 0 #18181b",
      fontWeight: "900",
      fontSize: "0.94rem",
    });

    const heading = document.createElement("h2");
    heading.textContent = "Game is Full";
    Object.assign(heading.style, {
      fontSize: "1.55rem",
      fontWeight: "900",
      margin: "0",
    });

    const messageParagraph = document.createElement("p");
    messageParagraph.textContent = `You'll join automatically when a spot opens or the next game starts.${queueCountHint}`;
    Object.assign(messageParagraph.style, {
      margin: "0",
      fontSize: "0.95rem",
      fontWeight: "700",
      color: "#57534e",
      lineHeight: "1.45",
    });

    card.append(badge, heading, messageParagraph);
    if (capacityHint) {
      const capacityParagraph = document.createElement("p");
      capacityParagraph.textContent = capacityHint;
      Object.assign(capacityParagraph.style, {
        margin: "0",
        fontSize: "0.82rem",
        fontWeight: "800",
        color: "#78716c",
      });
      card.append(capacityParagraph);
    }

    overlay.appendChild(card);
    if (!existingOverlay) {
      document.body.appendChild(overlay);
    }
  };

  const notifyConnectionChange = (connected: boolean) => {
    hostConnected = connected;
    if (connected) everHostConnected = true;
    syncStatusBanner();
    connectionListeners.forEach((callback) => callback(connected));
  };

  const postOverHttp = (message: PlayerToHostMessage) => {
    fetch("/api/player/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ playerId, message }),
      keepalive: true,
    })
      .then((response) => {
        if (response.status === MODE_SWITCHED_HTTP_STATUS) {
          handleModeSwitchedDisconnect();
        }
      })
      .catch(() => {
        // Ignore transient network errors
      });
  };

  const postToShell = (payload: GameToShellBridgeMessage) => {
    if (typeof window !== "undefined" && window.parent) {
      window.parent.postMessage(payload, "*");
    }
  };

  const sendHostMessage = (message: PlayerToHostMessage): boolean => {
    if (bridgeMode) {
      postToShell({ __ccBridge: true, channel: "controller", message });
      return true;
    }
    if (transportMode === "server-sent-events") {
      if (!eventStreamOpen) return false;
      postOverHttp(message);
      return true;
    }
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(message));
      return true;
    }
    return false;
  };

  const submitName = (rawName: string) => {
    const trimmed = rawName.trim().slice(0, MAXIMUM_PLAYER_NAME_LENGTH);
    if (!trimmed) return;
    desiredName = trimmed;
    writeSavedPlayerName(trimmed);
    nameOverlay.hide();
    sendHostMessage({ kind: "set_name", name: trimmed });
  };

  const nameOverlay = createNamePromptOverlay({
    enabled: shouldPromptName && !isLauncherPage,
    getDefaultName: () => currentName ?? readSavedPlayerName(),
    onSubmit: submitName,
  });

  const pendingMessages: unknown[] = [];

  const sendPayload = (payload: unknown, queueIfClosed = false) => {
    if (sendHostMessage({ kind: "game_message", payload })) return;
    if (queueIfClosed) {
      if (pendingMessages.length >= MAXIMUM_QUEUED_MESSAGES) {
        pendingMessages.shift();
      }
      pendingMessages.push(payload);
    }
  };

  const inputThrottler = createInputThrottler((input) => sendPayload(input));

  const clearTimers = () => {
    if (reconnectTimer !== null) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (connectTimer !== null) {
      clearTimeout(connectTimer);
      connectTimer = null;
    }
    if (pongTimer !== null) {
      clearTimeout(pongTimer);
      pongTimer = null;
    }
  };

  const handleModeSwitchedDisconnect = () => {
    if (modeSwitched) return;
    modeSwitched = true;
    closed = true;
    clearTimers();

    if (socket) {
      const activeSocket = socket;
      socket = null;
      try {
        activeSocket.close();
      } catch {
        // ignore
      }
    }
    if (eventSource) {
      const activeEventSource = eventSource;
      eventSource = null;
      eventStreamOpen = false;
      try {
        activeEventSource.close();
      } catch {
        // ignore
      }
    }

    nameOverlay.hide();
    updateQueueStatusOverlay(false);
    notifyConnectionChange(false);
    showModeSwitchedOverlay();
  };

  const navigateFresh = (targetGameId?: string | null) => {
    if (typeof location === "undefined") return;
    try {
      const nextUrl = new URL(location.href);
      nextUrl.searchParams.set("game", targetGameId ?? "launcher");
      nextUrl.searchParams.set("reload", String(Date.now()));
      location.replace(nextUrl.toString());
    } catch {
      location.reload();
    }
  };

  const flushPendingMessages = () => {
    if (desiredName && desiredName !== currentName) {
      sendHostMessage({ kind: "set_name", name: desiredName });
    }
    while (pendingMessages.length > 0) {
      const nextPayload = pendingMessages[0];
      if (!sendHostMessage({ kind: "game_message", payload: nextPayload })) {
        break;
      }
      pendingMessages.shift();
    }
  };

  const triggerReload = (targetGameId?: string | null) => {
    pendingReload = true;
    pendingReloadGameId = targetGameId;
    closed = true;
    clearTimers();

    if (eventSource) {
      eventStreamOpen = false;
      try {
        eventSource.close();
      } catch {
        // ignore
      }
      eventSource = null;
      navigateFresh(targetGameId);
      return;
    }

    // Let iOS Safari complete a clean RFC 6455 close handshake before navigating
    let navigated = false;
    const finishNavigate = () => {
      if (navigated) return;
      navigated = true;
      navigateFresh(targetGameId);
    };

    if (
      socket &&
      (socket.readyState === WebSocket.OPEN ||
        socket.readyState === WebSocket.CONNECTING)
    ) {
      const closingSocket = socket;
      closingSocket.addEventListener("close", finishNavigate, { once: true });
      try {
        closingSocket.close(NORMAL_CLOSE_CODE, "game_switch");
      } catch {
        finishNavigate();
        return;
      }
      setTimeout(finishNavigate, RELOAD_HANDSHAKE_TIMEOUT_MILLISECONDS);
    } else {
      finishNavigate();
    }
  };

  const checkGameContext = (serverGameId: string | null) => {
    if (bridgeMode) return;
    if (loadedGameId === undefined) {
      // A game controller page opened while the server is back on the Launcher
      if (serverGameId === null) {
        triggerReload(null);
        return;
      }
      loadedGameId = serverGameId;
      return;
    }
    if (loadedGameId !== serverGameId) {
      triggerReload(serverGameId);
    }
  };

  const handleIncomingMessage = (message: HostToPlayerMessage) => {
    switch (message.kind) {
      case "player_profile":
        if (message.name) {
          const changed = currentName !== message.name;
          currentName = message.name;
          desiredName = message.name;
          writeSavedPlayerName(message.name);
          nameOverlay.hide();
          if (changed) {
            nameListeners.forEach((callback) => callback(currentName));
          }
        } else if (desiredName) {
          sendHostMessage({ kind: "set_name", name: desiredName });
        } else {
          currentName = null;
          nameListeners.forEach((callback) => callback(null));
          nameOverlay.show();
        }
        return;

      case "main_controller": {
        const nextMainController = Boolean(message.isMainController);
        if (nextMainController !== mainController) {
          mainController = nextMainController;
          mainControllerListeners.forEach((callback) =>
            callback(mainController)
          );
        }
        return;
      }

      case "queue_status":
        updateQueueStatusOverlay(
          Boolean(message.queued),
          message.position,
          message.totalQueued,
          message.maximumPlayers
        );
        return;

      case "game_message":
        if (isStateSyncEnvelope(message.payload)) {
          if (message.payload.scope === "shared") {
            latestSharedState = message.payload.state;
            sharedStateListeners.forEach((callback) =>
              callback(latestSharedState)
            );
          } else {
            latestPlayerState = message.payload.state;
            playerStateListeners.forEach((callback) =>
              callback(latestPlayerState)
            );
          }
          return;
        }
        messageListeners.forEach((callback) =>
          callback(message.payload as TConsoleToControllerMessage)
        );
        return;

      case "console_status":
        consoleConnected = message.connected;
        syncStatusBanner();
        consoleListeners.forEach((callback) => callback(message.connected));
        return;

      case "game_context":
        serverSupportsPing = true;
        checkGameContext(message.activeGameId);
        return;

      case "pong":
        serverSupportsPing = true;
        if (pongTimer !== null) {
          clearTimeout(pongTimer);
          pongTimer = null;
        }
        checkGameContext(message.activeGameId);
        return;

      case "latency_ping":
        sendHostMessage({
          kind: "latency_pong",
          pingId: message.pingId,
          sentAtMilliseconds: message.sentAtMilliseconds,
        });
        return;

      case "reload":
        if (bridgeMode) return;
        triggerReload(message.activeGameId);
        return;

      default: {
        const unhandledMessage: never = message;
        void unhandledMessage;
      }
    }
  };

  const connectEventStream = () => {
    if (closed || !canUseFallbackTransport) return;
    clearTimers();

    if (socket) {
      const oldSocket = socket;
      socket = null;
      try {
        oldSocket.close();
      } catch {
        // ignore
      }
    }
    if (eventSource) {
      try {
        eventSource.close();
      } catch {
        // ignore
      }
      eventSource = null;
    }

    transportMode = "server-sent-events";
    eventStreamOpen = false;
    writePreferFallbackTransport();

    connectAttempt += 1;
    const streamUrl = `/sse?id=${encodeURIComponent(playerId)}&attempt=${Date.now()}_${connectAttempt}`;
    const activeEventSource = new EventSource(streamUrl);
    eventSource = activeEventSource;

    activeEventSource.addEventListener("open", () => {
      if (eventSource !== activeEventSource) return;
      eventStreamOpen = true;
      inputThrottler.reset();
      flushPendingMessages();
      notifyConnectionChange(true);
    });

    activeEventSource.addEventListener("message", (event) => {
      if (eventSource !== activeEventSource) return;
      let message: HostToPlayerMessage;
      try {
        message = JSON.parse(String(event.data));
      } catch {
        return;
      }
      handleIncomingMessage(message);
    });

    activeEventSource.addEventListener("error", () => {
      if (eventSource !== activeEventSource) return;
      eventStreamOpen = false;
      notifyConnectionChange(false);
      if (
        activeEventSource.readyState === EventSource.CLOSED &&
        !closed &&
        reconnectTimer === null
      ) {
        const scheduleEventStreamReconnect = () => {
          if (closed || reconnectTimer !== null) return;
          reconnectTimer = setTimeout(() => {
            reconnectTimer = null;
            connectEventStream();
          }, RECONNECT_DELAY_MILLISECONDS);
        };
        fetch("/api/player/send", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ playerId, message: { kind: "ping" } }),
        })
          .then((response) => {
            if (response.status === MODE_SWITCHED_HTTP_STATUS) {
              handleModeSwitchedDisconnect();
              return;
            }
            scheduleEventStreamReconnect();
          })
          .catch(() => {
            scheduleEventStreamReconnect();
          });
      }
    });
  };

  const connect = () => {
    if (closed) return;
    if (transportMode === "server-sent-events" && canUseFallbackTransport) {
      connectEventStream();
      return;
    }
    clearTimers();

    connectAttempt += 1;
    const separator = url.includes("?") ? "&" : "?";
    const attemptUrl = `${url}${separator}attempt=${Date.now()}_${connectAttempt}`;

    const activeSocket = new WebSocket(attemptUrl);
    socket = activeSocket;

    // If WebSocket hangs in CONNECTING (e.g. iOS Safari Private / wedged ws://),
    // automatically switch to HTTP SSE + POST so the phone joins seamlessly!
    connectTimer = setTimeout(() => {
      connectTimer = null;
      if (
        socket === activeSocket &&
        activeSocket.readyState === WebSocket.CONNECTING
      ) {
        if (canUseFallbackTransport) {
          connectEventStream();
          return;
        }
        try {
          activeSocket.close();
        } catch {
          // ignore
        }
        if (!closed) {
          reconnectTimer = setTimeout(() => {
            reconnectTimer = null;
            connect();
          }, WEBSOCKET_RETRY_DELAY_MILLISECONDS);
        }
      }
    }, CONNECT_TIMEOUT_MILLISECONDS);

    activeSocket.addEventListener("open", () => {
      if (socket !== activeSocket) return;
      websocketEverOpened = true;
      if (connectTimer !== null) {
        clearTimeout(connectTimer);
        connectTimer = null;
      }
      inputThrottler.reset();
      flushPendingMessages();
      notifyConnectionChange(true);
    });

    activeSocket.addEventListener("message", (event) => {
      if (socket !== activeSocket) return;
      let message: HostToPlayerMessage;
      try {
        message = JSON.parse(String(event.data));
      } catch {
        return;
      }
      handleIncomingMessage(message);
    });

    activeSocket.addEventListener("close", (event) => {
      if (socket !== activeSocket) return;
      if (connectTimer !== null) {
        clearTimeout(connectTimer);
        connectTimer = null;
      }
      if (pongTimer !== null) {
        clearTimeout(pongTimer);
        pongTimer = null;
      }
      if (
        event.code === MODE_SWITCHED_CLOSE_CODE ||
        event.reason === MODE_SWITCHED_CLOSE_REASON
      ) {
        handleModeSwitchedDisconnect();
        return;
      }
      // If WebSocket failed immediately before ever opening, fall back to SSE right away!
      if (!websocketEverOpened && !closed && canUseFallbackTransport) {
        connectEventStream();
        return;
      }
      notifyConnectionChange(false);
      if (!closed && reconnectTimer === null) {
        reconnectTimer = setTimeout(() => {
          reconnectTimer = null;
          connect();
        }, RECONNECT_DELAY_MILLISECONDS);
      }
    });
  };

  if (bridgeMode) {
    window.addEventListener("message", (event) => {
      const data = event.data as ShellToGameBridgeMessage | undefined;
      if (!data || data.__ccBridge !== true) return;
      if (data.channel === "controller") {
        handleIncomingMessage(data.message);
      } else if (data.channel === "connection") {
        notifyConnectionChange(data.connected);
      }
    });
    notifyConnectionChange(true);
    postToShell({ __ccBridge: true, channel: "action", action: "ready" });
  } else {
    connect();
  }

  const handleWake = () => {
    if (pendingReload) {
      navigateFresh(pendingReloadGameId);
      return;
    }
    if (closed) return;
    if (transportMode === "server-sent-events") {
      if (!eventSource || eventSource.readyState === EventSource.CLOSED) {
        connectEventStream();
      } else if (eventStreamOpen && serverSupportsPing && pongTimer === null) {
        postOverHttp({ kind: "ping" });
        pongTimer = setTimeout(() => {
          pongTimer = null;
          connectEventStream();
        }, FALLBACK_PONG_TIMEOUT_MILLISECONDS);
      }
      return;
    }
    if (bridgeMode) return;
    if (
      !socket ||
      socket.readyState === WebSocket.CLOSED ||
      socket.readyState === WebSocket.CLOSING
    ) {
      connect();
      return;
    }
    if (
      serverSupportsPing &&
      socket.readyState === WebSocket.OPEN &&
      pongTimer === null
    ) {
      const checkedSocket = socket;
      try {
        const pingMessage: PlayerToHostMessage = { kind: "ping" };
        checkedSocket.send(JSON.stringify(pingMessage));
      } catch {
        checkedSocket.close();
        return;
      }
      pongTimer = setTimeout(() => {
        pongTimer = null;
        if (socket === checkedSocket) {
          checkedSocket.close();
        }
      }, WEBSOCKET_PONG_TIMEOUT_MILLISECONDS);
    }
  };

  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        handleWake();
      }
    });
  }
  if (typeof window !== "undefined") {
    window.addEventListener("pageshow", (event) => {
      if (bridgeMode) return;
      if (event.persisted) {
        triggerReload();
      }
    });
  }

  // Periodic lightweight context check so phones that missed a one-shot reload
  // broadcast (e.g. during a brief Wi-Fi blip or reconnect) still switch games.
  if (!bridgeMode && typeof setInterval !== "undefined") {
    setInterval(() => {
      if (closed || pendingReload) return;
      if (
        typeof document !== "undefined" &&
        document.visibilityState !== "visible"
      ) {
        return;
      }
      handleWake();
    }, 4_000);
  }

  const subscribe = <T>(listeners: Set<T>, callback: T) => {
    listeners.add(callback);
    return () => listeners.delete(callback);
  };

  const controllerApi: ControllerClient<
    TControllerToConsoleMessage,
    TConsoleToControllerMessage
  > = {
    playerId,
    audio,
    setName: (name) => submitName(name),
    promptName: () => nameOverlay.show(),
    onNameChange: (callback) => subscribe(nameListeners, callback),
    isMainController: () => mainController,
    onMainControllerChange: (callback) =>
      subscribe(mainControllerListeners, callback),
    returnToLauncher: () => {
      if (!mainController) return;
      sendHostMessage({ kind: "return_to_launcher" });
      if (bridgeMode) {
        postToShell({
          __ccBridge: true,
          channel: "action",
          action: "return_to_lobby",
        });
      }
    },
    selectLauncherGame: (gameId) => {
      if (!mainController || !gameId) return;
      sendHostMessage({ kind: "launcher_select_game", gameId });
    },
    sendMainControllerMessage: (payload) => {
      if (!mainController) return;
      sendHostMessage({ kind: "main_controller_message", payload });
    },
    mountMenuButton: (onOpenMenu, buttonOptions) =>
      mountMainControllerMenuButton({
        controller: controllerApi,
        onOpenMenu,
        label: buttonOptions?.label,
      }),
    getSharedState: <T = unknown>() => latestSharedState as T | undefined,
    getPlayerState: <T = unknown>() => latestPlayerState as T | undefined,
    onSharedStateChange: <T = unknown>(callback: (state: T) => void) =>
      subscribe(
        sharedStateListeners,
        callback as (state: unknown) => void
      ),
    onPlayerStateChange: <T = unknown>(callback: (state: T) => void) =>
      subscribe(
        playerStateListeners,
        callback as (state: unknown) => void
      ),
    vibrate,
    setStick: (stick, x, y) => inputThrottler.setStick(stick, x, y),
    setButton: (button, down) => inputThrottler.setButton(button, down),
    send: (payload) => sendPayload(payload, true),
    onMessage: (callback) => subscribe(messageListeners, callback),
    onConnectionChange: (callback) => subscribe(connectionListeners, callback),
    onConsoleChange: (callback) => subscribe(consoleListeners, callback),
  };

  return controllerApi;
}
