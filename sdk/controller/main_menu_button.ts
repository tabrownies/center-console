export interface MainControllerMenuButtonOptions {
  controller: {
    isMainController(): boolean;
    onMainControllerChange(
      callback: (isMainController: boolean) => void
    ): () => void;
  };
  onOpenMenu: () => void;
  label?: string;
}

export interface MainControllerMenuButtonHandle {
  setVisible: (visible: boolean) => void;
  destroy: () => void;
}

const MAIN_MENU_BUTTON_ID = "cc-main-controller-menu-button";

/**
 * Mount a reserved, consistent corner button for the Main Controller to open
 * the active game's custom menu (which should include a "Back to Game Launcher"
 * button calling `controller.returnToLauncher()`).
 *
 * Automatically hides itself for non-main controllers and updates dynamically
 * if Main Controller ownership transfers.
 */
export function mountMainControllerMenuButton(
  options: MainControllerMenuButtonOptions
): MainControllerMenuButtonHandle {
  if (typeof document === "undefined") {
    return { setVisible: () => {}, destroy: () => {} };
  }

  const existing = document.getElementById(MAIN_MENU_BUTTON_ID);
  if (existing) existing.remove();

  let visible = true;

  const button = document.createElement("button");
  button.id = MAIN_MENU_BUTTON_ID;
  button.type = "button";
  button.dataset.ccMainMenuButton = "true";
  button.textContent = options.label ?? "☰ Menu";
  button.setAttribute("aria-label", "Open game menu");

  const syncVisibility = () => {
    const isShown = visible && options.controller.isMainController();
    button.style.display = isShown ? "inline-flex" : "none";
    document.documentElement.classList.toggle("cc-main-menu-visible", isShown);
    document.documentElement.style.setProperty(
      "--cc-main-menu-clearance",
      isShown ? "104px" : "0px"
    );
  };

  Object.assign(button.style, {
    position: "fixed",
    top: "max(10px, env(safe-area-inset-top))",
    right: "max(12px, env(safe-area-inset-right))",
    zIndex: "9998",
    padding: "7px 13px",
    borderRadius: "10px",
    border: "2.5px solid #18181b",
    boxShadow: "2.5px 2.5px 0 #18181b",
    background: "#ffcf56",
    color: "#18181b",
    fontFamily: '"Avenir Next", ui-rounded, system-ui, -apple-system, sans-serif',
    fontSize: "0.84rem",
    fontWeight: "900",
    cursor: "pointer",
    touchAction: "manipulation",
    alignItems: "center",
    gap: "6px",
  });
  syncVisibility();

  const handleClick = () => {
    options.onOpenMenu();
  };
  button.addEventListener("click", handleClick);

  const appendButton = () => {
    if (!button.isConnected && document.body) {
      document.body.appendChild(button);
    }
  };
  if (document.body) {
    appendButton();
  } else {
    document.addEventListener("DOMContentLoaded", appendButton, { once: true });
  }

  const unsubscribe = options.controller.onMainControllerChange(() => {
    syncVisibility();
  });

  return {
    setVisible: (nextVisible: boolean) => {
      visible = Boolean(nextVisible);
      syncVisibility();
    },
    destroy: () => {
      unsubscribe();
      button.removeEventListener("click", handleClick);
      button.remove();
      document.documentElement.classList.remove("cc-main-menu-visible");
      document.documentElement.style.removeProperty("--cc-main-menu-clearance");
    },
  };
}
