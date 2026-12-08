# CenterConsole — Initial Design

## Overview
A local-first party game platform where a host computer is plugged into a TV over HDMI and players join on their smartphones by scanning a QR code pointing to the host's local IP address.

## Scope & First Milestone
- **First target game (for shaping the platform):** *Luigi's Ghost Mansion*–style 2D top-down game.
- **Future games to keep in mind:** *Mafia*, *Wavelength*, *Telestrations*, *UNO*.
- **Out of scope for now:** Game select screen (games launch via CLI), haptics, and video streaming to controllers.

## Architecture: Smart Hub
A central **Host Backend** runs on the TV computer and acts as a fast, opaque message router. Game logic and rendering live in each game's TV frontend.

- **Tech Stack:** TypeScript (Node.js/Bun) initially for fast iteration, with a planned future migration of the backend to **Rust**.
- **Wire Protocol:** Plain WebSockets with a language-agnostic JSON envelope so the Rust backend can be a drop-in replacement without changing any games or clients.

## What the Platform Provides
1. **Host Backend**
   - Serves the active game's TV and phone web bundles over local HTTP.
   - Generates a join QR code for the host's local IP.
   - Manages WebSocket connections, player sessions, and routing of opaque game messages between phones and the TV.
2. **Client SDKs (TypeScript)**
   - **Controller SDK (Phone):** Connects to the host socket and sends/receives typed messages.
   - **TV SDK (Game):** Connects to the host socket, routes messages to/from specific players (or broadcasts), and supports both:
     - **Event listeners (push)** for discrete actions (button presses, joins/disconnects, turn-based events).
     - **State queries (pull)** for continuous input inside a game loop (e.g., joystick axes).
   - **Type Safety:** Both SDKs accept game-defined TypeScript generics (`<PhoneToTV, TVToPhone>`) for end-to-end type safety while keeping payloads completely opaque to the backend.

## What Each Game Provides
1. **TV Frontend:** Static web bundle (HTML/CSS/JS, built with any framework or plain Canvas).
2. **Phone Frontend:** Static web bundle (HTML/CSS/JS) using the Controller SDK—ranging from simple buttons to stateful per-player UIs.
3. **Metadata:** Platform-level info only (e.g., `name`, `minPlayers`, `maxPlayers`, entry points). Message schemas are not declared in metadata.
