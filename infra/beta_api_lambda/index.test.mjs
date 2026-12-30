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
