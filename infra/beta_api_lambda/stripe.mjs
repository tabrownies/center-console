import crypto from "node:crypto";

const STRIPE_API_BASE_URL = "https://api.stripe.com/v1";
const WEBHOOK_TOLERANCE_SECONDS = 300;

async function stripeFormRequest(path, stripeSecretKey, formEntries) {
  if (!stripeSecretKey) {
    throw new Error("Stripe secret key is not configured");
  }
  const body = new URLSearchParams(formEntries);
  const response = await fetch(`${STRIPE_API_BASE_URL}${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${stripeSecretKey}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body,
  });

  const data = await response.json();
  if (!response.ok) {
    const errorMessage =
      data?.error?.message || `Stripe API error (${response.status})`;
    throw new Error(errorMessage);
  }
  return data;
}

export async function createProCheckoutSession({
  stripeSecretKey,
  stripeProPriceId,
  webAppBaseUrl,
  user,
}) {
  if (!stripeProPriceId) {
    throw new Error("Stripe Pro price ID is not configured");
  }
  const cleanWebUrl = webAppBaseUrl.replace(/\/+$/, "");
  const entries = [
    ["mode", "subscription"],
    ["line_items[0][price]", stripeProPriceId],
    ["line_items[0][quantity]", "1"],
    ["success_url", `${cleanWebUrl}/pro?checkout=success`],
    ["cancel_url", `${cleanWebUrl}/pro?checkout=canceled`],
    ["allow_promotion_codes", "true"],
    ["metadata[kind]", "pro_subscription"],
    ["metadata[userId]", user.userId],
    ["subscription_data[metadata][userId]", user.userId],
  ];

  if (user.stripeCustomerId) {
    entries.push(["customer", user.stripeCustomerId]);
  } else if (user.email) {
    entries.push(["customer_email", user.email]);
  }

  return stripeFormRequest("/checkout/sessions", stripeSecretKey, entries);
}

export async function createBillingPortalSession({
  stripeSecretKey,
  webAppBaseUrl,
  stripeCustomerId,
}) {
  if (!stripeCustomerId) {
    throw new Error("No Stripe customer record found for this account");
  }
  const cleanWebUrl = webAppBaseUrl.replace(/\/+$/, "");
  return stripeFormRequest("/billing_portal/sessions", stripeSecretKey, [
    ["customer", stripeCustomerId],
    ["return_url", `${cleanWebUrl}/pro`],
  ]);
}

/**
 * Verifies a Stripe Webhook `Stripe-Signature` header (`t=...,v1=...`) using HMAC-SHA256.
 */
export function verifyStripeWebhookSignature(
  rawBody,
  signatureHeader,
  webhookSecret,
  nowSeconds = Math.floor(Date.now() / 1000)
) {
  if (!signatureHeader || !webhookSecret) {
    return false;
  }

  const components = String(signatureHeader).split(",");
  let timestamp = null;
  const signatures = [];

  for (const component of components) {
    const [key, value] = component.split("=", 2);
    if (!key || !value) continue;
    if (key.trim() === "t") {
      timestamp = Number(value.trim());
    } else if (key.trim() === "v1") {
      signatures.push(value.trim());
    }
  }

  if (
    !Number.isInteger(timestamp) ||
    signatures.length === 0 ||
    Math.abs(nowSeconds - timestamp) > WEBHOOK_TOLERANCE_SECONDS
  ) {
    return false;
  }

  const signedPayload = `${timestamp}.${rawBody}`;
  const expectedDigest = crypto
    .createHmac("sha256", webhookSecret)
    .update(signedPayload, "utf8")
    .digest();

  for (const candidateHex of signatures) {
    let candidateBuffer;
    try {
      candidateBuffer = Buffer.from(candidateHex, "hex");
    } catch {
      continue;
    }
    if (
      candidateBuffer.length === expectedDigest.length &&
      crypto.timingSafeEqual(candidateBuffer, expectedDigest)
    ) {
      return true;
    }
  }

  return false;
}
