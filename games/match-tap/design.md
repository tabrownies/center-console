# Match Tap

A fast picture-matching card game where every pair of circular cards shares **exactly one** matching picture.

## Image Packs & Default Deck
- Ships with **57 built-in colorful SVG icons** (`console/default_icons.js`), ready for full 8-per-card play out of the box.
- Supports **custom image packs** stored in `assets/packs/<pack-id>/` (gitignored so personal photos never enter git).
- Players can create packs and upload/resize images directly from the lobby via the **Image Pack Wizard**, or drop folders of images straight into `assets/packs/<pack-name>/` for automatic discovery.
- If a custom pack has fewer images than the selected card tier requires (31 for 6/card, 57 for 8/card), built-in default icons automatically top up the remaining slots.

## Game Modes
1. **Solo Speed** — Single player in the hot seat clearing a chosen deck size as fast as possible with per-card split times.
2. **Card Race** — Everyone races to empty their deck first (plays until the Top 3 finish).
3. **Timed Blitz** — Score as many matches as possible before time runs out, with a live progress graph.
