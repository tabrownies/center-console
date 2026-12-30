# Center Console Pro Relay (Rust)

Ultra-lightweight WebSocket forwarding pipe for Center Console Pro remote sessions.
All session state (Main Controller, player queues, latency pings, lobby game selection, reconnect state replay) lives in the host's `SessionHub`—the relay only authenticates hosts, manages 6-character room codes, and forwards envelopes.

## Guardrails & Behavior
- Verifies host Pro subscription JWT (`RELAY_JWT_SECRET`) before allocating a 6-character room code (validation accepts 5–6 unambiguous alphanumeric characters).
- Enforces **1 active room per Pro account** (opening a new room closes any stale room).
- Keeps a room + code alive for **60 seconds** on host disconnect so Electron can auto-reconnect without kicking phones out.
- Enforces `MAXIMUM_PLAYERS_PER_ROOM = 32`, `MAXIMUM_MESSAGE_BYTES = 16 KB`, `MAXIMUM_MESSAGES_PER_SECOND = 60`, and 30-minute idle cleanup.

## Local Development
```bash
RELAY_JWT_SECRET=dev-secret ALLOW_DEV_TOKENS=true cargo run
```
