const STYLE_ELEMENT_ID = "cc-launcher-game-picker-styles";

export interface LauncherGamePickerItem {
  id: string;
  name?: string;
  minimumPlayers?: number;
  maximumPlayers?: number;
  launcher?: {
    accent?: string;
  };
}

export interface LauncherGamePickerOptions {
  container: HTMLElement;
  games: LauncherGamePickerItem[];
  onSelectGame: (gameId: string) => void;
}

const LAUNCHER_GAME_PICKER_STYLES = `
.cc-launcher-games-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
  max-height: 240px;
  overflow-y: auto;
  padding-right: 2px;
}

.cc-launcher-game-button {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 12px;
  border: 2.5px solid #18181b;
  box-shadow: 2.5px 2.5px 0 #18181b;
  background: #f5efe2;
  color: #18181b;
  font-family: inherit;
  font-size: 0.92rem;
  font-weight: 900;
  text-align: left;
  cursor: pointer;
  touch-action: manipulation;
  transition:
    transform 100ms ease,
    box-shadow 100ms ease;
}

.cc-launcher-game-button:active {
  transform: translate(2px, 2px);
  box-shadow: 1px 1px 0 #18181b;
}

.cc-launcher-game-left {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.cc-launcher-game-dot {
  width: 12px;
  height: 12px;
  border-radius: 999px;
  border: 2px solid #18181b;
  flex-shrink: 0;
}

.cc-launcher-game-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cc-launcher-game-players {
  font-size: 0.74rem;
  font-weight: 800;
  color: #57534e;
  flex-shrink: 0;
}
`;

export function ensureLauncherGamePickerStyles(): void {
  if (typeof document === "undefined") return;
  if (document.getElementById(STYLE_ELEMENT_ID)) return;

  const styleElement = document.createElement("style");
  styleElement.id = STYLE_ELEMENT_ID;
  styleElement.textContent = LAUNCHER_GAME_PICKER_STYLES;
  document.head.appendChild(styleElement);
}

/**
 * Renders the unified Main Controller game selection list used by both
 * Local (LAN) and Pro controller lobbies.
 */
export function renderLauncherGamePicker({
  container,
  games,
  onSelectGame,
}: LauncherGamePickerOptions): void {
  ensureLauncherGamePickerStyles();
  container.classList.add("cc-launcher-games-list");
  container.innerHTML = "";

  for (const game of games) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "cc-launcher-game-button";

    const leftContainer = document.createElement("span");
    leftContainer.className = "cc-launcher-game-left";

    const dotElement = document.createElement("span");
    dotElement.className = "cc-launcher-game-dot";
    dotElement.style.background = game.launcher?.accent || "#38bdf8";

    const nameElement = document.createElement("span");
    nameElement.className = "cc-launcher-game-name";
    nameElement.textContent = game.name || game.id;

    leftContainer.append(dotElement, nameElement);

    const playersElement = document.createElement("span");
    playersElement.className = "cc-launcher-game-players";
    const minimumPlayers = game.minimumPlayers ?? 2;
    const maximumPlayers = game.maximumPlayers ?? 8;
    playersElement.textContent = `${minimumPlayers}–${maximumPlayers}p`;

    button.append(leftContainer, playersElement);
    button.addEventListener("click", () => {
      onSelectGame(game.id);
    });
    container.appendChild(button);
  }
}
