import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("centerConsoleDesktop", {
  getBootstrapState: () => ipcRenderer.invoke("desktop:get-bootstrap-state"),
  selectGame: (gameId: string | null) =>
    ipcRenderer.invoke("desktop:select-game", gameId),
  pingControllers: () => ipcRenderer.invoke("desktop:ping-controllers"),
  sideloadGameDirectory: () =>
    ipcRenderer.invoke("desktop:sideload-game-directory"),
  submitBugReport: (report: unknown) =>
    ipcRenderer.invoke("desktop:submit-bug-report", report),
  getSettings: () => ipcRenderer.invoke("desktop:get-settings"),
  updateSettings: (partialSettings: unknown) =>
    ipcRenderer.invoke("desktop:update-settings", partialSettings),
  clearCache: () => ipcRenderer.invoke("desktop:clear-cache"),
  openDevTools: () => ipcRenderer.invoke("desktop:open-devtools"),
  openExternalUrl: (url: string) =>
    ipcRenderer.invoke("desktop:open-external-url", url),
  gameStorageRequest: (request: {
    gameId: string;
    operation: "get" | "set" | "delete" | "list";
    key?: string;
    value?: unknown;
  }) => ipcRenderer.invoke("desktop:game-storage-request", request),
  sendConsoleBridgeMessage: (message: unknown) =>
    ipcRenderer.send("desktop:console-bridge-to-host", message),
  onHostBridgeMessage: (callback: (message: unknown) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, message: unknown) =>
      callback(message);
    ipcRenderer.on("desktop:host-bridge-to-console", listener);
    return () => {
      ipcRenderer.removeListener("desktop:host-bridge-to-console", listener);
    };
  },
  onActiveGameReloaded: (callback: (payload: unknown) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: unknown) =>
      callback(payload);
    ipcRenderer.on("desktop:active-game-reloaded", listener);
    return () => {
      ipcRenderer.removeListener("desktop:active-game-reloaded", listener);
    };
  },
  onMenuAction: (callback: (action: string) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, action: string) =>
      callback(action);
    ipcRenderer.on("desktop:menu-action", listener);
    return () => {
      ipcRenderer.removeListener("desktop:menu-action", listener);
    };
  },
  onReturnToLobby: (callback: () => void) => {
    const listener = () => callback();
    ipcRenderer.on("desktop:return-to-lobby", listener);
    return () => {
      ipcRenderer.removeListener("desktop:return-to-lobby", listener);
    };
  },
  onSelectGameRequested: (callback: (gameId: string) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, gameId: string) =>
      callback(gameId);
    ipcRenderer.on("desktop:select-game-requested", listener);
    return () => {
      ipcRenderer.removeListener("desktop:select-game-requested", listener);
    };
  },
});
