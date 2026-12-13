# Clássicos — notes for Claude sessions

Clássicos (chess, Brazilian checkers, dominoes, backgammon) is a Party Games project made from `gametable/template`. Plan and milestones: `docs/DEV_PLAN.md`. The shared baseline is
**`STANDARD.md` in `mytchelcosta/gametable`**. Follow it for structure, CI, relay, seat keys and web security.
Cross-project changes (relay, hub, standard, brand) are coordinated from the Party Games master session.

## This repo
- Static site in `public/` with no build step. `main` deploys to https://classicos.pages.dev and each PR gets a preview URL comment.
- **Engine:** `public/js/game-engine.js` holds all rules and state: one pure module per game (`Chess`, `Checkers`, `Dominoes`, `Backgammon`, exposed as `ClassicRules`) wrapped by `GameEngine` (lobby, seats, gating, bots, payloads). `tests/rules.js` has perft and edge cases; keep it green.
- **Boards:** `public/js/boards.js` draws every board, piece, tile and die (SVG/CSS) and holds the tap-to-move pickers; used by both `tv-app.js` and `phone-app.js`.
- **Theme:** `css/tokens.css`, `css/boards.css`, `css/tv.css`, `css/phone.css`. Lite mode must swap textures for flat colours.
- **Phones:** phones connect through the shared relay `wss://mimelol-relay.mytchelcosta.workers.dev` with `CLS-XXXXXXXX` room codes, every message sealed per seat (`js/seat-crypto.js`, key in the QR `#k=` fragment). Fallbacks are the local Wi-Fi server (`server.js`) and PeerJS.
- **Language:** `public/js/i18n.js` (`pt` and `en`, same keys). `?lang=pt|en` sets the language.
- **Lite mode:** `public/js/fx.js` (Auto / Full / Lite, `html[data-fx]`).
- **Motion (smart TVs):** animations and transitions change only `transform` and `opacity` (no filter, box-shadow, stroke or layout properties). `tests/motion.js` enforces it.
- **Seat PIN (rule 7):** `public/js/pin-lock.js`, optional 4 digits for phoneless seats in dominoes and naval, set in the lobby, kept in host memory only.

## Before every push
- `npm test`: rules, payload secrecy, i18n parity, local-server security, seat crypto.
- `npm run test:fuzz`: hostile phone messages must be ignored and the state must stay valid.
- `node tools/screens.js`: TV + phone screenshots with real phones, 0 page errors and 0 CSP violations.
- `node tools/shared-screen.js`: every game playable on the main screen alone, private info behind the pass-and-play shield (run `PORT=3192 node server.js` first).
- `node tools/seat-e2e.js`: seat keys end to end (run `PORT=3197 node server.js` first).

## Security rules
- **Player text:** every player-supplied string goes through `escapeHtml()` before `innerHTML`.
- **No inline scripts:** no inline `<script>` blocks or `on*=` attributes, because the CSP in `public/_headers` blocks them.
- **Phone actions:** they only enter via `engine.handleSeatAction()`, whitelisted by type and gated by actor and phase. Add a fuzz case for every new action.
- **Phone payloads:** `buildSeatPayload()` sends a seat only its own private data.
- **Seat traffic:** never send it around `sendToSeat()` or `send()`, and never put the seat key in a query string.
- **New hosts:** add them to `connect-src` in `public/_headers`. `server.js` reads the same file.
- **Third-party files:** new vendored libs, fonts or art go in `public/THIRD_PARTY_NOTICES.txt`.
