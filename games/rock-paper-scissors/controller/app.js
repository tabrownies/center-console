import { createControllerClient } from "/sdk/controller.js";
import { mountMainControllerMenuButton } from "/sdk/controller/main_menu_button.js";
import { preventMobileZoom } from "/sdk/controller/touch.js";
import {
  renderBattleAnimationMarkup,
  renderThrowSvg,
  THROW_METADATA,
} from "/assets/artwork.js";

const controller = createControllerClient();

const statusView = document.getElementById("status-view");
const statusBadge = document.getElementById("status-badge");
const statusHeadline = document.getElementById("status-headline");
const statusSubtitle = document.getElementById("status-subtitle");
const statusBattleSlot = document.getElementById("status-battle-slot");
const changeNameButton = document.getElementById("change-name-button");

const pickView = document.getElementById("pick-view");
const pickRoundLabel = document.getElementById("pick-round-label");
const pickOpponentLabel = document.getElementById("pick-opponent-label");
const pickTimerElement = document.getElementById("pick-timer");
const cpuLockedBanner = document.getElementById("cpu-locked-banner");
const throwButtonsGrid = document.getElementById("throw-buttons-grid");

const lockedView = document.getElementById("locked-view");
const lockedSubtitle = document.getElementById("locked-subtitle");

const beatView = document.getElementById("beat-view");
const phoneBeatWord = document.getElementById("phone-beat-word");

const resultView = document.getElementById("result-view");
const resultCard = document.getElementById("result-card");
const resultHeadline = document.getElementById("result-headline");
const resultBattleSlot = document.getElementById("result-battle-slot");
const resultSummary = document.getElementById("result-summary");

const mainMenuModal = document.getElementById("main-menu-modal");
const mainMenuStartButton = document.getElementById("main-menu-start");
const mainMenuToggleModeButton = document.getElementById("main-menu-toggle-mode");
const mainMenuLobbyButton = document.getElementById("main-menu-lobby");
const mainMenuLauncherButton = document.getElementById("main-menu-launcher");
const mainMenuCloseButton = document.getElementById("main-menu-close");

// Block pinch/double-click zoom on the document without intercepting `touchstart` on the
// throw buttons (suppressing `touchstart` cancels synthetic `click` events on iOS/Android).
preventMobileZoom([], { doubleClick: true });

let playerName = null;
let countdownTimer = null;
let hasLockedCurrentPick = false;
let currentScreen = "lobby";
let currentLobbyMode = "vs_computer";

function syncMainMenuButtons() {
  const isLobby = currentScreen === "lobby";
  const isChampion = currentScreen === "champion";
  mainMenuStartButton.classList.toggle("hidden", !isLobby && !isChampion);
  mainMenuStartButton.textContent = isChampion ? "Play Again" : "Start Showdown";
  mainMenuToggleModeButton.classList.toggle("hidden", !isLobby);
  mainMenuToggleModeButton.textContent =
    currentLobbyMode === "tournament"
      ? "Mode: Tournament (Switch)"
      : "Mode: Vs. Computer (Switch)";
  mainMenuLobbyButton.classList.toggle("hidden", isLobby);
}

function openMainMenu() {
  syncMainMenuButtons();
  mainMenuModal.classList.remove("hidden");
}

function closeMainMenu() {
  mainMenuModal.classList.add("hidden");
}

mountMainControllerMenuButton({
  controller,
  onOpenMenu: openMainMenu,
});

controller.onMainControllerChange((isMainController) => {
  if (!isMainController) {
    closeMainMenu();
  }
});

mainMenuStartButton.addEventListener("click", () => {
  controller.send({
    type: currentScreen === "champion" ? "main_play_again" : "main_start_game",
  });
  closeMainMenu();
});

mainMenuToggleModeButton.addEventListener("click", () => {
  const nextMode =
    currentLobbyMode === "tournament" ? "vs_computer" : "tournament";
  controller.send({ type: "main_set_mode", mode: nextMode });
});

mainMenuLobbyButton.addEventListener("click", () => {
  controller.send({ type: "main_return_to_lobby" });
  closeMainMenu();
});

mainMenuLauncherButton.addEventListener("click", () => {
  closeMainMenu();
  controller.returnToLauncher();
});

mainMenuCloseButton.addEventListener("click", closeMainMenu);

mainMenuModal.addEventListener("click", (event) => {
  if (event.target === mainMenuModal) {
    closeMainMenu();
  }
});

function showView(targetView) {
  statusView.classList.toggle("hidden", targetView !== statusView);
  pickView.classList.toggle("hidden", targetView !== pickView);
  lockedView.classList.toggle("hidden", targetView !== lockedView);
  beatView.classList.toggle("hidden", targetView !== beatView);
  resultView.classList.toggle("hidden", targetView !== resultView);
}

function clearCountdownTimer() {
  if (countdownTimer !== null) {
    clearInterval(countdownTimer);
    countdownTimer = null;
  }
}

function startPickTimer(deadlineMilliseconds) {
  clearCountdownTimer();
  const update = () => {
    const remainingSeconds = Math.max(
      0,
      Math.ceil((deadlineMilliseconds - Date.now()) / 1000)
    );
    pickTimerElement.textContent = `${remainingSeconds}s`;
    pickTimerElement.classList.toggle("urgent", remainingSeconds <= 3);
    if (remainingSeconds <= 0) {
      clearCountdownTimer();
    }
  };
  update();
  countdownTimer = setInterval(update, 200);
}

function renderThrowButtons(availableChoices) {
  const isFiveWay = availableChoices.length > 3;
  throwButtonsGrid.classList.toggle("five-way", isFiveWay);

  throwButtonsGrid.innerHTML = availableChoices
    .map((choice) => {
      const metadata = THROW_METADATA[choice];
      const accentStyle = isFiveWay
        ? `border-top-color: ${metadata.color};`
        : `border-left-color: ${metadata.color};`;
      return `
        <button
          type="button"
          class="throw-button"
          data-choice="${choice}"
          style="${accentStyle}"
        >
          <span class="throw-button-icon">${renderThrowSvg(choice)}</span>
          <span class="throw-button-label">${metadata.label}</span>
        </button>
      `;
    })
    .join("");
}

throwButtonsGrid.addEventListener("click", (event) => {
  if (hasLockedCurrentPick) return;
  const button = event.target.closest(".throw-button");
  if (!button) return;

  const choice = button.dataset.choice;
  if (!choice) return;

  hasLockedCurrentPick = true;
  clearCountdownTimer();
  controller.vibrate(25);
  controller.send({ type: "throw", choice });

  lockedSubtitle.textContent =
    "Keep your screen secret — waiting for the reveal beat...";
  showView(lockedView);
});

changeNameButton.addEventListener("click", () => {
  controller.promptName();
});

controller.onNameChange((name) => {
  playerName = name;
  if (name && !statusView.classList.contains("hidden")) {
    statusHeadline.textContent = `Ready, ${name}!`;
    changeNameButton.classList.remove("hidden");
  }
});

controller.onMessage((message) => {
  if (!message || typeof message !== "object") return;

  switch (message.type) {
    case "lobby": {
      clearCountdownTimer();
      hasLockedCurrentPick = false;
      currentScreen = "lobby";
      currentLobbyMode = message.mode === "tournament" ? "tournament" : "vs_computer";
      syncMainMenuButtons();
      document.body.classList.toggle(
        "lizard-spock-active",
        Boolean(message.lizardSpockEnabled)
      );
      statusBadge.textContent = message.lizardSpockEnabled
        ? "ROCK PAPER SCISSORS LIZARD SPOCK"
        : "ROCK PAPER SCISSORS";
      statusHeadline.textContent = playerName
        ? `Ready, ${playerName}!`
        : "In the Lobby";
      statusSubtitle.textContent =
        message.mode === "tournament"
          ? `Tournament Bracket (${message.playerCount ?? 0} joined) — watch the TV to begin!`
          : `Vs. Computer (${message.playerCount ?? 0} joined) — watch the TV to begin!`;
      statusBattleSlot.classList.add("hidden");
      changeNameButton.classList.toggle("hidden", !playerName);
      showView(statusView);
      return;
    }

    case "pick": {
      hasLockedCurrentPick = false;
      currentScreen = "playing";
      syncMainMenuButtons();
      document.body.classList.toggle(
        "lizard-spock-active",
        Boolean(message.lizardSpockEnabled)
      );
      pickRoundLabel.textContent = message.roundLabel ?? "YOUR THROW";
      pickOpponentLabel.textContent = `vs ${message.opponentName ?? "Opponent"}`;
      cpuLockedBanner.classList.toggle("hidden", !message.computerLocked);
      renderThrowButtons(
        message.availableChoices ?? ["rock", "paper", "scissors"]
      );
      if (message.deadlineMilliseconds) {
        startPickTimer(message.deadlineMilliseconds);
      }
      controller.vibrate(20);
      showView(pickView);
      return;
    }

    case "reveal_beat": {
      clearCountdownTimer();
      phoneBeatWord.textContent = message.word ?? "SHOOT!";
      phoneBeatWord.classList.toggle("final-beat", Boolean(message.isFinalBeat));
      phoneBeatWord.style.animation = "none";
      void phoneBeatWord.offsetWidth;
      phoneBeatWord.style.animation = "";

      if (message.isFinalBeat) {
        controller.vibrate([70, 40, 120]);
      } else {
        controller.vibrate(35);
      }
      showView(beatView);
      return;
    }

    case "match_result": {
      clearCountdownTimer();
      resultCard.classList.remove("win", "loss", "redo");
      if (message.isRedo) {
        resultCard.classList.add("redo");
      } else if (message.didAdvance) {
        resultCard.classList.add("win");
      } else {
        resultCard.classList.add("loss");
      }

      resultHeadline.textContent = message.headline ?? "RESULT";
      resultBattleSlot.innerHTML = renderBattleAnimationMarkup({
        winningChoice: message.winningChoice,
        losingChoice: message.losingChoice,
        animation: message.animation,
        headline: "",
        summary: "",
        compact: false,
      });
      resultSummary.textContent = message.summary ?? "";
      showView(resultView);
      return;
    }

    case "spectator_result": {
      clearCountdownTimer();
      currentScreen = "playing";
      syncMainMenuButtons();
      statusBadge.textContent = "CENTER STAGE";
      statusHeadline.textContent = message.headline ?? "SHOWDOWN!";
      statusSubtitle.textContent = message.summary ?? "";
      statusBattleSlot.innerHTML = renderBattleAnimationMarkup({
        winningChoice: message.winningChoice,
        losingChoice: message.losingChoice,
        animation: message.animation,
        headline: "",
        summary: "",
        compact: false,
      });
      statusBattleSlot.classList.remove("hidden");
      changeNameButton.classList.add("hidden");
      showView(statusView);
      return;
    }

    case "spectating": {
      clearCountdownTimer();
      currentScreen = "playing";
      syncMainMenuButtons();
      statusBadge.textContent = "ARENA LIVE";
      statusHeadline.textContent = message.headline ?? "Watching Arena";
      statusSubtitle.textContent =
        message.subtitle ?? "Look at the TV for the live showdown!";
      statusBattleSlot.classList.add("hidden");
      changeNameButton.classList.add("hidden");
      showView(statusView);
      return;
    }

    case "champion": {
      clearCountdownTimer();
      currentScreen = "champion";
      syncMainMenuButtons();
      statusBadge.textContent = "ARENA CHAMPION";
      statusHeadline.textContent = message.championName ?? "Champion!";
      statusSubtitle.textContent = message.subtitle ?? "Match complete!";
      statusBattleSlot.classList.add("hidden");
      changeNameButton.classList.add("hidden");
      controller.vibrate([80, 50, 80, 50, 180]);
      showView(statusView);
      return;
    }
  }
});
