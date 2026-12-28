import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("centerConsoleDesktop", {
  getBootstrapState: () => ipcRenderer.invoke("desktop:get-bootstrap-state"),
  selectGame: (gameId: string | null) =>
    ipcRenderer.invoke("desktop:select-game", gameId),
  pingControllers: () => ipcRenderer.invoke("desktop:ping-controllers"),
  setConnectionMode: (mode: "lan" | "pro") =>
    ipcRenderer.invoke("desktop:set-connection-mode", mode),
  sideloadGameDirectory: () =>
    ipcRenderer.invoke("desktop:sideload-game-directory"),
  submitBugReport: (report: unknown) =>
    ipcRenderer.invoke("desktop:submit-bug-report", report),
  fetchStoreCatalog: () => ipcRenderer.invoke("desktop:fetch-store-catalog"),
  installStoreGame: (gameId: string) =>
    ipcRenderer.invoke("desktop:install-store-game", gameId),
  uninstallGame: (gameId: string) =>
    ipcRenderer.invoke("desktop:uninstall-game", gameId),
  getSettings: () => ipcRenderer.invoke("desktop:get-settings"),
  updateSettings: (partialSettings: unknown) =>
    ipcRenderer.invoke("desktop:update-settings", partialSettings),
  openLibraryFolder: () => ipcRenderer.invoke("desktop:open-library-folder"),
  clearCache: () => ipcRenderer.invoke("desktop:clear-cache"),
  openDevTools: () => ipcRenderer.invoke("desktop:open-devtools"),
  startGoogleSignIn: () => ipcRenderer.invoke("desktop:start-google-sign-in"),
  signOut: () => ipcRenderer.invoke("desktop:sign-out"),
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
  onProStateChange: (callback: (state: unknown) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, state: unknown) =>
      callback(state);
    ipcRenderer.on("desktop:pro-state-change", listener);
    return () => {
      ipcRenderer.removeListener("desktop:pro-state-change", listener);
    };
  },
  onAuthChange: (callback: (auth: unknown) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, auth: unknown) =>
      callback(auth);
    ipcRenderer.on("desktop:auth-change", listener);
    return () => {
      ipcRenderer.removeListener("desktop:auth-change", listener);
    };
  },
  onLibraryChange: (callback: (update: unknown) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, update: unknown) =>
      callback(update);
    ipcRenderer.on("desktop:library-change", listener);
    return () => {
      ipcRenderer.removeListener("desktop:library-change", listener);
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
