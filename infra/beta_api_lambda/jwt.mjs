import crypto from "node:crypto";

function base64UrlEncode(input) {
  const buffer = Buffer.isBuffer(input) ? input : Buffer.from(String(input), "utf8");
  return buffer
    .toString("base64")
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/g, "");
}

function base64UrlDecode(encoded) {
  const normalized = encoded.replaceAll("-", "+").replaceAll("_", "/");
  const paddingLength = (4 - (normalized.length % 4)) % 4;
  return Buffer.from(normalized + "=".repeat(paddingLength), "base64");
}

/**
 * Signs an HS256 JWT compatible with Rust's `jsonwebtoken` crate default HS256 validation.
 */
export function signJwt(payload, secret, expiresInSeconds = 30 * 24 * 60 * 60) {
  if (!secret) {
    throw new Error("JWT secret is not configured");
  }
  const nowSeconds = Math.floor(Date.now() / 1000);
  const fullPayload = {
    iat: nowSeconds,
    exp: nowSeconds + expiresInSeconds,
    ...payload,
  };
  const headerSegment = base64UrlEncode(
    JSON.stringify({ alg: "HS256", typ: "JWT" })
  );
  const payloadSegment = base64UrlEncode(JSON.stringify(fullPayload));
  const signingInput = `${headerSegment}.${payloadSegment}`;
  const signature = crypto
    .createHmac("sha256", secret)
    .update(signingInput)
    .digest();
  return `${signingInput}.${base64UrlEncode(signature)}`;
}

/**
 * Verifies an HS256 JWT signature and expiration timestamp.
 */
export function verifyJwt(token, secret) {
  if (!token || !secret) return null;
  const parts = String(token).split(".");
  if (parts.length !== 3) return null;

  const [headerSegment, payloadSegment, signatureSegment] = parts;
  const signingInput = `${headerSegment}.${payloadSegment}`;
  const expectedSignature = crypto
    .createHmac("sha256", secret)
    .update(signingInput)
    .digest();

  let providedSignature;
  try {
    providedSignature = base64UrlDecode(signatureSegment);
  } catch {
    return null;
  }

  if (providedSignature.length !== expectedSignature.length) {
    return null;
  }
  if (!crypto.timingSafeEqual(providedSignature, expectedSignature)) {
    return null;
  }

  try {
    const header = JSON.parse(base64UrlDecode(headerSegment).toString("utf8"));
    if (header.alg !== "HS256") return null;
    const payload = JSON.parse(base64UrlDecode(payloadSegment).toString("utf8"));
    const nowSeconds = Math.floor(Date.now() / 1000);
    if (typeof payload.exp !== "number" || payload.exp <= nowSeconds) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}
