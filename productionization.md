# Center Console — Productionization Specification (Beta)

Center Console has been a hit with friends and family, and this document defines the architecture, product decisions, and phased rollout to turn it into a downloadable, self-sustaining product.

---

## 1. Product Vision & Business Model

- **Free LAN play forever:** Playing locally on your own Wi-Fi using the Electron desktop app will always be free.
- **Instant offline start:** The Electron installer pre-ships all 12 current games (**Blufftionary**, **Chicken Chase**, **Cut the Wire!**, **Ghost Mansion**, **Last Word**, **Bamboo Ninja Monkeys**, **Picture This!**, **Rock Paper Scissors**, **Same Page**, **SUMO Penguins**, **Tabletop Tanks**, and **Water Balloon Brawl** — excluding **Match Tap**, which is unpublished for now) so anyone can download and play immediately on LAN without creating an account. Additional and community games are browsed on the website Store and installed into the desktop app via `centerconsole://install?game=<gameId>`.
- **Open Beta:** Launch directly into an Open Beta (no invite gates).
- **Two revenue streams (via Stripe):**
  1. **Paid games:** Both first-party paid games and third-party community games (with **Stripe Connect** for revenue splits, payouts, and developer tax onboarding).
  2. **Pro subscription (monthly):** Enables remote play through our relay servers (for playing over Zoom, across restricted Wi-Fi networks that block local device connections, etc.).
- **Offline ownership (no DRM):** Once a user owns and downloads a game, it remains playable offline on LAN indefinitely without online entitlement checks. When online, the Electron app silently auto-updates installed games in the background.
- **Minimal user data footprint:** Only store what is strictly necessary (Google user ID, owned game IDs, Pro subscription status, and Stripe customer/Connect IDs).

---

## 2. Branding & Beta Identity

- **Consistent visual style:** Every surface—Electron app, unified web app, Store, Developer Portal, Docs, and Pro controller shell—keeps the same visual aesthetic as the current Center Console home page.
- **Beta branding:** Label the product as **Beta** throughout, including a visible **BETA** badge on the Center Console logo in the header.

---

## 3. Desktop App (Electron)

- **Target platforms (v1):** macOS and Windows, starting with **unsigned installers** for Beta (with clear 2-step install instructions on the download page and an in-app "Update Available" download prompt; code signing, notarization, and automatic in-app updates can be enabled later).
- **Free LAN mode:**
  - Runs the local Express + WebSocket server inside Electron.
  - Controllers connect directly to the host machine over LAN (no external website required for LAN play).
  - Keeps the existing SSE + HTTP POST fallback for iOS Safari reliability on plain `http://` LAN connections.
- **Pro mode (remote play):**
  - Requires host Google login + active Pro subscription.
  - Host connects to the Rust WebSocket relay and receives a room code + QR code pointing to the static controller site.
  - Players join by scanning the QR code or entering the 4–6 character room code—**no player login required**.
- **Strict game sandboxing:**
  - Downloaded and community games run inside strictly sandboxed iframes (`connect-src 'none'`, no Node/Electron API access, isolated per-game storage).
- **Web-only Store integration:** The Electron header links directly to the website Store (**Game Store ↗** opening `<web>/#store`), and clicking **Install in App** on the website triggers `centerconsole://install?game=<gameId>` to download and install the bundle into the Electron library.
- **Persistent Settings modal (`userData/settings.json`):**
  - **General Settings:** **Start in Fullscreen** (default on), **Keep Display Awake** (default on, via `powerSaveBlocker`), **Manage Installed Games** (uninstall downloaded Store games + **Open Library Folder**), and **Clear Cache** (clears Electron session cache and queued offline bug reports).
  - **Advanced & Developer Settings** (collapsed by default): **Local LAN Port** (`1024–65535`, default `3000`, applied on restart), **Developer Mode (Show Sideload Folder)** (default off; reveals the Sideload Folder button), **Auto-Reload Sideloaded Games** (`fs.watch` live reload on save), and **Open Game DevTools**.
- **Controller latency ping tool:**
  - On-demand **"Ping Controllers"** button in the lobby.
  - Measures round-trip latency (RTT) for each connected controller and displays warnings on games whose `maximumLatencyMilliseconds` threshold is exceeded.

---

## 4. Game Bundle Format, SDK & CLI

- **Required CLI bundler:** Compiles a game project into a standardized, distributable bundle:
  - `game.json` — manifest (`id`, `name`, `version`, `minimumPlayers`, `maximumPlayers`, `maximumLatencyMilliseconds`, `launcher` metadata).
  - `console.html` — single inlined HTML/CSS/JS file for the TV/console view.
  - `controller.html` — single inlined HTML/CSS/JS file for the phone controller view.
  - `assets/` — external directory for images and audio files.
- **SDK transport boundary (`postMessage`):**
  - The CLI bundles the Center Console game SDK client directly into `console.html` and `controller.html`.
  - Games communicate exclusively with the host/controller shell over `postMessage` (including lobby return, join/QR info, and wake lock).
  - Games never touch raw WebSockets, auth tokens, or LAN-vs-Pro transport logic, allowing strict CSP (`connect-src 'none'`) and seamless compatibility across LAN and Pro modes.
  - In Pro mode, switching games swaps the `controller.html` iframe inside the static controller shell without dropping the phone's WebSocket connection.
- **SDK capabilities & developer experience:**
  - **Main Controller & per-game menu contract:** Tracks a single Main Controller (defaults to the first player, automatically transfers on disconnect). The controller layout reserves a consistent slot on the Main Controller for a button to open the game's own custom menu, and every game's menu must include a `returnToLauncher()` action authorized for the Main Controller.
  - **Automatic reconnect state replay:** Optional `console.setPlayerState(playerId, state)` and `console.setSharedState(state)` helpers that automatically replay the latest snapshot whenever a phone reconnects mid-game.
  - **Drop-in controller UI components:** Expand `sdk/controller/components/` beyond `joystick` with touch-tuned **D-Pad**, **Action Buttons**, **Buzzer**, **Choice/Vote Cards**, and **Drawing Canvas** components.
  - **Scoped per-game persistent storage:** Sandboxed key-value storage (`console.storage.get/set`) backed by Electron's `userData` directory so high scores, house rules, and settings persist safely across auto-updates.
  - **Private phone audio:** Optional controller-side audio playback for private cues on an individual player's phone (e.g., secret role alerts or personal feedback).
  - **Multi-phone local dev simulator (`centerconsole dev`):** Split-screen local dev harness showing the TV console alongside 2–4 simulated phone controllers in one window, with simulated latency and disconnect/reconnect controls.
  - *(Explicitly deferred for now: persistent player colors/avatars and motion/gyro/shake sensors.)*

---

## 5. Built-In Bug Filing System (SDK + Shell)

- **Accessible everywhere:** Built directly into the Center Console shell/SDK so users can file bugs from the Console, Controller, Main Controller, Lobby, or Web.
- **Smart auto-selection & quick toggles:**
  - Automatically pre-selects the **active game** (or current platform section) and the **device/role** (`Console`, `Controller`, `Main Controller`).
  - Provides one-click toggle buttons to switch between `Console`, `Controller`, and `Main Controller`, pick a different game/section, or file against the **whole platform**.
- **Auto-captured diagnostics:** Attaches app version, game ID/version, role, device/browser info, and recent SDK/game error logs.
- **Offline LAN queue:** If submitted while offline on LAN, Electron queues the bug report locally and automatically submits it once an internet connection is available.
- **Storage & alerting:** Submitted via the Lambda API into DynamoDB and triggers a webhook notification (Discord/Slack/email) for all Beta bug reports.

---

## 6. Cloud Architecture (AWS + Terraform)

- **Infrastructure as Code:** Managed with **Terraform** in `infra/`.
- **Authentication:** Exclusively **Sign in with Google** (OAuth 2.0) to start.
- **HTTP API (AWS Lambda + API Gateway):**
  - Google OAuth token exchange & session management.
  - Store catalog, unlisted game lookups, and entitlement checks.
  - S3 presigned URLs for game uploads (developers) and downloads (players).
  - Stripe Checkout, Stripe Connect developer onboarding, and Stripe webhooks (updating entitlements & Pro subscriptions).
  - Developer Portal publishing endpoints & manual Store approval workflow.
  - Bug report submission & webhook notification dispatch.
- **Database (DynamoDB):**
  - Minimal user records (Google user ID, owned game IDs, Pro subscription status, Stripe customer/Connect IDs).
  - Game catalog, version metadata, and listing status (`unlisted`, `pending_review`, `published`).
  - Beta bug reports.
- **Storage & CDN (S3 + CloudFront):**
  - Stores packaged game bundles (`game.json`, `console.html`, `controller.html`, `assets/`).
  - In Pro mode, phones load Store games' `controller.html` and `assets/` directly from S3/CloudFront (zero upload bandwidth required from the host's home network).
- **Rust WebSocket Relay (Single AWS Region, ECS Fargate or EC2 behind ALB with TLS):**
  - Dedicated, ultra-lightweight forwarding service written in Rust.
  - Validates the host's Pro subscription on room creation, manages 4–6 character room codes, and relays WebSocket messages between console and controllers.
  - Enforces per-room guardrails (max concurrent players, max message rate & payload size, and idle room cleanup) to prevent abuse and control AWS bandwidth costs.
  - Starts in a single AWS region for v1, expandable to multi-region later if needed.
- **Operational telemetry & legal basics:**
  - Minimal privacy-friendly operational metrics (active relay rooms, game download counts, Electron crash reports, Lambda error alerts).
  - Domain setup (`<domain>`, `play.<domain>`, `api.<domain>`, `relay.<domain>`), Privacy Policy, Terms of Service (required for Google OAuth verification & Stripe Connect), and a DMCA/takedown process for community games.

---

## 7. Unified Web App & Self-Service Developer Portal

- **Single unified web application** (matching the Center Console home page style with Beta branding) with a clean, player-focused top header (`Download`, `Store`, `Join Pro Room`, `Report Bug`, `Sign in with Google`) and **Developer Docs** / **Developer Portal** links in the footer:
  - **Marketing & Download page** for the macOS and Windows installers (highlighting all 12 pre-installed Beta games).
  - **Browsable Store** (`#store`) for free and paid games, with one-click **Install in App** (`centerconsole://install?game=<id>`) deep links into Electron.
  - **Self-service Developer Portal** (`#developers`, linked from the footer):
    - Upload game bundles built with the CLI.
    - Automated validation checks (manifest schema, bundle structure, size limits).
    - **Unlisted by default:** Valid uploads are immediately shareable via link/code for testing and sharing.
    - **Public Store approval:** Developers can submit unlisted games to a manual approval queue to appear in the public Store catalog.
    - **Stripe Connect onboarding** so third-party developers can sell paid games and receive payouts.
  - **Developer Docs** (`#docs`, linked from the footer): Clear, enjoyable documentation, starter templates, and CLI reference so anyone can build games.
- **Static Pro Controller Shell:** Lightweight web shell that loads in players' phone browsers in Pro mode, connects to the Rust WebSocket relay, and hosts the active game's sandboxed `controller.html` over `postMessage`.

---

## 8. Monorepo Structure

All components live together in this repository:

```text
CenterConsoleReloaded/
├── sdk/        # Core SDK, postMessage bridge, local server, CLI bundler
├── games/      # First-party & starter games
├── desktop/    # Electron app (LAN server, sandbox host, auto-updater, bug queue)
├── relay/      # Rust WebSocket forwarding service (Pro mode)
├── backend/    # AWS Lambda functions (auth, store, Stripe, developer portal, bugs)
├── web/        # Unified web app (marketing, Store, Developer Portal, Docs, Pro controller shell)
└── infra/      # Terraform configuration for AWS (Lambda, API Gateway, DynamoDB, S3, CloudFront, ECS)
```

---

## 9. Phased Implementation Roadmap

### Phase 1 — SDK `postMessage` Bridge, CLI Bundler & Electron LAN App
- Refactor SDK client/host communication to support sandboxed iframes via `postMessage` (keeping existing games working), plus Main Controller tracking & per-game menu contract, automatic reconnect state replay, drop-in controller UI components, scoped per-game storage, private phone audio, and the `centerconsole dev` multi-phone simulator.
- Build the CLI bundler (`game.json`, inlined `console.html` & `controller.html`, external `assets/`).
- Build the Electron app (`desktop/`) for macOS & Windows (unsigned Beta builds with in-app update prompts) with all 12 current games pre-bundled (excluding **Match Tap**), sandboxed game runner, Beta header branding, **Settings** modal with **Developer Mode** gating local sideloading, and the on-demand **Ping Controllers** latency tool.
- Build the in-app **Bug Filing UI** (with auto-selection, quick role/platform switches, diagnostics capture, and offline queue).

### Phase 2 — AWS Foundation, Auth, Store & Stripe (Terraform + Lambda)
- Provision DynamoDB, S3, CloudFront, API Gateway, and Lambda with Terraform (`infra/`).
- Implement Google OAuth login flow (web + Electron callback).
- Implement Store catalog, entitlements, Stripe Checkout (paid games + Pro subscription), Stripe Connect (third-party developers), and S3 presigned downloads.
- Wire the website Store deep-link install flow (`centerconsole://install?game=<id>`) and silent background auto-updates in Electron.
- Wire up the Bug Filing backend endpoint + DynamoDB storage + webhook notifications.

### Phase 3 — Pro Mode (Rust Relay + Static Controller Shell)
- Build and deploy the Rust WebSocket relay (`relay/`) behind TLS in AWS.
- Build the static Pro controller shell (`play.<domain>`) loading `controller.html` and `assets/` from S3/CloudFront.
- Integrate Pro mode into Electron (room creation, QR + 4–6 character room code, seamless switching between LAN and Pro).

### Phase 4 — Unified Web App, Self-Service Developer Portal & Docs
- Build the unified web app (`web/`) with consistent Center Console Beta styling: marketing/download page, browsable Store, Developer Portal (uploads, unlisted share links, manual approval queue, Stripe Connect onboarding), and Developer Docs.
- Publish unsigned macOS + Windows Open Beta releases with clear install instructions (and optionally add code signing/notarization + auto-updates when ready).
