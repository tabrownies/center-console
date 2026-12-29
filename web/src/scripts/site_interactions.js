const API_BASE_URL =
  window.CENTERCONSOLE_API_URL ?? "https://api.centerconsole.games";
const WAITLIST_ENDPOINT_URL =
  window.CENTERCONSOLE_WAITLIST_URL ?? `${API_BASE_URL}/waitlist`;
const WAITLIST_STORAGE_KEY = "centerconsole_waitlist_email";

function isValidEmailAddress(email) {
  return Boolean(email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email));
}

function getAvailableGamesFromDocument() {
  const dataElement = document.getElementById("center-console-games-data");
  if (!dataElement?.textContent) {
    return [];
  }
  try {
    const parsedGames = JSON.parse(dataElement.textContent);
    return Array.isArray(parsedGames) ? parsedGames : [];
  } catch {
    return [];
  }
}

// Built-in Beta bug report modal on the website
const bugReportButton = document.getElementById("web-bug-button");
bugReportButton?.addEventListener("click", async () => {
  const bugReporterModule = await import("../../../sdk/tools/bug_reporter.ts");
  const currentGameId = bugReportButton.dataset.currentGameId || null;
  const currentGameName = bugReportButton.dataset.currentGameName || null;
  bugReporterModule.openBugReportModal({
    defaultRole: "console",
    defaultTargetType: currentGameId ? "game" : "platform",
    defaultGameId: currentGameId,
    defaultGameName: currentGameName,
    availableGames: getAvailableGamesFromDocument(),
    mode: "web",
    endpointUrl: `${API_BASE_URL}/bugs`,
  });
});

// Optional email waitlist signup (Home page)
const waitlistForm = document.getElementById("waitlist-form");
const waitlistEmailInput = document.getElementById("waitlist-email");
const waitlistSubmitButton = document.getElementById("waitlist-submit");
const waitlistStatusElement = document.getElementById("waitlist-status");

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

  if (waitlistSubmitButton) {
    waitlistSubmitButton.disabled = true;
    waitlistSubmitButton.textContent = "Joining…";
  }
  setWaitlistStatus("Adding you to the list…");

  try {
    await submitWaitlistEmail(email, "web_beta");
  } catch {
    if (waitlistSubmitButton) {
      waitlistSubmitButton.disabled = false;
      waitlistSubmitButton.textContent = "Notify Me";
    }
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

let pendingDownloadAddress = null;

function closeDownloadWaitlistModal() {
  if (!downloadWaitlistModal) return;
  downloadWaitlistModal.hidden = true;
  pendingDownloadAddress = null;
  if (downloadWaitlistErrorElement) {
    downloadWaitlistErrorElement.textContent = "";
  }
}

function triggerFileDownload(downloadAddress) {
  if (!downloadAddress) return;
  const temporaryAnchor = document.createElement("a");
  temporaryAnchor.href = downloadAddress;
  temporaryAnchor.setAttribute("download", "");
  temporaryAnchor.style.display = "none";
  document.body.appendChild(temporaryAnchor);
  temporaryAnchor.click();
  temporaryAnchor.remove();
}

document.querySelectorAll("a[download]").forEach((downloadLink) => {
  downloadLink.addEventListener("click", (event) => {
    if (localStorage.getItem(WAITLIST_STORAGE_KEY)) {
      return;
    }
    if (!downloadWaitlistModal) return;
    event.preventDefault();
    pendingDownloadAddress = downloadLink.getAttribute("href");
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
        'Please enter a valid email address, or click "No thanks, just download".';
    }
    downloadWaitlistEmailInput?.focus();
    return;
  }

  const targetDownloadAddress = pendingDownloadAddress;
  syncWaitlistJoinedState(email);
  void submitWaitlistEmail(email, "web_beta_download").catch(() => {
    // Never block the user's download if the waitlist endpoint is offline
  });
  closeDownloadWaitlistModal();
  triggerFileDownload(targetDownloadAddress);
});

downloadWaitlistSkipButton?.addEventListener("click", () => {
  const targetDownloadAddress = pendingDownloadAddress;
  closeDownloadWaitlistModal();
  triggerFileDownload(targetDownloadAddress);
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

// Screenshot carousel navigation on game detail pages
document.querySelectorAll("[data-screenshot-carousel]").forEach((carousel) => {
  const trackElement = carousel.querySelector("[data-carousel-track]");
  const previousButton = carousel.querySelector("[data-carousel-previous]");
  const nextButton = carousel.querySelector("[data-carousel-next]");
  if (!trackElement || !previousButton || !nextButton) {
    return;
  }

  function getSlideScrollStep() {
    return trackElement.clientWidth;
  }

  previousButton.addEventListener("click", () => {
    const step = getSlideScrollStep();
    if (trackElement.scrollLeft <= 2) {
      trackElement.scrollTo({ left: trackElement.scrollWidth, behavior: "smooth" });
      return;
    }
    trackElement.scrollBy({ left: -step, behavior: "smooth" });
  });

  nextButton.addEventListener("click", () => {
    const step = getSlideScrollStep();
    const maximumScrollLeft = trackElement.scrollWidth - trackElement.clientWidth;
    if (trackElement.scrollLeft >= maximumScrollLeft - 2) {
      trackElement.scrollTo({ left: 0, behavior: "smooth" });
      return;
    }
    trackElement.scrollBy({ left: step, behavior: "smooth" });
  });
});
