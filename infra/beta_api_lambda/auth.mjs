const NONCE_PATTERN = /^[a-zA-Z0-9_-]{8,128}$/;

export function isProActiveForUser(
  user,
  nowSeconds = Math.floor(Date.now() / 1000)
) {
  if (!user) return false;
  if (user.proOverride === true) return true;
  if (user.proStatus === "active" || user.proStatus === "trialing") {
    if (typeof user.proCurrentPeriodEnd === "number") {
      return user.proCurrentPeriodEnd > nowSeconds;
    }
    return true;
  }
  return false;
}

export function isValidDesktopOAuthNonce(nonce) {
  return NONCE_PATTERN.test(String(nonce ?? ""));
}

export function buildDesktopLoopbackCallbackUrl(port, token, nonce) {
  const numericPort = Number(port);
  if (
    !Number.isInteger(numericPort) ||
    numericPort < 1024 ||
    numericPort > 65535
  ) {
    throw new Error("Invalid desktop loopback port");
  }
  if (!isValidDesktopOAuthNonce(nonce)) {
    throw new Error("Invalid desktop OAuth nonce");
  }
  const parameters = new URLSearchParams({ token, nonce });
  return `http://127.0.0.1:${numericPort}/auth/callback?${parameters.toString()}`;
}
