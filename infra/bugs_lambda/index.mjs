import crypto from "node:crypto";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, PutCommand } from "@aws-sdk/lib-dynamodb";

const documentClient = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const BUGS_TABLE_NAME = process.env.BUGS_TABLE ?? "";
const WAITLIST_TABLE_NAME = process.env.WAITLIST_TABLE ?? "";
const BUG_WEBHOOK_URL = process.env.BUG_WEBHOOK_URL ?? "";
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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

export async function handler(event) {
  const method = (event.requestContext?.http?.method ?? "GET").toUpperCase();
  const rawPath = (event.rawPath ?? "/").replace(/\/+$/, "") || "/";

  if (method === "OPTIONS") {
    return { statusCode: 204, headers: CORS_HEADERS, body: "" };
  }

  if (method === "GET" && rawPath === "/health") {
    return jsonResponse(200, {
      status: "ok",
      service: "centerconsole-bugs-beta",
      beta: true,
    });
  }

  if (method !== "POST" || (rawPath !== "/bugs" && rawPath !== "/waitlist")) {
    return jsonResponse(404, { error: "Not found" });
  }

  let body;
  try {
    const raw = event.isBase64Encoded
      ? Buffer.from(event.body ?? "", "base64").toString("utf8")
      : (event.body ?? "");
    body = JSON.parse(raw);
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
          ? body.createdAtIso
          : new Date().toISOString(),
    };

    if (WAITLIST_TABLE_NAME) {
      await documentClient.send(
        new PutCommand({
          TableName: WAITLIST_TABLE_NAME,
          Item: record,
        })
      );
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
    diagnostics:
      body.diagnostics && typeof body.diagnostics === "object"
        ? body.diagnostics
        : undefined,
    createdAtIso:
      typeof body.createdAtIso === "string"
        ? body.createdAtIso
        : new Date().toISOString(),
  };

  if (BUGS_TABLE_NAME) {
    await documentClient.send(
      new PutCommand({
        TableName: BUGS_TABLE_NAME,
        Item: record,
      })
    );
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
    }).catch(() => {
      // Non-fatal: already persisted in DynamoDB
    });
  }

  return jsonResponse(201, { submitted: true, bugId: record.bugId });
}
