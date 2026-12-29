import { openBugReportModal } from "./bug_reporter.js";

const API_BASE_URL =
  window.CENTERCONSOLE_API_URL ?? "https://api.centerconsole.games";
const WAITLIST_ENDPOINT_URL =
  window.CENTERCONSOLE_WAITLIST_URL ?? `${API_BASE_URL}/waitlist`;
// Replace with your live Stripe Payment Link ("Customer chooses what to pay")
const STRIPE_TIP_JAR_URL =
  window.CENTERCONSOLE_TIP_URL ?? "https://buy.stripe.com/centerconsole-pizza";
const TOKEN_STORAGE_KEY = "centerconsole_beta_token";
const WAITLIST_STORAGE_KEY = "centerconsole_waitlist_email";

document.querySelectorAll("[data-stripe-tip-link]").forEach((anchor) => {
  anchor.setAttribute("href", STRIPE_TIP_JAR_URL);
});

document
  .querySelectorAll('#view-download a[href^="#download-"]')
  .forEach((downloadLink) => {
    downloadLink.addEventListener("click", () => {
      const tipMessage = document.getElementById("download-tip-message");
      if (tipMessage) {
        tipMessage.textContent =
          "Thanks for downloading! While it finishes, consider buying the dev a pizza for game night via Stripe—completely optional, always free on LAN.";
      }
    });
  });

const PREINSTALLED_BETA_GAMES = [
  {
    id: "blufftionary",
    name: "Blufftionary",
    tagline:
      "Invent fake definitions for obscure real words, fool your friends, and spot the truth!",
    minimumPlayers: 2,
    maximumPlayers: 10,
    accent: "#2563eb",
    priceCents: 0,
  },
  {
    id: "chicken-chase",
    name: "Chicken Chase",
    tagline:
      "3D ranch chase — cowboys on the TV vs. a sneaky chicken on their phone!",
    minimumPlayers: 2,
    maximumPlayers: 5,
    accent: "#facc15",
    priceCents: 0,
  },
  {
    id: "cut-the-wire",
    name: "Cut the Wire!",
    tagline: "Snip a wire, hold your breath, and pray it doesn't go KABOOM!",
    minimumPlayers: 2,
    maximumPlayers: 10,
    accent: "#ef4444",
    priceCents: 0,
  },
  {
    id: "ghost-mansion",
    name: "Ghost Mansion",
    tagline: "Hunt the invisible ghost with your flashlights.",
    minimumPlayers: 2,
    maximumPlayers: 9,
    accent: "#a855f7",
    priceCents: 0,
  },
  {
    id: "last-word",
    name: "Last Word",
    tagline:
      "Shout answers to hold the bar — first to 15 seconds wins, unless someone calls your word!",
    minimumPlayers: 2,
    maximumPlayers: 12,
    accent: "#e63946",
    priceCents: 0,
  },
  {
    id: "ninja-monkeys",
    name: "Bamboo Ninja Monkeys",
    tagline:
      "Track invisible ninja monkeys by water ripples, footprints, and flying shurikens.",
    minimumPlayers: 2,
    maximumPlayers: 8,
    accent: "#22c55e",
    priceCents: 0,
  },
  {
    id: "picture-this",
    name: "Picture This!",
    tagline: "Draw, guess, and watch every sketchbook derail.",
    minimumPlayers: 3,
    maximumPlayers: 12,
    accent: "#f472b6",
    priceCents: 0,
  },
  {
    id: "rock-paper-scissors",
    name: "Rock Paper Scissors",
    tagline: "Survival vs. CPU or up to 128-player bracket showdown.",
    minimumPlayers: 2,
    maximumPlayers: 128,
    accent: "#2563eb",
    priceCents: 0,
  },
  {
    id: "same-page",
    name: "Same Page",
    tagline: "Give clever clues and get the room on the same wavelength.",
    minimumPlayers: 3,
    maximumPlayers: 12,
    accent: "#facc15",
    priceCents: 0,
  },
  {
    id: "sumo-penguins",
    name: "SUMO Penguins",
    tagline: "Slingshot your penguins and knock rivals off the ice.",
    minimumPlayers: 2,
    maximumPlayers: 8,
    accent: "#38bdf8",
    priceCents: 0,
  },
  {
    id: "tanks",
    name: "Tabletop Tanks",
    tagline:
      "Top-down wooden tank battles in PvP Arena or 100-mission Campaign!",
    minimumPlayers: 1,
    maximumPlayers: 8,
    accent: "#f59e0b",
    priceCents: 0,
  },
  {
    id: "water-balloon-brawl",
    name: "Water Balloon Brawl",
    tagline:
      "Blend into the poolside crowd and soak your rivals in 90s arcade chaos.",
    minimumPlayers: 2,
    maximumPlayers: 8,
    accent: "#fb923c",
    priceCents: 0,
  },
];

const FEATURED_HOME_GAME_IDS = new Set([
  "water-balloon-brawl",
  "picture-this",
  "cut-the-wire",
  "blufftionary",
  "chicken-chase",
  "tanks",
]);

const VALID_VIEWS = new Set([
  "home",
  "download",
  "catalog",
  "privacy",
  "terms",
]);

let authToken = localStorage.getItem(TOKEN_STORAGE_KEY) || "";
let lastUploadedGameId = null;
let availableCatalogGames = [...PREINSTALLED_BETA_GAMES];

// Capture OAuth token returned in URL hash
if (location.hash.startsWith("#token=")) {
  authToken = decodeURIComponent(location.hash.slice("#token=".length));
  localStorage.setItem(TOKEN_STORAGE_KEY, authToken);
  history.replaceState(null, "", location.pathname + location.search);
}

function escapeHtml(text) {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function renderGameCard(game, options = {}) {
  const showInstallAction = Boolean(options.showInstallAction);
  const gameId = game.id ?? game.gameId ?? "";
  const priceLabel =
    game.priceCents > 0 ? `$${(game.priceCents / 100).toFixed(2)}` : "Free";
  const installHref = `centerconsole://install?game=${encodeURIComponent(gameId)}`;
  return `
    <article class="game-card" style="--accent:${escapeHtml(game.accent || "#38bdf8")}">
      <div class="cartridge-cap">
        <div class="cartridge-ridges"><span></span><span></span></div>
        <span class="players-tag">${game.minimumPlayers ?? 2}–${game.maximumPlayers ?? 8} players · ${priceLabel}</span>
      </div>
      <div class="cartridge-body">
        <div class="game-title">${escapeHtml(game.name)}</div>
        <p class="muted" style="font-size:0.9rem;">${escapeHtml(game.tagline || "Party game on Center Console.")}</p>
        ${
          showInstallAction && gameId
            ? `<div class="card-actions"><a class="pill-button active" href="${installHref}">Install in App</a></div>`
            : ""
        }
      </div>
    </article>
  `;
}

function normalizeViewName(viewName) {
  if (viewName === "store") return "catalog";
  return VALID_VIEWS.has(viewName) ? viewName : "home";
}

function switchView(viewName, updateHash = true) {
  const normalizedView = normalizeViewName(viewName);
  document.querySelectorAll(".view-section").forEach((section) => {
    section.classList.toggle("active", section.id === `view-${normalizedView}`);
  });
  document.querySelectorAll("nav [data-view]").forEach((button) => {
    button.classList.toggle("active", button.dataset.view === normalizedView);
  });
  if (updateHash && location.hash !== `#${normalizedView}`) {
    history.replaceState(null, "", `#${normalizedView}`);
  }
  if (normalizedView === "catalog") {
    void loadStoreCatalog();
  }
}

function syncViewFromHash() {
  const rawHash = location.hash.replace(/^#/, "").trim().toLowerCase();
  if (rawHash === "store" || VALID_VIEWS.has(rawHash)) {
    switchView(rawHash, false);
  }
}

document.querySelectorAll("[data-view]").forEach((element) => {
  element.addEventListener("click", (event) => {
    event.preventDefault();
    switchView(element.dataset.view);
    window.scrollTo({ top: 0, behavior: "instant" });
  });
});

window.addEventListener("hashchange", syncViewFromHash);

syncViewFromHash();

const authButtons = Array.from(document.querySelectorAll(".auth-action-button"));
function syncAuthButtons() {
  for (const button of authButtons) {
    button.textContent = authToken ? "Signed In (Sign Out)" : "Sign in with Google";
  }
}
syncAuthButtons();

for (const button of authButtons) {
  button.addEventListener("click", () => {
    if (authToken) {
      authToken = "";
      localStorage.removeItem(TOKEN_STORAGE_KEY);
      syncAuthButtons();
    } else {
      location.href = `${API_BASE_URL}/auth/google/start?client=web`;
    }
  });
}

async function loadStoreCatalog() {
  const grid = document.getElementById("store-games-grid");
  try {
    const response = await fetch(`${API_BASE_URL}/store/games`);
    if (!response.ok) throw new Error("offline");
    const data = await response.json();
    const games = data.games?.length ? data.games : PREINSTALLED_BETA_GAMES;
    availableCatalogGames = games;
    grid.innerHTML = games
      .map((game) => renderGameCard(game, { showInstallAction: true }))
      .join("");
  } catch {
    grid.innerHTML = PREINSTALLED_BETA_GAMES.map((game) =>
      renderGameCard(game, { showInstallAction: true })
    ).join("");
  }
}

document
  .getElementById("upgrade-pro-button")
  ?.addEventListener("click", async () => {
    if (!authToken) {
      location.href = `${API_BASE_URL}/auth/google/start?client=web`;
      return;
    }
    const response = await fetch(`${API_BASE_URL}/billing/checkout/pro`, {
      method: "POST",
      headers: { Authorization: `Bearer ${authToken}` },
    });
    const data = await response.json();
    if (data.checkoutUrl) location.href = data.checkoutUrl;
    else alert(data.error || "Could not start Pro checkout.");
  });

document
  .getElementById("stripe-connect-button")
  ?.addEventListener("click", async () => {
    if (!authToken) {
      alert("Sign in with Google first to set up Stripe Connect payouts.");
      return;
    }
    const response = await fetch(
      `${API_BASE_URL}/developer/stripe-connect/onboard`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${authToken}` },
      }
    );
    const data = await response.json();
    if (data.onboardingUrl) location.href = data.onboardingUrl;
    else alert(data.error || "Could not start Stripe Connect onboarding.");
  });

document
  .getElementById("developer-upload-form")
  ?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const status = document.getElementById("dev-status");
    if (!authToken) {
      status.textContent = "Please sign in with Google before uploading.";
      return;
    }

    const consoleFile = document.getElementById("dev-console-file").files[0];
    const controllerFile =
      document.getElementById("dev-controller-file").files[0];
    if (!consoleFile || !controllerFile) return;

    const payload = {
      gameId: document.getElementById("dev-game-id").value.trim(),
      name: document.getElementById("dev-game-name").value.trim(),
      version: document.getElementById("dev-game-version").value.trim(),
      priceCents: Number(document.getElementById("dev-game-price").value || 0),
      minimumPlayers: Number(
        document.getElementById("dev-min-players").value || 2
      ),
      maximumPlayers: Number(
        document.getElementById("dev-max-players").value || 8
      ),
      maximumLatencyMilliseconds: document.getElementById("dev-max-latency")
        .value
        ? Number(document.getElementById("dev-max-latency").value)
        : undefined,
      accent: document.getElementById("dev-accent").value.trim() || "#38bdf8",
      tagline: document.getElementById("dev-tagline").value.trim(),
    };

    status.textContent = "Registering unlisted game & requesting S3 upload URLs…";
    try {
      const response = await fetch(`${API_BASE_URL}/developer/games`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(payload),
      });
      const data = await response.json();
      if (!response.ok) {
        status.textContent = data.error || "Upload registration failed.";
        return;
      }

      const manifestBlob = new Blob([JSON.stringify(payload, null, 2)], {
        type: "application/json",
      });
      await Promise.all([
        fetch(data.uploadUrls.manifestUploadUrl, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: manifestBlob,
        }),
        fetch(data.uploadUrls.consoleHtmlUploadUrl, {
          method: "PUT",
          headers: { "Content-Type": "text/html; charset=utf-8" },
          body: consoleFile,
        }),
        fetch(data.uploadUrls.controllerHtmlUploadUrl, {
          method: "PUT",
          headers: { "Content-Type": "text/html; charset=utf-8" },
          body: controllerFile,
        }),
      ]);

      lastUploadedGameId = data.game.gameId;
      document.getElementById("dev-submit-review-button").disabled = false;
      status.textContent = `Uploaded! Unlisted share link: ${data.shareUrl}`;
    } catch (error) {
      status.textContent = `Upload error: ${error instanceof Error ? error.message : "network error"}`;
    }
  });

document
  .getElementById("dev-submit-review-button")
  ?.addEventListener("click", async () => {
    if (!lastUploadedGameId || !authToken) return;
    const status = document.getElementById("dev-status");
    const response = await fetch(
      `${API_BASE_URL}/developer/games/${encodeURIComponent(lastUploadedGameId)}/submit-review`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${authToken}` },
      }
    );
    status.textContent = response.ok
      ? "Submitted for manual Store review!"
      : "Could not submit for review.";
  });

// Built-in Beta bug report modal on the web app
document.getElementById("web-bug-button").addEventListener("click", () => {
  openBugReportModal({
    defaultRole: "console",
    defaultTargetType: "platform",
    availableGames: availableCatalogGames.map((game) => ({
      id: game.id ?? game.gameId,
      name: game.name,
      version: game.version,
    })),
    mode: "web",
    endpointUrl: `${API_BASE_URL}/bugs`,
  });
});

// Optional email waitlist signup
const waitlistForm = document.getElementById("waitlist-form");
const waitlistEmailInput = document.getElementById("waitlist-email");
const waitlistSubmitButton = document.getElementById("waitlist-submit");
const waitlistStatusElement = document.getElementById("waitlist-status");

function isValidEmailAddress(email) {
  return Boolean(email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email));
}

function setWaitlistStatus(message, statusClass = "") {
  if (!waitlistStatusElement) return;
  waitlistStatusElement.textContent = message;
  waitlistStatusElement.classList.remove("success", "error");
  if (statusClass) {
    waitlistStatusElement.classList.add(statusClass);
  }
}

function syncWaitlistJoinedState(email) {
  localStorage.setItem(WAITLIST_STORAGE_KEY, email);
  if (waitlistEmailInput) {
    waitlistEmailInput.value = email;
  }
  if (waitlistSubmitButton) {
    waitlistSubmitButton.textContent = "On the List";
    waitlistSubmitButton.disabled = false;
  }
  setWaitlistStatus(
    "You're on the list! We'll email you about new games and Pro remote play.",
    "success"
  );
}

async function submitWaitlistEmail(email, source = "web_beta") {
  const response = await fetch(WAITLIST_ENDPOINT_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email,
      source,
      createdAtIso: new Date().toISOString(),
    }),
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  syncWaitlistJoinedState(email);
}

const savedWaitlistEmail = localStorage.getItem(WAITLIST_STORAGE_KEY);
if (savedWaitlistEmail) {
  syncWaitlistJoinedState(savedWaitlistEmail);
}

waitlistForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const email = waitlistEmailInput?.value.trim() ?? "";
  if (!isValidEmailAddress(email)) {
    setWaitlistStatus("Please enter a valid email address.", "error");
    return;
  }

  waitlistSubmitButton.disabled = true;
  waitlistSubmitButton.textContent = "Joining…";
  setWaitlistStatus("Adding you to the list…");

  try {
    await submitWaitlistEmail(email, "web_beta");
  } catch {
    waitlistSubmitButton.disabled = false;
    waitlistSubmitButton.textContent = "Notify Me";
    setWaitlistStatus(
      "We couldn't reach the signup server right now. Please try again in a moment.",
      "error"
    );
  }
});

// Optional pre-download email signup modal
const downloadWaitlistModal = document.getElementById(
  "download-waitlist-modal"
);
const downloadWaitlistForm = document.getElementById("download-waitlist-form");
const downloadWaitlistEmailInput = document.getElementById(
  "download-waitlist-email"
);
const downloadWaitlistErrorElement = document.getElementById(
  "download-waitlist-error"
);
const downloadWaitlistCloseButton = document.getElementById(
  "download-waitlist-close"
);
const downloadWaitlistSkipButton = document.getElementById(
  "download-waitlist-skip"
);

let pendingDownloadHref = null;

function closeDownloadWaitlistModal() {
  if (!downloadWaitlistModal) return;
  downloadWaitlistModal.hidden = true;
  pendingDownloadHref = null;
  if (downloadWaitlistErrorElement) {
    downloadWaitlistErrorElement.textContent = "";
  }
}

function triggerFileDownload(href) {
  if (!href) return;
  const temporaryAnchor = document.createElement("a");
  temporaryAnchor.href = href;
  temporaryAnchor.setAttribute("download", "");
  temporaryAnchor.style.display = "none";
  document.body.appendChild(temporaryAnchor);
  temporaryAnchor.click();
  temporaryAnchor.remove();
}

document
  .querySelectorAll("#view-home a[download], #view-download a[download]")
  .forEach((downloadLink) => {
    downloadLink.addEventListener("click", (event) => {
      if (localStorage.getItem(WAITLIST_STORAGE_KEY)) {
        return;
      }
      if (!downloadWaitlistModal) return;
      event.preventDefault();
      pendingDownloadHref = downloadLink.getAttribute("href");
      if (downloadWaitlistErrorElement) {
        downloadWaitlistErrorElement.textContent = "";
      }
      downloadWaitlistModal.hidden = false;
      downloadWaitlistEmailInput?.focus();
    });
  });

downloadWaitlistForm?.addEventListener("submit", (event) => {
  event.preventDefault();
  const email = downloadWaitlistEmailInput?.value.trim() ?? "";
  if (!isValidEmailAddress(email)) {
    if (downloadWaitlistErrorElement) {
      downloadWaitlistErrorElement.textContent =
        "Please enter a valid email address, or click \"No thanks, just download\".";
    }
    downloadWaitlistEmailInput?.focus();
    return;
  }

  const targetDownloadHref = pendingDownloadHref;
  syncWaitlistJoinedState(email);
  void submitWaitlistEmail(email, "web_beta_download").catch(() => {
    // Never block the user's download if the waitlist endpoint is offline
  });
  closeDownloadWaitlistModal();
  triggerFileDownload(targetDownloadHref);
});

downloadWaitlistSkipButton?.addEventListener("click", () => {
  const targetDownloadHref = pendingDownloadHref;
  closeDownloadWaitlistModal();
  triggerFileDownload(targetDownloadHref);
});

downloadWaitlistCloseButton?.addEventListener("click", () => {
  closeDownloadWaitlistModal();
});

downloadWaitlistModal?.addEventListener("click", (event) => {
  if (event.target === downloadWaitlistModal) {
    closeDownloadWaitlistModal();
  }
});

document.addEventListener("keydown", (event) => {
  if (
    event.key === "Escape" &&
    downloadWaitlistModal &&
    !downloadWaitlistModal.hidden
  ) {
    closeDownloadWaitlistModal();
  }
});
