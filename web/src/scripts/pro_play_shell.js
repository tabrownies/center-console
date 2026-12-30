const root = document.getElementById("pro-play-root");

if (root) {
  const defaultRelayUrl =
    root.dataset.relayWsUrl || "wss://relay.centerconsole.games";
  const defaultApiUrl =
    root.dataset.apiBaseUrl || "https://api.centerconsole.games";
  const defaultBundlesUrl =
    root.dataset.bundlesBaseUrl || "https://centerconsole.games/bundles";

  const queryParameters = new URLSearchParams(location.search);
  const relayWebSocketUrl = (
    queryParameters.get("relay") || defaultRelayUrl
  ).replace(/\/+$/, "");
  const apiBaseUrl = defaultApiUrl.replace(/\/+$/, "");
  const bundlesBaseUrl = defaultBundlesUrl.replace(/\/+$/, "");

  const joinCard = document.getElementById("join-card");
  const lobbyCard = document.getElementById("lobby-card");
  const joinForm = document.getElementById("join-room-form");
  const roomCodeInput = document.getElementById("room-code-input");
  const playerNameInput = document.getElementById("player-name-input");
  const joinErrorBanner = document.getElementById("join-error-banner");
  const joinSubmitButton = document.getElementById("join-submit-button");
  const statusPill = document.getElementById("pro-status-pill");
  const bugButton = document.getElementById("pro-bug-button");
  const lobbyHeading = document.getElementById("lobby-heading");
  const lobbyRoomCodePill = document.getElementById("lobby-room-code-pill");
  const lobbySubtitle = document.getElementById("lobby-subtitle");
  const lobbyRoster = document.getElementById("lobby-roster");
  const lobbyGamesSection = document.getElementById("lobby-games-section");
  const lobbyGamesList = document.getElementById("lobby-games-list");
  const leaveRoomButton = document.getElementById("leave-room-button");
  const controllerStage = document.getElementById("controller-stage");
  const controllerFrame = document.getElementById("controller-sandbox-frame");
  const reconnectOverlay = document.getElementById("reconnect-overlay");

  const initialCode = (
    queryParameters.get("roomCode") ||
    queryParameters.get("room") ||
    ""
  )
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 6);

  if (initialCode && roomCodeInput) {
    roomCodeInput.value = initialCode;
  }

  try {
    const savedName = localStorage.getItem("cc_player_name");
    if (savedName && playerNameInput && !playerNameInput.value) {
      playerNameInput.value = savedName.slice(0, 20);
    }
  } catch {
    // ignore
  }

  const playerId = (() => {
    try {
      const existing = sessionStorage.getItem("cc_pro_player_id");
      if (existing) return existing;
      const generated = `p_${Math.random().toString(36).slice(2, 8)}`;
      sessionStorage.setItem("cc_pro_player_id", generated);
      return generated;
    } catch {
      return `p_${Math.random().toString(36).slice(2, 8)}`;
    }
  })();

  let socket = null;
  let activeRoomCode = "";
  let currentPlayerName = "";
  let currentGameId = null;
  let currentGameName = null;
  let isMainController = false;
  let launcherGames = [];
  let launcherPlayers = [];
  let intentionallyLeft = false;
  let reconnectTimer = null;
  let reconnectAttempts = 0;
  let wakePongTimer = null;

  function setStatus(text, tone = "") {
    if (!statusPill) return;
    statusPill.textContent = text;
    statusPill.classList.remove("connected", "warning");
    if (tone) statusPill.classList.add(tone);
  }

  function setJoinError(message) {
    if (!joinErrorBanner) return;
    if (!message) {
      joinErrorBanner.hidden = true;
      joinErrorBanner.textContent = "";
      return;
    }
    joinErrorBanner.textContent = message;
    joinErrorBanner.hidden = false;
  }

  function setReconnectBanner(message) {
    if (!reconnectOverlay) return;
    if (!message) {
      reconnectOverlay.classList.remove("visible");
      reconnectOverlay.textContent = "";
      return;
    }
    reconnectOverlay.textContent = message;
    reconnectOverlay.classList.add("visible");
  }

  function sendToRelay(payload) {
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(payload));
    }
  }

  function postToControllerIframe(message) {
    controllerFrame?.contentWindow?.postMessage(message, "*");
  }

  function injectControllerCsp(html, assetBaseUrl) {
    const cleanBase = assetBaseUrl.replace(/\/+$/, "");
    const cspMeta = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data: blob: ${cleanBase}/; media-src 'self' data: blob: ${cleanBase}/; font-src 'self' data:; connect-src 'none';" />`;
    const baseTag = `<base href="${cleanBase}/" />`;
    let output = html;
    output = output.replace(
      /<html(\s|>)/i,
      (_match, suffix) =>
        `<html data-cc-bridge="postmessage" data-cc-player-id="${playerId}"${suffix}`
    );
    if (/<head[^>]*>/i.test(output)) {
      return output.replace(
        /<head([^>]*)>/i,
        (_match, attributes) => `<head${attributes}>${cspMeta}${baseTag}`
      );
    }
    return `${cspMeta}${baseTag}${output}`;
  }

  async function mountGameController(gameId, bundleBaseUrl) {
    currentGameId = gameId || null;
    if (!gameId) {
      currentGameName = null;
      controllerStage?.classList.remove("active");
      if (controllerFrame) controllerFrame.srcdoc = "";
      renderLobby();
      sendToRelay({ kind: "controller_ready" });
      return;
    }

    const matchedGame = launcherGames.find((entry) => entry.id === gameId);
    currentGameName = matchedGame?.name || gameId;

    const resolvedBase = (
      bundleBaseUrl || `${bundlesBaseUrl}/${encodeURIComponent(gameId)}`
    ).replace(/\/+$/, "");

    setReconnectBanner(`Loading ${currentGameName}…`);
    try {
      const response = await fetch(`${resolvedBase}/controller.html`);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const rawHtml = await response.text();
      if (controllerFrame) {
        controllerFrame.srcdoc = injectControllerCsp(rawHtml, resolvedBase);
      }
      controllerStage?.classList.add("active");
      setReconnectBanner("");
    } catch (error) {
      setReconnectBanner(
        `Could not load ${currentGameName}: ${error instanceof Error ? error.message : "network error"}`
      );
    }
  }

  function renderLobby() {
    if (lobbyRoomCodePill) {
      lobbyRoomCodePill.textContent = activeRoomCode;
    }
    if (lobbyHeading) {
      lobbyHeading.textContent = currentPlayerName
        ? `Ready, ${currentPlayerName}`
        : "In Lobby";
    }
    if (lobbySubtitle) {
      lobbySubtitle.textContent = isMainController
        ? "Pick any game below or wait for the host to launch on the TV."
        : "Waiting for the host or Main Controller to pick a game…";
    }

    if (lobbyRoster) {
      lobbyRoster.innerHTML = "";
      const entries =
        launcherPlayers.length > 0
          ? launcherPlayers
          : currentPlayerName
            ? [{ playerId, name: currentPlayerName }]
            : [];
      for (const player of entries) {
        const pill = document.createElement("span");
        pill.className = `roster-pill${player.playerId === playerId ? " me" : ""}`;
        pill.textContent = player.name || "Player";
        lobbyRoster.appendChild(pill);
      }
    }

    if (lobbyGamesSection && lobbyGamesList) {
      const showPicker = isMainController && launcherGames.length > 0;
      lobbyGamesSection.hidden = !showPicker;
      if (showPicker) {
        lobbyGamesList.innerHTML = "";
        for (const game of launcherGames) {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "lobby-game-button";
          button.style.borderLeft = `6px solid ${game.launcher?.accent || "#38bdf8"}`;

          const left = document.createElement("div");
          const title = document.createElement("div");
          title.className = "lobby-game-title";
          title.textContent = game.name || game.id;
          const meta = document.createElement("div");
          meta.className = "lobby-game-meta";
          meta.textContent = `${game.minimumPlayers ?? 2}–${game.maximumPlayers ?? 8} players`;
          left.append(title, meta);

          const arrow = document.createElement("span");
          arrow.style.fontWeight = "900";
          arrow.textContent = "Play →";

          button.append(left, arrow);
          button.addEventListener("click", () => {
            sendToRelay({ kind: "launcher_select_game", gameId: game.id });
          });
          lobbyGamesList.appendChild(button);
        }
      }
    }
  }

  function handleHostToPlayerMessage(message) {
    if (!message || typeof message !== "object") return;

    // Relay control envelopes
    if (message.kind === "room_joined") {
      reconnectAttempts = 0;
      setStatus(`Room ${message.roomCode}`, "connected");
      setReconnectBanner("");
      if (joinCard) joinCard.hidden = true;
      if (lobbyCard) lobbyCard.hidden = false;
      if (currentPlayerName) {
        sendToRelay({ kind: "set_name", name: currentPlayerName });
      }
      if (message.gameId) {
        if (
          message.gameId === currentGameId &&
          controllerStage?.classList.contains("active")
        ) {
          postToControllerIframe({
            __ccBridge: true,
            channel: "connection",
            connected: true,
          });
          sendToRelay({ kind: "controller_ready" });
        } else {
          void mountGameController(message.gameId, message.bundleBaseUrl);
        }
      } else {
        void mountGameController(null, null);
      }
      return;
    }

    if (message.kind === "game_switch") {
      void mountGameController(
        message.gameId ?? null,
        message.bundleBaseUrl ?? null
      );
      return;
    }

    if (message.kind === "host_reconnecting") {
      setStatus("Host reconnecting…", "warning");
      setReconnectBanner("Host connection blipped—waiting for host to reconnect…");
      postToControllerIframe({
        __ccBridge: true,
        channel: "connection",
        connected: false,
      });
      return;
    }

    if (message.kind === "host_reconnected") {
      setStatus(`Room ${activeRoomCode}`, "connected");
      setReconnectBanner("");
      postToControllerIframe({
        __ccBridge: true,
        channel: "connection",
        connected: true,
      });
      sendToRelay({ kind: "controller_ready" });
      return;
    }

    if (message.kind === "room_closed") {
      intentionallyLeft = true;
      leaveToJoinForm("The host closed this Pro room.");
      return;
    }

    if (message.kind === "error") {
      intentionallyLeft = true;
      leaveToJoinForm(message.message || "Could not join room.");
      return;
    }

    // Standard SessionHub HostToPlayerMessage envelopes
    if (message.kind === "main_controller") {
      isMainController = Boolean(message.isMainController);
      if (!currentGameId) {
        renderLobby();
      }
    } else if (
      message.kind === "game_message" &&
      message.payload &&
      message.payload.type === "launcher_state"
    ) {
      launcherPlayers = Array.isArray(message.payload.players)
        ? message.payload.players
        : [];
      launcherGames = Array.isArray(message.payload.games)
        ? message.payload.games
        : [];
      if (typeof message.payload.mainControllerPlayerId === "string") {
        isMainController = message.payload.mainControllerPlayerId === playerId;
      }
      if (!currentGameId) {
        renderLobby();
      }
      return;
    } else if (message.kind === "pong") {
      if (wakePongTimer !== null) {
        clearTimeout(wakePongTimer);
        wakePongTimer = null;
      }
      return;
    } else if (message.kind === "latency_ping") {
      sendToRelay({
        kind: "latency_pong",
        pingId: message.pingId,
        sentAtMilliseconds: message.sentAtMilliseconds,
      });
      return;
    }

    // Forward standard protocol messages into the mounted game controller iframe
    if (currentGameId) {
      postToControllerIframe({
        __ccBridge: true,
        channel: "controller",
        message,
      });
    }
  }

  function leaveToJoinForm(errorMessage = "") {
    if (reconnectTimer !== null) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (socket) {
      const oldSocket = socket;
      socket = null;
      try {
        oldSocket.close();
      } catch {
        // ignore
      }
    }
    currentGameId = null;
    currentGameName = null;
    isMainController = false;
    launcherGames = [];
    launcherPlayers = [];
    controllerStage?.classList.remove("active");
    if (controllerFrame) controllerFrame.srcdoc = "";
    setReconnectBanner("");
    setStatus("Not connected");
    if (lobbyCard) lobbyCard.hidden = true;
    if (joinCard) joinCard.hidden = false;
    if (joinSubmitButton) {
      joinSubmitButton.disabled = false;
      joinSubmitButton.textContent = "Join Room →";
    }
    setJoinError(errorMessage);
  }

  function connectToRelay() {
    if (!activeRoomCode) return;
    if (reconnectTimer !== null) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    setStatus("Connecting…", "warning");
    const wsUrl = `${relayWebSocketUrl}/ws/player?roomCode=${encodeURIComponent(activeRoomCode)}&id=${encodeURIComponent(playerId)}`;
    const activeSocket = new WebSocket(wsUrl);
    socket = activeSocket;

    activeSocket.addEventListener("message", (event) => {
      if (socket !== activeSocket) return;
      let parsed;
      try {
        parsed = JSON.parse(String(event.data));
      } catch {
        return;
      }
      handleHostToPlayerMessage(parsed);
    });

    activeSocket.addEventListener("close", () => {
      if (socket !== activeSocket) return;
      socket = null;
      if (intentionallyLeft) return;

      reconnectAttempts += 1;
      const delayMilliseconds = Math.min(8_000, 1_000 * reconnectAttempts);
      setStatus("Reconnecting…", "warning");
      setReconnectBanner("Connection dropped—reconnecting…");
      postToControllerIframe({
        __ccBridge: true,
        channel: "connection",
        connected: false,
      });
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        if (!intentionallyLeft) {
          connectToRelay();
        }
      }, delayMilliseconds);
    });
  }

  window.addEventListener("message", (event) => {
    if (event.source !== controllerFrame?.contentWindow) return;
    const data = event.data;
    if (!data || data.__ccBridge !== true) return;

    if (data.channel === "controller") {
      sendToRelay(data.message);
    } else if (data.channel === "action" && data.action === "ready") {
      sendToRelay({ kind: "controller_ready" });
    } else if (data.channel === "action" && data.action === "open_bug_report") {
      void openProBugDialog(data.payload?.role || "controller");
    }
  });

  async function openProBugDialog(defaultRole) {
    const { openBugReportModal } = await import(
      "../../../sdk/tools/bug_reporter.ts"
    );
    openBugReportModal({
      defaultRole: isMainController ? "main_controller" : defaultRole,
      defaultTargetType: currentGameId ? "game" : "platform",
      defaultGameId: currentGameId,
      defaultGameName: currentGameName,
      defaultSection: "Pro Remote Play",
      availableGames: launcherGames.map((entry) => ({
        id: entry.id,
        name: entry.name || entry.id,
      })),
      mode: "pro",
      onSubmit: async (payload) => {
        await fetch(`${apiBaseUrl}/bugs`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
      },
    });
  }

  roomCodeInput?.addEventListener("input", () => {
    roomCodeInput.value = roomCodeInput.value
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "")
      .slice(0, 6);
  });

  joinForm?.addEventListener("submit", (event) => {
    event.preventDefault();
    const code = (roomCodeInput?.value || "")
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "");
    const name = (playerNameInput?.value || "").trim().slice(0, 20);

    if (code.length < 5 || code.length > 6) {
      setJoinError("Please enter a valid 6-character room code.");
      return;
    }
    if (!name) {
      setJoinError("Please enter your name.");
      return;
    }

    try {
      localStorage.setItem("cc_player_name", name);
    } catch {
      // ignore
    }

    setJoinError("");
    intentionallyLeft = false;
    activeRoomCode = code;
    currentPlayerName = name;
    if (joinSubmitButton) {
      joinSubmitButton.disabled = true;
      joinSubmitButton.textContent = "Connecting…";
    }
    connectToRelay();
  });

  leaveRoomButton?.addEventListener("click", () => {
    intentionallyLeft = true;
    leaveToJoinForm("");
  });

  bugButton?.addEventListener("click", () => {
    void openProBugDialog("controller");
  });

  // Detect half-open WebSockets after iOS/Android screen lock & wake
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    if (intentionallyLeft || !activeRoomCode) return;
    if (
      !socket ||
      socket.readyState === WebSocket.CLOSED ||
      socket.readyState === WebSocket.CLOSING
    ) {
      connectToRelay();
      return;
    }
    if (socket.readyState === WebSocket.OPEN && wakePongTimer === null) {
      const checkedSocket = socket;
      sendToRelay({ kind: "ping" });
      wakePongTimer = setTimeout(() => {
        wakePongTimer = null;
        if (socket === checkedSocket) {
          try {
            checkedSocket.close();
          } catch {
            // ignore
          }
        }
      }, 2_500);
    }
  });
}
