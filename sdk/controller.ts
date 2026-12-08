import type {
  Button,
  HostToPlayerMessage,
  PlayerToHostMessage,
  Stick,
} from "./protocol.js";
import { vibrate } from "./controller/haptics.js";
import { createInputThrottler } from "./controller/input_throttler.js";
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

function getOrCreatePlayerId(): string {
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

export interface ControllerClient<
  TControllerToConsoleMessage = unknown,
  TConsoleToControllerMessage = unknown,
> {
  readonly playerId: string;
  setName(name: string): void;
  promptName(): void;
  onNameChange(callback: (name: string | null) => void): () => void;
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
  const connectionListeners = new Set<(connected: boolean) => void>();
  const consoleListeners = new Set<(connected: boolean) => void>();

  const canUseFallbackTransport =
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
  let loadedGameId: string | null | undefined = isLauncherPage
    ? null
    : undefined;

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
      hostConnected,
      everHostConnected,
      consoleConnected,
    });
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
    }).catch(() => {
      // Ignore transient network errors
    });
  };

  const sendHostMessage = (message: PlayerToHostMessage): boolean => {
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

      case "game_message":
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

      case "reload":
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
        reconnectTimer = setTimeout(() => {
          reconnectTimer = null;
          connectEventStream();
        }, RECONNECT_DELAY_MILLISECONDS);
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

    activeSocket.addEventListener("close", () => {
      if (socket !== activeSocket) return;
      if (connectTimer !== null) {
        clearTimeout(connectTimer);
        connectTimer = null;
      }
      if (pongTimer !== null) {
        clearTimeout(pongTimer);
        pongTimer = null;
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

  connect();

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
      if (event.persisted) {
        triggerReload();
      }
    });
  }

  const subscribe = <T>(listeners: Set<T>, callback: T) => {
    listeners.add(callback);
    return () => listeners.delete(callback);
  };

  return {
    playerId,
    setName: (name) => submitName(name),
    promptName: () => nameOverlay.show(),
    onNameChange: (callback) => subscribe(nameListeners, callback),
    vibrate,
    setStick: (stick, x, y) => inputThrottler.setStick(stick, x, y),
    setButton: (button, down) => inputThrottler.setButton(button, down),
    send: (payload) => sendPayload(payload, true),
    onMessage: (callback) => subscribe(messageListeners, callback),
    onConnectionChange: (callback) => subscribe(connectionListeners, callback),
    onConsoleChange: (callback) => subscribe(consoleListeners, callback),
  };
}
