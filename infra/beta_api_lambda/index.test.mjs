import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { signJwt, verifyJwt } from "./jwt.mjs";
import { verifyStripeWebhookSignature } from "./stripe.mjs";
import {
  buildDesktopLoopbackCallbackUrl,
  isProActiveForUser,
} from "./auth.mjs";

test("signJwt and verifyJwt round-trip HS256 claims and reject tampered or expired tokens", () => {
  const secret = "test-relay-jwt-secret";
  const token = signJwt(
    { sub: "google_123", pro_active: true, email: "host@example.com" },
    secret,
    300
  );

  const verified = verifyJwt(token, secret);
  assert.equal(verified?.sub, "google_123");
  assert.equal(verified?.pro_active, true);
  assert.equal(verifyJwt(token, "wrong-secret"), null);

  const expiredToken = signJwt({ sub: "google_123", pro_active: true }, secret, -5);
  assert.equal(verifyJwt(expiredToken, secret), null);
});

test("verifyStripeWebhookSignature validates valid signatures and rejects replay or tampering", () => {
  const webhookSecret = "whsec_test_secret";
  const rawBody = JSON.stringify({ type: "checkout.session.completed" });
  const timestamp = 1_700_000_000;
  const signature = crypto
    .createHmac("sha256", webhookSecret)
    .update(`${timestamp}.${rawBody}`, "utf8")
    .digest("hex");
  const header = `t=${timestamp},v1=${signature}`;

  assert.equal(
    verifyStripeWebhookSignature(rawBody, header, webhookSecret, timestamp + 10),
    true
  );
  assert.equal(
    verifyStripeWebhookSignature(rawBody + "x", header, webhookSecret, timestamp + 10),
    false
  );
  assert.equal(
    verifyStripeWebhookSignature(rawBody, header, webhookSecret, timestamp + 600),
    false
  );
});

test("isProActiveForUser respects proOverride, active status, and period end", () => {
  const now = 1_700_000_000;
  assert.equal(isProActiveForUser({ proOverride: true, proStatus: "free" }, now), true);
  assert.equal(
    isProActiveForUser(
      { proStatus: "active", proCurrentPeriodEnd: now + 3600 },
      now
    ),
    true
  );
  assert.equal(
    isProActiveForUser(
      { proStatus: "active", proCurrentPeriodEnd: now - 10 },
      now
    ),
    false
  );
  assert.equal(isProActiveForUser({ proStatus: "canceled" }, now), false);
});

test("buildDesktopLoopbackCallbackUrl strictly enforces loopback port and nonce", () => {
  const url = buildDesktopLoopbackCallbackUrl(54321, "tok123", "nonce_abcdef12");
  assert.equal(
    url,
    "http://127.0.0.1:54321/auth/callback?token=tok123&nonce=nonce_abcdef12"
  );
  assert.throws(() => buildDesktopLoopbackCallbackUrl(80, "tok", "nonce_abcdef12"));
  assert.throws(() => buildDesktopLoopbackCallbackUrl(54321, "tok", "bad"));
});

test("handler completes desktop Google OAuth start and callback flow end-to-end", async () => {
  const secret = "test-google-oauth-secret";
  process.env.RELAY_JWT_SECRET = secret;
  process.env.GOOGLE_CLIENT_ID = "test-google-client-id";
  process.env.GOOGLE_CLIENT_SECRET = "test-google-client-secret";
  process.env.API_BASE_URL = "https://api.centerconsole.games";
  delete process.env.USERS_TABLE;
  delete process.env.BUGS_TABLE;
  delete process.env.WAITLIST_TABLE;

  const { handler } = await import(`./index.mjs?test=${Date.now()}`);

  const healthResponse = await handler({
    rawPath: "/health",
    requestContext: { http: { method: "GET" } },
  });
  assert.equal(healthResponse.statusCode, 200);

  const expectedNonce = "nonce_desktop_12345678";
  const startResponse = await handler({
    rawPath: "/auth/google/start",
    queryStringParameters: {
      client: "desktop",
      port: "54321",
      nonce: expectedNonce,
    },
    requestContext: { http: { method: "GET" } },
  });
  assert.equal(startResponse.statusCode, 302);
  const googleRedirectUrl = new URL(startResponse.headers.Location);
  assert.equal(googleRedirectUrl.origin, "https://accounts.google.com");
  const signedState = googleRedirectUrl.searchParams.get("state");
  assert.ok(signedState);

  const originalFetch = globalThis.fetch;
  const seenFetchSignals = [];
  globalThis.fetch = async (url, options) => {
    seenFetchSignals.push(Boolean(options?.signal));
    if (String(url) === "https://oauth2.googleapis.com/token") {
      return new Response(JSON.stringify({ access_token: "mock-access-token" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (String(url) === "https://www.googleapis.com/oauth2/v3/userinfo") {
      return new Response(
        JSON.stringify({
          sub: "100200300",
          email: "Player@Example.com",
          name: "Test Player",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  try {
    const callbackResponse = await handler({
      rawPath: "/auth/google/callback",
      queryStringParameters: {
        code: "mock-auth-code",
        state: signedState,
      },
      requestContext: { http: { method: "GET" } },
    });
    assert.equal(callbackResponse.statusCode, 302);
    const loopbackUrl = new URL(callbackResponse.headers.Location);
    assert.equal(loopbackUrl.origin, "http://127.0.0.1:54321");
    assert.equal(loopbackUrl.pathname, "/auth/callback");
    assert.equal(loopbackUrl.searchParams.get("nonce"), expectedNonce);

    const sessionToken = loopbackUrl.searchParams.get("token");
    const claims = verifyJwt(sessionToken, secret);
    assert.equal(claims?.sub, "google_100200300");
    assert.equal(claims?.email, "player@example.com");
    assert.equal(claims?.displayName, "Test Player");
    assert.deepEqual(seenFetchSignals, [true, true]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
