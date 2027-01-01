import type http from "node:http";
import { WebSocketServer, WebSocket } from "ws";
import type {
  ConsoleToHostMessage,
  PlayerToHostMessage,
} from "../protocol.js";
import {
  MODE_SWITCHED_CLOSE_CODE,
  MODE_SWITCHED_CLOSE_REASON,
  type ClientConnection,
  type SessionHub,
} from "./session_hub.js";

const HEARTBEAT_INTERVAL_MILLISECONDS = 15_000;
const POLICY_VIOLATION_CLOSE_CODE = 1008;

export interface WebSocketTransportOptions {
  allowPlayerConnections?: () => boolean;
}

function parseJsonMessage<T>(rawData: unknown): T | null {
  try {
    return JSON.parse(String(rawData)) as T;
  } catch {
    return null;
  }
}

function createWebSocketConnection(socket: WebSocket): ClientConnection {
  return {
    isOpen: () => socket.readyState === WebSocket.OPEN,
    sendRaw: (serialized) => {
      if (socket.readyState === WebSocket.OPEN) {
        socket.send(serialized);
      }
    },
    close: (code?: number, reason?: string) => {
      try {
        if (code !== undefined) {
          socket.close(code, reason);
        } else {
          socket.close();
        }
      } catch {
        // ignore
      }
    },
  };
}

/**
 * Attach the `/ws` WebSocket server + zombie-socket heartbeat, adapting sockets into `SessionHub`.
 */
export function attachWebSocketTransport(
  server: http.Server,
  hub: SessionHub,
  options?: WebSocketTransportOptions
): WebSocketServer {
  const websocketServer = new WebSocketServer({ server, path: "/ws" });
  const aliveSockets = new WeakMap<WebSocket, boolean>();

  // Detect and prune half-open ("zombie") mobile WebSockets periodically
  const heartbeatInterval = setInterval(() => {
    for (const client of websocketServer.clients) {
      if (aliveSockets.get(client) === false) {
        client.terminate();
        continue;
      }
      aliveSockets.set(client, false);
      try {
        client.ping();
      } catch {
        client.terminate();
      }
    }
  }, HEARTBEAT_INTERVAL_MILLISECONDS);
  heartbeatInterval.unref();

  websocketServer.on("close", () => {
    clearInterval(heartbeatInterval);
  });

  websocketServer.on("connection", (socket, request) => {
    aliveSockets.set(socket, true);
    socket.on("pong", () => {
      aliveSockets.set(socket, true);
    });

    const url = new URL(request.url ?? "/", `http://${request.headers.host}`);
    const role = url.searchParams.get("role");

    if (role === "console") {
      const connection = createWebSocketConnection(socket);
      hub.connectConsole(connection);

      socket.on("message", (rawData) => {
        aliveSockets.set(socket, true);
        const message = parseJsonMessage<ConsoleToHostMessage>(rawData);
        if (message) {
          hub.handleConsoleMessage(message);
        }
      });

      socket.on("close", () => {
        hub.disconnectConsole(connection);
      });
      return;
    }

    if (role === "player") {
      if (options?.allowPlayerConnections && !options.allowPlayerConnections()) {
        socket.close(MODE_SWITCHED_CLOSE_CODE, MODE_SWITCHED_CLOSE_REASON);
        return;
      }
      const playerId = url.searchParams.get("id");
      if (!playerId) {
        socket.close(POLICY_VIOLATION_CLOSE_CODE, "Missing player id");
        return;
      }
      const connection = createWebSocketConnection(socket);

      hub.connectPlayer(playerId, connection);

      socket.on("message", (rawData) => {
        aliveSockets.set(socket, true);
        const message = parseJsonMessage<PlayerToHostMessage>(rawData);
        if (message) {
          hub.handlePlayerMessage(playerId, message, connection);
        }
      });

      socket.on("close", () => {
        hub.disconnectPlayer(playerId, connection);
      });
      return;
    }

    socket.close(POLICY_VIOLATION_CLOSE_CODE, "Missing or invalid role");
  });

  return websocketServer;
}
