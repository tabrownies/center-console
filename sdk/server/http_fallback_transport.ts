import type { Request, Response } from "express";
import type { PlayerToHostMessage } from "../protocol.js";
import {
  MODE_SWITCHED_CLOSE_REASON,
  type ClientConnection,
  type SessionHub,
} from "./session_hub.js";

const KEEP_ALIVE_INTERVAL_MILLISECONDS = 15_000;
const MODE_SWITCHED_HTTP_STATUS = 409;

export interface HttpFallbackTransportOptions {
  allowPlayerConnections?: () => boolean;
}

/**
 * Wrap an open HTTP response as a `ClientConnection` using Server-Sent Events (SSE).
 * This is the server → phone half of the HTTP fallback transport used when plain-HTTP
 * WebSockets stall or fail on mobile browsers; phone → server uses `POST /api/player/send`.
 */
function createServerSentEventsConnection(
  response: Response
): ClientConnection {
  return {
    // True while the long-lived HTTP response stream has neither finished nor been torn down
    isOpen: () => !response.writableEnded && !response.destroyed,
    // Each SSE event is framed as `data: <json>\n\n` so the browser's EventSource dispatches a message
    sendRaw: (serialized) => {
      if (!response.writableEnded && !response.destroyed) {
        response.write(`data: ${serialized}\n\n`);
      }
    },
    // End the HTTP response stream (e.g., when a newer connection replaces this player's session)
    close: () => {
      if (!response.writableEnded) {
        response.end();
      }
    },
  };
}

/** Open a long-lived Server-Sent Events stream (`GET /sse`) for a player controller. */
export function handlePlayerEventStream(
  request: Request,
  response: Response,
  hub: SessionHub,
  options?: HttpFallbackTransportOptions
): void {
  if (options?.allowPlayerConnections && !options.allowPlayerConnections()) {
    response.status(MODE_SWITCHED_HTTP_STATUS).json({
      error: MODE_SWITCHED_CLOSE_REASON,
    });
    return;
  }

  const playerId = request.query.id;
  if (typeof playerId !== "string" || playerId.length === 0) {
    response.status(400).send("Missing player id");
    return;
  }

  response.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-store, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  response.write(": connected\n\n");

  const connection = createServerSentEventsConnection(response);
  // set an interval to keep the connection alive
  const keepAliveInterval = setInterval(() => {
    if (connection.isOpen()) {
      response.write(": ping\n\n");
    } else {
      clearInterval(keepAliveInterval);
    }
  }, KEEP_ALIVE_INTERVAL_MILLISECONDS);
  keepAliveInterval.unref();

  hub.connectPlayer(playerId, connection);

  request.on("close", () => {
    clearInterval(keepAliveInterval);
    hub.disconnectPlayer(playerId, connection);
  });
}

/** Handle an inbound controller message sent over HTTP (`POST /api/player/send`). */
export function handlePlayerPostMessage(
  request: Request,
  response: Response,
  hub: SessionHub,
  options?: HttpFallbackTransportOptions
): void {
  if (options?.allowPlayerConnections && !options.allowPlayerConnections()) {
    response.status(MODE_SWITCHED_HTTP_STATUS).json({
      error: MODE_SWITCHED_CLOSE_REASON,
    });
    return;
  }

  const body = (request.body ?? {}) as {
    playerId?: unknown;
    message?: PlayerToHostMessage;
  };
  if (
    typeof body.playerId === "string" &&
    body.playerId &&
    body.message &&
    typeof body.message === "object"
  ) {
    hub.handlePlayerMessage(body.playerId, body.message);
  }
  response.json({ ok: true });
}
