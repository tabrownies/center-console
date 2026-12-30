import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { shell } from "electron";

export interface ProAccountUser {
  userId: string;
  email: string;
  displayName: string;
  proActive: boolean;
  proStatus: string;
  proOverride: boolean;
  proCurrentPeriodEnd: number | null;
  hasStripeCustomer: boolean;
}

export interface ProAuthState {
  signedIn: boolean;
  user: ProAccountUser | null;
  isDevToken: boolean;
}

interface StoredAuthRecord {
  encrypted?: boolean;
  token?: string;
  user?: ProAccountUser | null;
}

const LOOPBACK_TIMEOUT_MILLISECONDS = 5 * 60 * 1000;

export class ProAuthManager {
  private readonly storageFilePath: string;
  private readonly apiBaseUrl: string;
  private readonly devTokenOverride: string | null;
  private token: string | null = null;
  private user: ProAccountUser | null = null;
  private activeLoopbackServer: http.Server | null = null;
  private cancelPendingSignIn: (() => void) | null = null;

  constructor(
    userDataDirectory: string,
    apiBaseUrl: string,
    devTokenOverride?: string
  ) {
    this.storageFilePath = path.join(userDataDirectory, "pro_auth.json");
    this.apiBaseUrl = apiBaseUrl.replace(/\/+$/, "");
    this.devTokenOverride = devTokenOverride?.trim() || null;

    if (this.devTokenOverride) {
      this.token = this.devTokenOverride;
      this.user = {
        userId: "dev_host",
        email: "dev@local.centerconsole",
        displayName: "Local Dev Host",
        proActive: true,
        proStatus: "active",
        proOverride: true,
        proCurrentPeriodEnd: null,
        hasStripeCustomer: false,
      };
    } else {
      this.loadStoredSession();
    }
  }

  getState(): ProAuthState {
    return {
      signedIn: Boolean(this.token && this.user),
      user: this.user,
      isDevToken: Boolean(this.devTokenOverride),
    };
  }

  getSessionToken(): string | null {
    return this.token;
  }

  private loadStoredSession(): void {
    if (!fs.existsSync(this.storageFilePath)) return;
    try {
      const record = JSON.parse(
        fs.readFileSync(this.storageFilePath, "utf8")
      ) as StoredAuthRecord;
      // Ignore legacy macOS Keychain-encrypted files so we never trigger a Keychain prompt
      if (record.encrypted) {
        this.token = null;
        this.user = null;
        return;
      }
      this.token = typeof record.token === "string" ? record.token : null;
      this.user = record.user ?? null;
    } catch {
      this.token = null;
      this.user = null;
    }
  }

  private persistSession(): void {
    if (this.devTokenOverride) return;
    if (!this.token) {
      if (fs.existsSync(this.storageFilePath)) {
        fs.unlinkSync(this.storageFilePath);
      }
      return;
    }
    const serialized = JSON.stringify(
      { token: this.token, user: this.user },
      null,
      2
    );
    fs.mkdirSync(path.dirname(this.storageFilePath), { recursive: true });
    fs.writeFileSync(this.storageFilePath, serialized, {
      encoding: "utf8",
      mode: 0o600,
    });
  }

  async refreshAccount(): Promise<ProAuthState> {
    if (this.devTokenOverride) {
      return this.getState();
    }
    if (!this.token) {
      this.user = null;
      return this.getState();
    }

    try {
      const response = await fetch(`${this.apiBaseUrl}/auth/me`, {
        headers: { Authorization: `Bearer ${this.token}` },
        signal: AbortSignal.timeout(8_000),
      });
      if (response.status === 401) {
        this.signOut();
        return this.getState();
      }
      if (!response.ok) {
        return this.getState();
      }
      const data = (await response.json()) as {
        token?: string;
        user?: ProAccountUser;
      };
      if (typeof data.token === "string" && data.token) {
        this.token = data.token;
      }
      if (data.user) {
        this.user = data.user;
      }
      this.persistSession();
    } catch {
      // Offline or transient API error: keep cached session until online
    }
    return this.getState();
  }

  signOut(): ProAuthState {
    this.stopLoopbackServer();
    if (!this.devTokenOverride) {
      this.token = null;
      this.user = null;
      this.persistSession();
    }
    return this.getState();
  }

  private stopLoopbackServer(): void {
    if (this.cancelPendingSignIn) {
      const cancel = this.cancelPendingSignIn;
      this.cancelPendingSignIn = null;
      cancel();
    }
    if (this.activeLoopbackServer) {
      try {
        this.activeLoopbackServer.close();
      } catch {
        // ignore
      }
      this.activeLoopbackServer = null;
    }
  }

  /**
   * Opens Google Sign-In in the user's system browser and receives the signed session JWT
   * via a temporary local loopback listener on 127.0.0.1:<ephemeralPort>/auth/callback.
   */
  async signInWithGoogle(
    onFocusAppWindow?: () => void
  ): Promise<{ ok: boolean; state: ProAuthState; error?: string }> {
    if (this.devTokenOverride) {
      return { ok: true, state: this.getState() };
    }

    this.stopLoopbackServer();
    const expectedNonce = crypto.randomBytes(24).toString("hex");

    return new Promise((resolve) => {
      let settled = false;
      const finish = (result: {
        ok: boolean;
        state: ProAuthState;
        error?: string;
      }) => {
        if (settled) return;
        settled = true;
        this.cancelPendingSignIn = null;
        clearTimeout(timeoutTimer);
        this.stopLoopbackServer();
        resolve(result);
      };

      this.cancelPendingSignIn = () => {
        finish({ ok: false, state: this.getState() });
      };

      const timeoutTimer = setTimeout(() => {
        finish({
          ok: false,
          state: this.getState(),
          error: "Google Sign-In timed out. Please try again.",
        });
      }, LOOPBACK_TIMEOUT_MILLISECONDS);
      timeoutTimer.unref();

      const server = http.createServer(async (request, response) => {
        const requestUrl = new URL(
          request.url ?? "/",
          "http://127.0.0.1"
        );
        if (requestUrl.pathname !== "/auth/callback") {
          response.writeHead(404, { "Content-Type": "text/plain" });
          response.end("Not found");
          return;
        }

        const receivedToken = requestUrl.searchParams.get("token");
        const receivedNonce = requestUrl.searchParams.get("nonce");
        if (!receivedToken || receivedNonce !== expectedNonce) {
          response.writeHead(400, { "Content-Type": "text/html; charset=utf-8" });
          response.end(
            "<h1>Sign-in could not be verified</h1><p>Please return to Center Console and try again.</p>"
          );
          finish({
            ok: false,
            state: this.getState(),
            error: "OAuth callback nonce verification failed.",
          });
          return;
        }

        this.token = receivedToken;
        this.persistSession();
        const refreshedState = await this.refreshAccount();

        response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        response.end(`<!DOCTYPE html>
<html lang="en">
  <head><meta charset="UTF-8"><title>Signed in — Center Console</title></head>
  <body style="font-family:system-ui,sans-serif;background:#f5efe2;color:#18181b;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;">
    <div style="background:#fffdf7;border:3px solid #18181b;box-shadow:5px 5px 0 #18181b;border-radius:18px;padding:28px 32px;text-align:center;max-width:400px;">
      <h1 style="margin:0 0 8px;font-size:1.5rem;">You're signed in!</h1>
      <p style="margin:0;color:#57534e;font-weight:600;">Return to Center Console—you can close this browser tab.</p>
    </div>
    <script>history.replaceState(null, "", "/auth/callback");</script>
  </body>
</html>`);

        onFocusAppWindow?.();
        finish({ ok: true, state: refreshedState });
      });

      this.activeLoopbackServer = server;
      server.listen(0, "127.0.0.1", () => {
        const address = server.address();
        if (!address || typeof address === "string") {
          finish({
            ok: false,
            state: this.getState(),
            error: "Failed to bind local OAuth callback port.",
          });
          return;
        }

        const startParameters = new URLSearchParams({
          client: "desktop",
          port: String(address.port),
          nonce: expectedNonce,
        });
        const oauthStartUrl = `${this.apiBaseUrl}/auth/google/start?${startParameters.toString()}`;
        void shell.openExternal(oauthStartUrl);
      });

      server.on("error", (error) => {
        finish({
          ok: false,
          state: this.getState(),
          error: error.message || "Local OAuth callback server failed.",
        });
      });
    });
  }
}
