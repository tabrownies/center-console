import crypto from "node:crypto";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, PutCommand } from "@aws-sdk/lib-dynamodb";

const documentClient = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const BUGS_TABLE_NAME = process.env.BUGS_TABLE ?? "";
const WAITLIST_TABLE_NAME = process.env.WAITLIST_TABLE ?? "";
const BUG_WEBHOOK_URL = process.env.BUG_WEBHOOK_URL ?? "";
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAXIMUM_REQUEST_BODY_BYTES = 32_768;
const WEBHOOK_TIMEOUT_MILLISECONDS = 4_000;
const MAXIMUM_DIAGNOSTIC_ERRORS = 20;
const MAXIMUM_DIAGNOSTIC_ERROR_LENGTH = 300;

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Content-Type": "application/json",
};

function jsonResponse(statusCode, body) {
  return {
    statusCode,
    headers: CORS_HEADERS,
    body: JSON.stringify(body),
  };
}

function sanitizeOptionalString(value, maximumLength) {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, maximumLength);
}

function sanitizeDiagnostics(rawDiagnostics) {
  if (
    !rawDiagnostics ||
    typeof rawDiagnostics !== "object" ||
    Array.isArray(rawDiagnostics)
  ) {
    return undefined;
  }

  const sanitized = {};
  const appVersion = sanitizeOptionalString(rawDiagnostics.appVersion, 64);
  if (appVersion !== undefined) sanitized.appVersion = appVersion;

  const gameVersion = sanitizeOptionalString(rawDiagnostics.gameVersion, 64);
  if (gameVersion !== undefined) sanitized.gameVersion = gameVersion;

  const userAgent = sanitizeOptionalString(rawDiagnostics.userAgent, 300);
  if (userAgent !== undefined) sanitized.userAgent = userAgent;

  const viewport = sanitizeOptionalString(rawDiagnostics.viewport, 32);
  if (viewport !== undefined) sanitized.viewport = viewport;

  const mode = sanitizeOptionalString(rawDiagnostics.mode, 32);
  if (mode !== undefined) sanitized.mode = mode;

  if (Array.isArray(rawDiagnostics.recentErrors)) {
    const recentErrors = rawDiagnostics.recentErrors
      .filter((entry) => typeof entry === "string" && entry.trim().length > 0)
      .slice(0, MAXIMUM_DIAGNOSTIC_ERRORS)
      .map((entry) => entry.slice(0, MAXIMUM_DIAGNOSTIC_ERROR_LENGTH));
    if (recentErrors.length > 0) {
      sanitized.recentErrors = recentErrors;
    }
  }

  return Object.keys(sanitized).length > 0 ? sanitized : undefined;
}

export async function handler(event) {
  try {
    const method = (event.requestContext?.http?.method ?? "GET").toUpperCase();
    const rawPath = (event.rawPath ?? "/").replace(/\/+$/, "") || "/";

    if (method === "OPTIONS") {
      return { statusCode: 204, headers: CORS_HEADERS, body: "" };
    }

    if (method === "GET" && rawPath === "/health") {
      return jsonResponse(200, {
        status: "ok",
        service: "centerconsole-beta-api",
        beta: true,
      });
    }

    if (method !== "POST" || (rawPath !== "/bugs" && rawPath !== "/waitlist")) {
      return jsonResponse(404, { error: "Not found" });
    }

    const rawBuffer = event.isBase64Encoded
      ? Buffer.from(event.body ?? "", "base64")
      : Buffer.from(event.body ?? "", "utf8");
    if (rawBuffer.byteLength > MAXIMUM_REQUEST_BODY_BYTES) {
      return jsonResponse(413, { error: "Request body too large" });
    }

    let body;
    try {
      body = JSON.parse(rawBuffer.toString("utf8"));
    } catch {
      return jsonResponse(400, { error: "Invalid JSON body" });
    }

    if (rawPath === "/waitlist") {
      const email =
        typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
      if (!email || email.length > 254 || !EMAIL_PATTERN.test(email)) {
        return jsonResponse(400, { error: "Valid email address is required" });
      }

      const record = {
        email,
        source:
          typeof body.source === "string" && body.source.trim()
            ? body.source.trim().slice(0, 64)
            : "web_beta",
        createdAtIso:
          typeof body.createdAtIso === "string"
            ? body.createdAtIso.slice(0, 64)
            : new Date().toISOString(),
      };

      if (WAITLIST_TABLE_NAME) {
        try {
          await documentClient.send(
            new PutCommand({
              TableName: WAITLIST_TABLE_NAME,
              Item: record,
              ConditionExpression: "attribute_not_exists(email)",
            })
          );
        } catch (error) {
          if (error?.name === "ConditionalCheckFailedException") {
            return jsonResponse(200, {
              joined: true,
              alreadyJoined: true,
              email: record.email,
            });
          }
          console.error("Failed to persist waitlist record:", error);
          return jsonResponse(500, { error: "Internal server error" });
        }
      }

      return jsonResponse(201, { joined: true, email: record.email });
    }

    if (!body || typeof body.description !== "string" || !body.description.trim()) {
      return jsonResponse(400, { error: "Bug description is required" });
    }

    const role =
      body.role === "console" ||
      body.role === "controller" ||
      body.role === "main_controller"
        ? body.role
        : "console";

    const record = {
      bugId: `bug_${crypto.randomUUID()}`,
      targetType: body.targetType === "platform" ? "platform" : "game",
      gameId: typeof body.gameId === "string" ? body.gameId.slice(0, 80) : null,
      gameName:
        typeof body.gameName === "string" ? body.gameName.slice(0, 120) : null,
      section:
        typeof body.section === "string" ? body.section.slice(0, 120) : null,
      role,
      title: (
        (typeof body.title === "string" && body.title.trim()) ||
        body.description.trim()
      ).slice(0, 140),
      description: body.description.trim().slice(0, 4000),
      diagnostics: sanitizeDiagnostics(body.diagnostics),
      createdAtIso:
        typeof body.createdAtIso === "string"
          ? body.createdAtIso.slice(0, 64)
          : new Date().toISOString(),
    };

    if (BUGS_TABLE_NAME) {
      try {
        await documentClient.send(
          new PutCommand({
            TableName: BUGS_TABLE_NAME,
            Item: record,
          })
        );
      } catch (error) {
        console.error("Failed to persist bug report:", error);
        return jsonResponse(500, { error: "Internal server error" });
      }
    }

    if (BUG_WEBHOOK_URL) {
      const targetSummary =
        record.targetType === "platform"
          ? `Platform (${record.section ?? "Whole Platform"})`
          : `Game: ${record.gameName ?? record.gameId ?? "Unknown"}`;
      const message = `**[Center Console Beta Bug]** ${record.title}\n- **Target:** ${targetSummary}\n- **Role:** ${record.role}\n- **Bug ID:** ${record.bugId}\n- **Details:** ${record.description}`;
      await fetch(BUG_WEBHOOK_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: message, text: message }),
        signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MILLISECONDS),
      }).catch(() => {
        // Non-fatal: already persisted in DynamoDB
      });
    }

    return jsonResponse(201, { submitted: true, bugId: record.bugId });
  } catch (error) {
    console.error("Unhandled beta API error:", error);
    return jsonResponse(500, { error: "Internal server error" });
  }
}
