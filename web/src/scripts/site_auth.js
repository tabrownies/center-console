const SESSION_TOKEN_STORAGE_KEY = "cc_pro_session_token";
const PENDING_CHECKOUT_STORAGE_KEY = "cc_pro_pending_checkout";
const RETURN_PATH_STORAGE_KEY = "cc_auth_return_path";

let cachedState = {
  loaded: false,
  token: null,
  user: null,
  error: null,
};
let inflightRefreshPromise = null;

function getConfiguredApiBaseUrl() {
  const headerControl = document.getElementById("header-account-control");
  const proPanel = document.getElementById("pro-account-panel");
  const rawUrl =
    headerControl?.dataset.apiBaseUrl ||
    proPanel?.dataset.apiBaseUrl ||
    "https://api.centerconsole.games";
  return rawUrl.replace(/\/+$/, "");
}

function readStoredToken() {
  if (location.hash.startsWith("#")) {
    const hashParameters = new URLSearchParams(location.hash.slice(1));
    const callbackToken = hashParameters.get("token");
    if (callbackToken) {
      try {
        localStorage.setItem(SESSION_TOKEN_STORAGE_KEY, callbackToken);
      } catch {
        // ignore storage restrictions
      }
      history.replaceState(null, "", `${location.pathname}${location.search}`);
      return callbackToken;
    }
  }

  try {
    return localStorage.getItem(SESSION_TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeStoredToken(token) {
  try {
    if (token) {
      localStorage.setItem(SESSION_TOKEN_STORAGE_KEY, token);
    } else {
      localStorage.removeItem(SESSION_TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore storage restrictions
  }
}

function emitAuthStateChanged() {
  window.dispatchEvent(
    new CustomEvent("cc-auth-changed", { detail: { ...cachedState } })
  );
}

export function getAuthState() {
  return { ...cachedState };
}

export function setPendingProCheckout(pending) {
  try {
    if (pending) {
      sessionStorage.setItem(PENDING_CHECKOUT_STORAGE_KEY, "1");
    } else {
      sessionStorage.removeItem(PENDING_CHECKOUT_STORAGE_KEY);
    }
  } catch {
    // ignore
  }
}

export function consumePendingProCheckout() {
  try {
    const isPending =
      sessionStorage.getItem(PENDING_CHECKOUT_STORAGE_KEY) === "1";
    sessionStorage.removeItem(PENDING_CHECKOUT_STORAGE_KEY);
    return isPending;
  } catch {
    return false;
  }
}

export function startGoogleSignIn({ pendingCheckout = false } = {}) {
  setPendingProCheckout(pendingCheckout);
  try {
    if (!pendingCheckout && location.pathname !== "/pro") {
      sessionStorage.setItem(
        RETURN_PATH_STORAGE_KEY,
        `${location.pathname}${location.search}`
      );
    } else {
      sessionStorage.removeItem(RETURN_PATH_STORAGE_KEY);
    }
  } catch {
    // ignore
  }
  const apiBaseUrl = getConfiguredApiBaseUrl();
  location.href = `${apiBaseUrl}/auth/google/start?client=web`;
}

export function signOut() {
  setPendingProCheckout(false);
  writeStoredToken(null);
  cachedState = {
    loaded: true,
    token: null,
    user: null,
    error: null,
  };
  emitAuthStateChanged();
}

export async function refreshAuthState({ force = false } = {}) {
  if (inflightRefreshPromise && !force) {
    return inflightRefreshPromise;
  }

  inflightRefreshPromise = (async () => {
    const apiBaseUrl = getConfiguredApiBaseUrl();
    const token = readStoredToken();
    if (!token) {
      cachedState = {
        loaded: true,
        token: null,
        user: null,
        error: null,
      };
      emitAuthStateChanged();
      return { ...cachedState };
    }

    try {
      const response = await fetch(`${apiBaseUrl}/auth/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.status === 401) {
        writeStoredToken(null);
        cachedState = {
          loaded: true,
          token: null,
          user: null,
          error: null,
        };
        emitAuthStateChanged();
        return { ...cachedState };
      }
      if (!response.ok) {
        throw new Error(`Unable to load account (${response.status})`);
      }
      const data = await response.json();
      const latestToken = data.token || token;
      writeStoredToken(latestToken);
      cachedState = {
        loaded: true,
        token: latestToken,
        user: data.user ?? null,
        error: null,
      };
      emitAuthStateChanged();

      // If user signed in from another page (not starting checkout), return them there
      try {
        const returnPath = sessionStorage.getItem(RETURN_PATH_STORAGE_KEY);
        if (
          returnPath &&
          returnPath.startsWith("/") &&
          returnPath !== location.pathname &&
          sessionStorage.getItem(PENDING_CHECKOUT_STORAGE_KEY) !== "1"
        ) {
          sessionStorage.removeItem(RETURN_PATH_STORAGE_KEY);
          location.replace(returnPath);
        }
      } catch {
        // ignore
      }

      return { ...cachedState };
    } catch (error) {
      cachedState = {
        loaded: true,
        token: null,
        user: null,
        error:
          error instanceof Error
            ? error.message
            : "Could not reach the Center Console account service.",
      };
      emitAuthStateChanged();
      return { ...cachedState };
    } finally {
      inflightRefreshPromise = null;
    }
  })();

  return inflightRefreshPromise;
}

export async function createStripeCheckoutUrl() {
  const { token } = cachedState;
  if (!token) {
    throw new Error("Sign in required");
  }
  const apiBaseUrl = getConfiguredApiBaseUrl();
  const response = await fetch(`${apiBaseUrl}/billing/pro/checkout`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await response.json();
  if (!response.ok || !data.url) {
    throw new Error(data.error || "Could not start Stripe Checkout.");
  }
  return data.url;
}

export async function createStripeBillingPortalUrl() {
  const { token } = cachedState;
  if (!token) {
    throw new Error("Sign in required");
  }
  const apiBaseUrl = getConfiguredApiBaseUrl();
  const response = await fetch(`${apiBaseUrl}/billing/pro/portal`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await response.json();
  if (!response.ok || !data.url) {
    throw new Error(data.error || "Could not open Stripe Billing Portal.");
  }
  return data.url;
}

function initializeHeaderAccountMenu() {
  const container = document.getElementById("header-account-control");
  if (!container) return;

  const signInButton = document.getElementById("header-signin-button");
  const accountButton = document.getElementById("header-account-button");
  const accountDropdown = document.getElementById("header-account-dropdown");
  const accountName = document.getElementById("header-account-name");
  const accountEmail = document.getElementById("header-account-email");
  const accountPlanBadge = document.getElementById("header-account-plan-badge");
  const manageButton = document.getElementById("header-manage-billing-button");
  const upgradeLink = document.getElementById("header-upgrade-pro-link");
  const signOutButton = document.getElementById("header-signout-button");
  const dropdownError = document.getElementById("header-account-error");

  function setDropdownOpen(open) {
    if (!accountDropdown || !accountButton) return;
    accountDropdown.hidden = !open;
    accountButton.setAttribute("aria-expanded", String(open));
    if (open && dropdownError) {
      dropdownError.hidden = true;
      dropdownError.textContent = "";
    }
  }

  function renderHeaderState(state) {
    const user = state.user;
    if (!user) {
      if (signInButton) signInButton.hidden = false;
      if (accountButton) accountButton.hidden = true;
      setDropdownOpen(false);
      return;
    }

    if (signInButton) signInButton.hidden = true;
    if (accountButton) {
      accountButton.hidden = false;
      accountButton.classList.toggle("pro-account-active", Boolean(user.proActive));
    }
    if (accountName) {
      accountName.textContent = user.displayName || "Player";
    }
    if (accountEmail) {
      accountEmail.textContent = user.email || "";
    }
    if (accountPlanBadge) {
      if (user.proOverride) {
        accountPlanBadge.textContent = "Pro · Beta Access";
        accountPlanBadge.classList.add("pro-badge-active");
      } else if (user.proActive) {
        accountPlanBadge.textContent = "Center Console Pro";
        accountPlanBadge.classList.add("pro-badge-active");
      } else {
        accountPlanBadge.textContent = "Center Console Free";
        accountPlanBadge.classList.remove("pro-badge-active");
      }
    }
    if (manageButton) {
      manageButton.hidden = !user.hasStripeCustomer;
    }
    if (upgradeLink) {
      upgradeLink.hidden = Boolean(user.proActive);
    }
  }

  signInButton?.addEventListener("click", () => {
    startGoogleSignIn({ pendingCheckout: false });
  });

  accountButton?.addEventListener("click", (event) => {
    event.stopPropagation();
    const isCurrentlyOpen = accountDropdown && !accountDropdown.hidden;
    setDropdownOpen(!isCurrentlyOpen);
  });

  manageButton?.addEventListener("click", async () => {
    if (dropdownError) {
      dropdownError.hidden = true;
      dropdownError.textContent = "";
    }
    manageButton.disabled = true;
    manageButton.textContent = "Opening Billing Portal…";
    try {
      const portalUrl = await createStripeBillingPortalUrl();
      location.href = portalUrl;
    } catch (error) {
      if (dropdownError) {
        dropdownError.textContent =
          error instanceof Error
            ? error.message
            : "Could not open Billing Portal.";
        dropdownError.hidden = false;
      }
      manageButton.disabled = false;
      manageButton.textContent = "Manage Subscription";
    }
  });

  signOutButton?.addEventListener("click", () => {
    signOut();
    setDropdownOpen(false);
  });

  document.addEventListener("click", (event) => {
    if (
      accountDropdown &&
      !accountDropdown.hidden &&
      !container.contains(event.target)
    ) {
      setDropdownOpen(false);
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && accountDropdown && !accountDropdown.hidden) {
      setDropdownOpen(false);
    }
  });

  window.addEventListener("cc-auth-changed", (event) => {
    renderHeaderState(event.detail);
  });

  void refreshAuthState();
}

initializeHeaderAccountMenu();
