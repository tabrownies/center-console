import {
  consumePendingProCheckout,
  createStripeBillingPortalUrl,
  createStripeCheckoutUrl,
  getAuthState,
  refreshAuthState,
  signOut,
  startGoogleSignIn,
} from "./site_auth.js";

const panel = document.getElementById("pro-account-panel");
if (panel) {
  const checkoutBanner = document.getElementById("pro-checkout-banner");
  const statusBadge = document.getElementById("pro-status-badge");
  const subscribeButton = document.getElementById("pro-subscribe-button");
  const manageBillingButton = document.getElementById(
    "pro-manage-billing-button"
  );
  const signedInMeta = document.getElementById("pro-signed-in-meta");
  const userSummaryElement = document.getElementById("pro-user-summary");
  const periodNoteElement = document.getElementById("pro-period-note");
  const signOutButton = document.getElementById("pro-signout-button");
  const errorElement = document.getElementById("pro-account-error");

  function showError(message) {
    if (!errorElement) return;
    if (!message) {
      errorElement.hidden = true;
      errorElement.textContent = "";
      return;
    }
    errorElement.textContent = message;
    errorElement.hidden = false;
  }

  function renderProCard(state) {
    const user = state.user;
    if (state.error) {
      showError(state.error);
    }

    if (!user) {
      if (signedInMeta) signedInMeta.hidden = true;
      if (subscribeButton) {
        subscribeButton.hidden = false;
        subscribeButton.disabled = false;
        subscribeButton.textContent = "Subscribe to Pro →";
      }
      if (manageBillingButton) manageBillingButton.hidden = true;
      if (statusBadge) {
        statusBadge.textContent = "Monthly Subscription";
        statusBadge.classList.remove("pro-badge-active");
        statusBadge.classList.add("pro-badge-yellow");
      }
      return;
    }

    if (signedInMeta) signedInMeta.hidden = false;
    if (userSummaryElement) {
      const label = user.email || user.displayName || "Player";
      userSummaryElement.textContent = `Signed in as ${label}`;
    }

    if (statusBadge) {
      if (user.proOverride) {
        statusBadge.textContent = "Pro · Beta Access";
        statusBadge.classList.remove("pro-badge-yellow");
        statusBadge.classList.add("pro-badge-active");
      } else if (user.proActive) {
        statusBadge.textContent = "Pro Active";
        statusBadge.classList.remove("pro-badge-yellow");
        statusBadge.classList.add("pro-badge-active");
      } else {
        statusBadge.textContent = "Monthly Subscription";
        statusBadge.classList.remove("pro-badge-active");
        statusBadge.classList.add("pro-badge-yellow");
      }
    }

    if (periodNoteElement) {
      if (user.proOverride) {
        periodNoteElement.textContent =
          "Pro remote play is enabled for your account (Open Beta access).";
      } else if (user.proActive && user.proCurrentPeriodEnd) {
        const formattedDate = new Date(
          user.proCurrentPeriodEnd * 1000
        ).toLocaleDateString(undefined, {
          year: "numeric",
          month: "short",
          day: "numeric",
        });
        periodNoteElement.textContent = `Current billing period ends ${formattedDate}.`;
      } else if (user.proActive) {
        periodNoteElement.textContent =
          "Open the Center Console desktop app and sign in to host a Pro room.";
      } else {
        periodNoteElement.textContent = "";
      }
    }

    if (subscribeButton) {
      subscribeButton.hidden = Boolean(user.proActive);
      subscribeButton.disabled = false;
      subscribeButton.textContent = "Subscribe to Pro →";
    }
    if (manageBillingButton) {
      manageBillingButton.hidden = !user.hasStripeCustomer;
    }
  }

  async function launchStripeCheckout() {
    showError("");
    if (subscribeButton) {
      subscribeButton.disabled = true;
      subscribeButton.textContent = "Opening Stripe Checkout…";
    }
    try {
      const checkoutUrl = await createStripeCheckoutUrl();
      location.href = checkoutUrl;
    } catch (error) {
      showError(
        error instanceof Error
          ? error.message
          : "Could not start Stripe Checkout."
      );
      if (subscribeButton) {
        subscribeButton.disabled = false;
        subscribeButton.textContent = "Subscribe to Pro →";
      }
    }
  }

  const searchParameters = new URLSearchParams(location.search);
  const checkoutState = searchParameters.get("checkout");
  if (checkoutBanner && checkoutState === "success") {
    checkoutBanner.textContent =
      "Welcome to Center Console Pro! Your subscription is active—open the desktop app to start a remote room.";
    checkoutBanner.hidden = false;
  } else if (checkoutBanner && checkoutState === "canceled") {
    checkoutBanner.textContent =
      "Checkout was canceled. You can subscribe whenever you're ready.";
    checkoutBanner.hidden = false;
  }

  subscribeButton?.addEventListener("click", () => {
    const state = getAuthState();
    if (!state.token || !state.user) {
      startGoogleSignIn({ pendingCheckout: true });
      return;
    }
    void launchStripeCheckout();
  });

  manageBillingButton?.addEventListener("click", async () => {
    showError("");
    manageBillingButton.disabled = true;
    manageBillingButton.textContent = "Opening Billing Portal…";
    try {
      const portalUrl = await createStripeBillingPortalUrl();
      location.href = portalUrl;
    } catch (error) {
      showError(
        error instanceof Error
          ? error.message
          : "Could not open Stripe Billing Portal."
      );
      manageBillingButton.disabled = false;
      manageBillingButton.textContent = "Manage Subscription";
    }
  });

  signOutButton?.addEventListener("click", () => {
    showError("");
    signOut();
  });

  window.addEventListener("cc-auth-changed", (event) => {
    renderProCard(event.detail);
  });

  void refreshAuthState().then(async (state) => {
    renderProCard(state);
    if (consumePendingProCheckout() && state.user && !state.user.proActive) {
      await launchStripeCheckout();
    }
  });
}
