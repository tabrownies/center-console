# Ghost Mansion — Gameplay Design

## Overview
A 2–8 player asymmetrical top-down stealth game. One randomly chosen **Ghost** hunts the remaining **Seekers** inside a darkened mansion arena before the round timer expires.

## Screens & Visibility
- **Console (TV):** Shows the darkened mansion floor plan, lit by seekers' flashlight cones. The ghost is invisible unless caught in a flashlight beam, charging their attack, or briefly revealed by periodic lightning flashes. Also displays Ghost HP, round timer, and the `/qr.svg` join code in the lobby.
- **All Controllers (Phones):** Every phone displays the same top-down map plus a virtual joystick and 1 action button 
  - **Ghost's phone:** Shows the ghost's own position, all seekers, and their flashlight cones.
  - **Seeker's phone:** Hides the ghost (unless revealed). Pulses a **purple glow** around the screen edge when the ghost is nearby (faster/stronger = closer). Turns **red** when downed and **green** on win.

## Controls
- **Left Joystick:** Move (and aim flashlight for seekers).
- **Action Button (`a`):**
  - **Seeker:** Toggle/hold flashlight.
  - **Ghost:** Hold to charge up the vortex attack.

## Mechanics & Configurable Parameters
All timings live in a single `CONFIG` object for easy tuning:

### Seekers
- **Flashlight:**
  - Max duration: `10s`
  - Recharge rate: `0.25x` (quarter speed while off)
  - Minimum on-time: `0.5s` (once turned on, stays on for at least `0.5s`)
  - Shining on the ghost reveals it and drains its HP.
- **Reviving:** Shining a flashlight on a downed teammate for `7.5s` revives them.

### Ghost
- **HP:** Starts at `100`.
- **Touch Attack:** Touching a seeker immediately downs them.
- **Charge-Up Attack:** Holding the action button charges up over time (revealing the ghost on the TV while charging) and creates danger zones around seekers—staying inside when it triggers downs them.

## Match Flow & Win Conditions
- **Lobby:** Players scan `/qr.svg` to join. The person at the TV clicks **Start Game** (requires ≥ 2 players) and **Play Again** after a round ends.
- **Seekers Win:** Ghost HP reaches `0`.
- **Ghost Wins:** All seekers are downed.
- **Draw:** Round timer (`5:00`) expires.
