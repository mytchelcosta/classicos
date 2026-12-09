# Clássicos — development plan

Four classics in one Party Games title: **xadrez / chess, damas / checkers, dominó / dominoes, gamão / backgammon**.
Main screen (TV / tablet / computer) shows the board; phones are controllers. PT/EN. Baseline: `STANDARD.md` (gametable).
Site: https://classicos.pages.dev · rooms `CLS-XXXXXXXX` · storage prefix `classicos_`.

## Architecture
- `public/js/game-engine.js`: lobby/seat/turn shell + one pure module per game (`Chess`, `Checkers`, `Dominoes`, `Backgammon`).
  Each module: `init(opts, rng)`, `legalMoves(state, seat)`, `apply(state, move)` (validates against `legalMoves`), `status(state)` (win/draw/result), `botMove(state, seat, rng)`.
  Modules are deterministic given a seeded RNG (dice, domino shuffle) so tests and fuzz are reproducible.
- Phone actions: `select` (piece/tile), `move` (from→to / tile+end / die+checker), `draw`, `pass`, `roll`, `resign`, `offerDraw`/`acceptDraw` (chess, checkers), `promote` choice (chess). All whitelisted and gated by actor + phase; every move re-validated by the module.
- Payload secrecy: only dominoes has private data (each seat's hand; others see tile counts and boneyard size).
- Shared-screen play: the main screen board is also tappable for local seats (no phone needed).

## M1 — polished, playable four games (main screen + phones)
1. **Lobby:** pick game; 2 seats (dominoes 2–4); Player | AI bot per seat; QR, language, theme, effects (Auto/Full/Lite).
2. **Rules engines** with full legal-move validation:
   - Chess: castling, en passant, promotion (choose piece), check/mate/stalemate, threefold repetition, 50-move rule, insufficient material.
   - Checkers (Brazilian / international rules on 8×8): men capture backwards, flying kings, maximum capture mandatory, promotion only if the move ends on the last row.
   - Dominoes: double-six, 7 tiles each (2–4 players), draw from boneyard (2 players) / pass when blocked; round scoring by opponents' pips; blocked game goes to lowest pip count; match to a target (default 100).
   - Backgammon: dice, bar, hitting, bearing off, doubles (4 moves), must use max dice / larger die rule; gammon/backgammon scoring. Doubling cube → M2.
3. **Phones:** tap-to-select / tap-to-move on a mini board for your pieces; private domino hand; legal targets highlighted; roll/draw/pass/resign buttons.
4. **Main screen:** large board, last-move highlight, check indicator, captured pieces, turn banner, result screen with rematch.
5. **Bots:** chess 2-ply alpha-beta (+ quiescence-lite) with material/position eval; checkers 3-ply; dominoes greedy (heaviest playable, keep doubles balance); backgammon pip-count + blot/safety heuristic over all move sequences.
6. **Look:** classic and elegant: wood / felt / stone textures in CSS/SVG gradients, no external assets; light + dark tokens; Lite drops filters and heavy gradients.
7. **Tests:** per-game rules units (chess perft depths 1–3 on start + Kiwipete + EP/promo positions; checkers capture/max-capture/flying-king cases; domino blocking/scoring; backgammon bar/bear-off/forced-die cases), fuzz extended to every phone action in every game, domino hand secrecy, existing seat-key / keep-awake / overflow / screenshot checks.
8. `docs/INSTRUCTIONS.md` rules in PT + EN.

## M2 — depth
- Backgammon doubling cube; match play (to N points) for backgammon and checkers.
- Chess: clock options, PGN export, difficulty levels for bots.
- Undo request between players; move history panel.
- Dominoes: team play (4 players, partners), alternative rule sets.

## M3 — extras
- Spectator view, saved/resumable games, more variants (e.g. American checkers, Fischer random).

## Status
- Relay: `classicos.pages.dev` and its previews are in the shared relay's GAME_SITES (mimelol#18). Done.
- First production deploy from `main` succeeded; CLOUDFLARE_API_TOKEN is set.

## Decisions (owner, 2026-12-09)
- Checkers: Brazilian rules.
- Dominoes: draw from the boneyard, then pass (4 players: play or pass); match to 100 points.
- Backgammon stays, but the owner's own game is **Trilha** (Nine Men's Morris): 3 squares, 9 pieces each.

## M1b — four more games (second PR)
Owner request (2026-12-09): add these after the first four games ship in PR 1.
- **Trilha:** 3 concentric squares, 24 points, 9 pieces each. Placing phase, then moving; a mill (3 in a row) removes an opponent piece (pieces in mills are protected unless every piece is in one); at 3 pieces a player flies; under 3 pieces or no legal move loses. Draw by repetition / a long run with no mill.
- **Batalha naval:** several board sizes (8×8, 10×10, 15×15, up to a huge 20×20+), fleets scaled to the board, 2–4 players (free-for-all: each shot targets a chosen opponent). Fleet placement is private on the phone (manual or random); shots are public. Payload secrecy: each phone sees only its own fleet.
- **Campo minado (Minesweeper)** and **Resta 1 (peg solitaire)**, with three modes each:
  - Solo / co-op: one board on the main screen.
  - Race: same seed for everyone, each phone plays its own copy; the main screen shows live progress, and best result or fastest time wins.
  - Turns: one shared board; minesweeper: hitting a mine knocks you out; Resta 1: the player left without a move loses.
