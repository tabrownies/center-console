import crypto from "node:crypto";
import {
  buildDesktopLoopbackCallbackUrl,
  isProActiveForUser,
  isValidDesktopOAuthNonce,
} from "./auth.mjs";
import { signJwt, verifyJwt } from "./jwt.mjs";
import {
  createBillingPortalSession,
  createProCheckoutSession,
  verifyStripeWebhookSignature,
} from "./stripe.mjs";

let cachedDynamoDbPromise = null;
function getDynamoDb() {
  if (!cachedDynamoDbPromise) {
    cachedDynamoDbPromise = Promise.all([
      import("@aws-sdk/client-dynamodb"),
      import("@aws-sdk/lib-dynamodb"),
    ])
      .then(([{ DynamoDBClient }, libDynamoDb]) => ({
        documentClient: libDynamoDb.DynamoDBDocumentClient.from(
          new DynamoDBClient({})
        ),
        GetCommand: libDynamoDb.GetCommand,
        PutCommand: libDynamoDb.PutCommand,
        QueryCommand: libDynamoDb.QueryCommand,
        UpdateCommand: libDynamoDb.UpdateCommand,
      }))
      .catch((error) => {
        cachedDynamoDbPromise = null;
        throw error;
      });
  }
  return cachedDynamoDbPromise;
}
const BUGS_TABLE_NAME = process.env.BUGS_TABLE ?? "";
const WAITLIST_TABLE_NAME = process.env.WAITLIST_TABLE ?? "";
const USERS_TABLE_NAME = process.env.USERS_TABLE ?? "";

// Preload DynamoDB SDK during Lambda's CPU-boosted INIT phase when tables are configured,
// while keeping local dev/tests dependency-free when table env vars are unset.
if (USERS_TABLE_NAME || BUGS_TABLE_NAME || WAITLIST_TABLE_NAME) {
  await getDynamoDb();
}
const BUG_WEBHOOK_URL = process.env.BUG_WEBHOOK_URL ?? "";
const API_BASE_URL = (
  process.env.API_BASE_URL ?? "https://api.centerconsole.games"
).replace(/\/+$/, "");
const WEB_APP_BASE_URL = (
  process.env.WEB_APP_BASE_URL ?? "https://centerconsole.games"
).replace(/\/+$/, "");
const RELAY_JWT_SECRET = (process.env.RELAY_JWT_SECRET ?? "").trim();
const GOOGLE_CLIENT_ID = (process.env.GOOGLE_CLIENT_ID ?? "").trim();
const GOOGLE_CLIENT_SECRET = (process.env.GOOGLE_CLIENT_SECRET ?? "").trim();
const STRIPE_SECRET_KEY = (process.env.STRIPE_SECRET_KEY ?? "").trim();
const STRIPE_WEBHOOK_SECRET = (process.env.STRIPE_WEBHOOK_SECRET ?? "").trim();
const STRIPE_PRO_PRICE_ID = (process.env.STRIPE_PRO_PRICE_ID ?? "").trim();

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAXIMUM_REQUEST_BODY_BYTES = 65_536;
const WEBHOOK_TIMEOUT_MILLISECONDS = 4_000;
const GOOGLE_OAUTH_TIMEOUT_MILLISECONDS = 8_000;
const MAXIMUM_DIAGNOSTIC_ERRORS = 20;
const MAXIMUM_DIAGNOSTIC_ERROR_LENGTH = 300;
const OAUTH_STATE_TTL_SECONDS = 600;
const SESSION_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60;

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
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

function redirectResponse(location) {
  return {
    statusCode: 302,
    headers: {
      Location: location,
      "Cache-Control": "no-store",
    },
    body: "",
  };
}

function getHeaderCaseInsensitive(headers, targetName) {
  if (!headers || typeof headers !== "object") return undefined;
  const lowerTarget = targetName.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === lowerTarget) {
      return value;
    }
  }
  return undefined;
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

function issueUserSessionToken(user) {
  const proActive = isProActiveForUser(user);
  return signJwt(
    {
      sub: user.userId,
      email: user.email ?? "",
      displayName: user.displayName ?? user.email ?? "Player",
      pro_active: proActive,
    },
    RELAY_JWT_SECRET,
    SESSION_TOKEN_TTL_SECONDS
  );
}

function serializePublicUser(user) {
  return {
    userId: user.userId,
    email: user.email ?? "",
    displayName: user.displayName ?? user.email ?? "Player",
    proActive: isProActiveForUser(user),
    proStatus: user.proStatus ?? "free",
    proOverride: Boolean(user.proOverride),
    proCurrentPeriodEnd:
      typeof user.proCurrentPeriodEnd === "number"
        ? user.proCurrentPeriodEnd
        : null,
    hasStripeCustomer: Boolean(user.stripeCustomerId),
  };
}

async function getUserById(userId) {
  if (!USERS_TABLE_NAME) return null;
  const { documentClient, GetCommand } = await getDynamoDb();
  const response = await documentClient.send(
    new GetCommand({
      TableName: USERS_TABLE_NAME,
      Key: { userId },
    })
  );
  return response.Item ?? null;
}

async function getUserByStripeCustomerId(stripeCustomerId) {
  if (!USERS_TABLE_NAME || !stripeCustomerId) return null;
  const { documentClient, QueryCommand } = await getDynamoDb();
  const response = await documentClient.send(
    new QueryCommand({
      TableName: USERS_TABLE_NAME,
      IndexName: "stripeCustomerId-index",
      KeyConditionExpression: "stripeCustomerId = :customerId",
      ExpressionAttributeValues: { ":customerId": stripeCustomerId },
      Limit: 1,
    })
  );
  return response.Items?.[0] ?? null;
}

async function upsertGoogleUser({ userId, email, displayName }) {
  const nowIso = new Date().toISOString();
  if (!USERS_TABLE_NAME) {
    return { userId, email, displayName, proStatus: "free", proOverride: false };
  }

  const { documentClient, UpdateCommand } = await getDynamoDb();
  const response = await documentClient.send(
    new UpdateCommand({
      TableName: USERS_TABLE_NAME,
      Key: { userId },
      UpdateExpression:
        "SET email = :email, displayName = :displayName, updatedAtIso = :nowIso, createdAtIso = if_not_exists(createdAtIso, :nowIso), proStatus = if_not_exists(proStatus, :defaultStatus)",
      ExpressionAttributeValues: {
        ":email": email,
        ":displayName": displayName,
        ":nowIso": nowIso,
        ":defaultStatus": "free",
      },
      ReturnValues: "ALL_NEW",
    })
  );
  return response.Attributes;
}

async function updateUserSubscription(
  userId,
  { stripeCustomerId, stripeSubscriptionId, proStatus, proCurrentPeriodEnd }
) {
  if (!USERS_TABLE_NAME || !userId) return;
  const { documentClient, UpdateCommand } = await getDynamoDb();
  const nowIso = new Date().toISOString();
  const expressions = ["updatedAtIso = :nowIso"];
  const values = { ":nowIso": nowIso };

  if (stripeCustomerId !== undefined) {
    expressions.push("stripeCustomerId = :stripeCustomerId");
    values[":stripeCustomerId"] = stripeCustomerId;
  }
  if (stripeSubscriptionId !== undefined) {
    expressions.push("stripeSubscriptionId = :stripeSubscriptionId");
    values[":stripeSubscriptionId"] = stripeSubscriptionId;
  }
  if (proStatus !== undefined) {
    expressions.push("proStatus = :proStatus");
    values[":proStatus"] = proStatus;
  }
  if (proCurrentPeriodEnd !== undefined) {
    expressions.push("proCurrentPeriodEnd = :proCurrentPeriodEnd");
    values[":proCurrentPeriodEnd"] = proCurrentPeriodEnd;
  }

  await documentClient.send(
    new UpdateCommand({
      TableName: USERS_TABLE_NAME,
      Key: { userId },
      UpdateExpression: `SET ${expressions.join(", ")}`,
      ExpressionAttributeValues: values,
    })
  );
}

function authenticateBearerRequest(event) {
  const authorization = getHeaderCaseInsensitive(event.headers, "authorization");
  if (!authorization || !authorization.startsWith("Bearer ")) {
    return null;
  }
  const token = authorization.slice("Bearer ".length).trim();
  return verifyJwt(token, RELAY_JWT_SECRET);
}

async function handleGoogleAuthStart(queryParameters) {
  if (!GOOGLE_CLIENT_ID || !RELAY_JWT_SECRET) {
    return jsonResponse(503, {
      error: "Google Sign-In is not configured on this environment yet.",
    });
  }

  const client = queryParameters?.client === "desktop" ? "desktop" : "web";
  const statePayload = { purpose: "google_oauth", client };

  if (client === "desktop") {
    const port = Number(queryParameters?.port);
    const nonce = String(queryParameters?.nonce ?? "");
    if (!Number.isInteger(port) || port < 1024 || port > 65535) {
      return jsonResponse(400, { error: "Valid desktop loopback port required" });
    }
    if (!isValidDesktopOAuthNonce(nonce)) {
      return jsonResponse(400, { error: "Valid desktop OAuth nonce required" });
    }
    statePayload.port = port;
    statePayload.nonce = nonce;
  }

  const signedState = signJwt(
    statePayload,
    RELAY_JWT_SECRET,
    OAUTH_STATE_TTL_SECONDS
  );

  const googleParameters = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID,
    redirect_uri: `${API_BASE_URL}/auth/google/callback`,
    response_type: "code",
    scope: "openid email profile",
    state: signedState,
    prompt: "select_account",
  });

  return redirectResponse(
    `https://accounts.google.com/o/oauth2/v2/auth?${googleParameters.toString()}`
  );
}

async function handleGoogleAuthCallback(queryParameters) {
  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || !RELAY_JWT_SECRET) {
    return jsonResponse(503, { error: "Google OAuth is not configured." });
  }

  const code = sanitizeOptionalString(queryParameters?.code, 2048);
  const rawState = sanitizeOptionalString(queryParameters?.state, 2048);
  if (!code || !rawState) {
    return jsonResponse(400, { error: "Missing OAuth code or state" });
  }

  const state = verifyJwt(rawState, RELAY_JWT_SECRET);
  if (!state || state.purpose !== "google_oauth") {
    return jsonResponse(400, { error: "Invalid or expired OAuth state" });
  }

  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: GOOGLE_CLIENT_ID,
      client_secret: GOOGLE_CLIENT_SECRET,
      redirect_uri: `${API_BASE_URL}/auth/google/callback`,
      grant_type: "authorization_code",
    }),
    signal: AbortSignal.timeout(GOOGLE_OAUTH_TIMEOUT_MILLISECONDS),
  });

  if (!tokenResponse.ok) {
    return jsonResponse(502, { error: "Google OAuth token exchange failed" });
  }
  const tokenData = await tokenResponse.json();
  if (!tokenData.access_token) {
    return jsonResponse(502, { error: "Google OAuth response missing token" });
  }

  const profileResponse = await fetch(
    "https://www.googleapis.com/oauth2/v3/userinfo",
    {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
      signal: AbortSignal.timeout(GOOGLE_OAUTH_TIMEOUT_MILLISECONDS),
    }
  );
  if (!profileResponse.ok) {
    return jsonResponse(502, { error: "Failed to load Google profile" });
  }

  const profile = await profileResponse.json();
  if (!profile.sub) {
    return jsonResponse(502, { error: "Google profile missing user ID" });
  }

  const user = await upsertGoogleUser({
    userId: `google_${profile.sub}`,
    email: typeof profile.email === "string" ? profile.email.toLowerCase() : "",
    displayName:
      typeof profile.name === "string" && profile.name.trim()
        ? profile.name.trim().slice(0, 80)
        : (profile.email ?? "Player"),
  });

  const sessionToken = issueUserSessionToken(user);

  if (state.client === "desktop") {
    const callbackUrl = buildDesktopLoopbackCallbackUrl(
      state.port,
      sessionToken,
      state.nonce
    );
    return redirectResponse(callbackUrl);
  }

  return redirectResponse(
    `${WEB_APP_BASE_URL}/pro#token=${encodeURIComponent(sessionToken)}`
  );
}

async function handleStripeWebhook(event, rawBody) {
  const signatureHeader = getHeaderCaseInsensitive(
    event.headers,
    "stripe-signature"
  );
  if (
    !verifyStripeWebhookSignature(
      rawBody,
      signatureHeader,
      STRIPE_WEBHOOK_SECRET
    )
  ) {
    return jsonResponse(400, { error: "Invalid Stripe webhook signature" });
  }

  let stripeEvent;
  try {
    stripeEvent = JSON.parse(rawBody);
  } catch {
    return jsonResponse(400, { error: "Invalid Stripe webhook JSON" });
  }

  const eventType = stripeEvent?.type;
  const dataObject = stripeEvent?.data?.object;

  if (eventType === "checkout.session.completed" && dataObject) {
    const userId = dataObject.metadata?.userId;
    const stripeCustomerId =
      typeof dataObject.customer === "string" ? dataObject.customer : undefined;
    const stripeSubscriptionId =
      typeof dataObject.subscription === "string"
        ? dataObject.subscription
        : undefined;
    if (userId) {
      await updateUserSubscription(userId, {
        stripeCustomerId,
        stripeSubscriptionId,
        proStatus: "active",
      });
    }
  } else if (
    (eventType === "customer.subscription.created" ||
      eventType === "customer.subscription.updated" ||
      eventType === "customer.subscription.deleted") &&
    dataObject
  ) {
    const stripeCustomerId =
      typeof dataObject.customer === "string" ? dataObject.customer : undefined;
    let userId = dataObject.metadata?.userId;
    if (!userId && stripeCustomerId) {
      const existingUser = await getUserByStripeCustomerId(stripeCustomerId);
      userId = existingUser?.userId;
    }
    if (userId) {
      await updateUserSubscription(userId, {
        stripeCustomerId,
        stripeSubscriptionId:
          typeof dataObject.id === "string" ? dataObject.id : undefined,
        proStatus:
          eventType === "customer.subscription.deleted"
            ? "canceled"
            : String(dataObject.status ?? "free"),
        proCurrentPeriodEnd:
          typeof dataObject.current_period_end === "number"
            ? dataObject.current_period_end
            : undefined,
      });
    }
  }

  return jsonResponse(200, { received: true });
}

export async function handler(event) {
  try {
    const method = (event.requestContext?.http?.method ?? "GET").toUpperCase();
    const rawPath = (event.rawPath ?? "/").replace(/\/+$/, "") || "/";
    const queryParameters = event.queryStringParameters ?? {};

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

    // --- Google OAuth & Session ---
    if (method === "GET" && rawPath === "/auth/google/start") {
      return await handleGoogleAuthStart(queryParameters);
    }

    if (method === "GET" && rawPath === "/auth/google/callback") {
      return await handleGoogleAuthCallback(queryParameters);
    }

    if (method === "GET" && rawPath === "/auth/me") {
      const claims = authenticateBearerRequest(event);
      if (!claims || typeof claims.sub !== "string") {
        return jsonResponse(401, { error: "Unauthorized" });
      }
      const user =
        (await getUserById(claims.sub)) ?? {
          userId: claims.sub,
          email: claims.email ?? "",
          displayName: claims.displayName ?? "Player",
          proStatus: claims.pro_active ? "active" : "free",
          proOverride: false,
        };
      const refreshedToken = issueUserSessionToken(user);
      return jsonResponse(200, {
        user: serializePublicUser(user),
        token: refreshedToken,
      });
    }

    // --- Stripe Pro Billing ---
    if (method === "POST" && rawPath === "/billing/pro/checkout") {
      const claims = authenticateBearerRequest(event);
      if (!claims || typeof claims.sub !== "string") {
        return jsonResponse(401, { error: "Sign in required" });
      }
      const user = (await getUserById(claims.sub)) ?? {
        userId: claims.sub,
        email: claims.email ?? "",
        displayName: claims.displayName ?? "Player",
      };
      const session = await createProCheckoutSession({
        stripeSecretKey: STRIPE_SECRET_KEY,
        stripeProPriceId: STRIPE_PRO_PRICE_ID,
        webAppBaseUrl: WEB_APP_BASE_URL,
        user,
      });
      return jsonResponse(200, { url: session.url });
    }

    if (method === "POST" && rawPath === "/billing/pro/portal") {
      const claims = authenticateBearerRequest(event);
      if (!claims || typeof claims.sub !== "string") {
        return jsonResponse(401, { error: "Sign in required" });
      }
      const user = await getUserById(claims.sub);
      if (!user?.stripeCustomerId) {
        return jsonResponse(400, {
          error: "No Stripe billing account found for this user",
        });
      }
      const portalSession = await createBillingPortalSession({
        stripeSecretKey: STRIPE_SECRET_KEY,
        webAppBaseUrl: WEB_APP_BASE_URL,
        stripeCustomerId: user.stripeCustomerId,
      });
      return jsonResponse(200, { url: portalSession.url });
    }

    const rawBuffer = event.isBase64Encoded
      ? Buffer.from(event.body ?? "", "base64")
      : Buffer.from(event.body ?? "", "utf8");
    if (rawBuffer.byteLength > MAXIMUM_REQUEST_BODY_BYTES) {
      return jsonResponse(413, { error: "Request body too large" });
    }
    const rawBody = rawBuffer.toString("utf8");

    if (method === "POST" && rawPath === "/webhooks/stripe") {
      return await handleStripeWebhook(event, rawBody);
    }

    if (method !== "POST" || (rawPath !== "/bugs" && rawPath !== "/waitlist")) {
      return jsonResponse(404, { error: "Not found" });
    }

    let body;
    try {
      body = JSON.parse(rawBody);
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
          const { documentClient, PutCommand } = await getDynamoDb();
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

    if (
      !body ||
      typeof body.description !== "string" ||
      !body.description.trim()
    ) {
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
        const { documentClient, PutCommand } = await getDynamoDb();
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
