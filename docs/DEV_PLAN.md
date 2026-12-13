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

## M1c — motion and sound
Status: done. Sound: synth effects for all 8 games (`js/sound.js`), phone haptics. Motion: `js/motion.js` animates the last move per game (FLIP, Web Animations), off in Lite and under reduced motion.
Owner request (2026-12-09): plan animations and sounds for every game.

**Ground rules**
- **Sounds:** synthesised in `js/sound.js` with Web Audio (short envelopes, filtered noise, a few sine/triangle partials), so there are no audio files and no third-party assets. They play on the main screen only; phones get a short vibration (`navigator.vibrate`) on their own turn and on events that concern them.
- **Volume control:** the lobby gets Sound on / off plus a volume level, saved per device (`classicos_sound`). The main screen's top bar gets a mute toggle, like the Full / Lite toggle. Audio unlocks on the first tap (browser autoplay rules).
- **Motion:** CSS transforms and opacity only (no filters), 150–350 ms. Engine state stays the source of truth: the UI animates from the previous view to the new one with a small diff (moved piece, captured piece, placed tile), never the other way round.
- **Reduced motion and Lite mode:** `prefers-reduced-motion` turns movement off and keeps fades; Lite mode keeps only the move highlight and the sounds. Bots stay at about 1 move per second so animations never queue up.

**Per game: animation / sound**
- **Chess:**
  - Animation: the piece slides from square to square, and a captured piece fades out. Check pulses on the king's square.
  - Sound: wooden "tock" on a move, a heavier knock on a capture, a soft bell on check, a low chord on mate.
- **Checkers:**
  - Animation: the piece hops landing by landing along the capture path, and captured pieces lift and fade at the end. Crowning flips the piece with a gold glint.
  - Sound: a stone click per hop, a rattle for captured pieces, a chime on crowning.
- **Trilha:**
  - Animation: placed pieces drop in with a small bounce, and moves slide along the line. A mill draws a gold line through the three points; the removed piece shrinks away.
  - Sound: a wood tap on place or move, a rising three-note figure on a mill, a thud on a removal.
- **Dominoes:**
  - Animation: the tile slides from its player's side to its end of the line, and doubles rotate crosswise. A draw flips a tile from the boneyard; the round reveal turns the hands face up one by one.
  - Sound: a bone clack on a play, a shuffle on the deal, a soft click on a draw, a knock-knock on a pass (the bar tradition), a fanfare on a domino or blocked round.
- **Backgammon:**
  - Animation: the dice tumble (rotate plus scale) before settling, and checkers slide point to point. A hit sends the checker to the bar in an arc; bearing off slides it into the tray.
  - Sound: dice rattle and land, a checker clack, a sharper hit, a tray drop on bearing off, a flourish on a gammon.
- **Naval battle:**
  - Animation: the shot marker drops onto the square. A miss throws a splash ring; a hit flares orange, and a sunk ship's cells darken in sequence. During setup, ships snap into place on the phone.
  - Sound: a whistle and splash on a miss, a boom on a hit, a long rumble when a ship sinks, a horn when a fleet is out.
- **Minefield:**
  - Animation: a flood-fill opens squares in a ripple from the tapped square, and flags pop in. A mine flashes, then the rest are revealed in a wave.
  - Sound: a soft dig per opening (pitch rises with the ripple size), a flag snap, an explosion on a mine, a chime on a clear.
- **Peg solitaire:**
  - Animation: the peg arcs over its neighbour, and the jumped peg sinks into the board. A solved board glows, with extra shine if the last peg is in the centre.
  - Sound: a marble click on landing, a pop for the removed peg, an ascending arpeggio when solved.

**Shared moments**
- Game start: a short shuffle or "set up the board" sweep.
- Your turn: a gentle tone on the main screen and a 40 ms vibration on your phone.
- Win, draw and loss each get their own cadence; the result sheet slides up.
- Menus: quiet UI ticks on taps (off when sound is off).

**Tests**
- A `sound.js` unit test checks that every event name maps to a recipe and that muting makes it play nothing.
- The screenshot harness runs with sound muted and reduced motion on, so shots stay stable.
- The fuzz test is unchanged: animations are UI-only.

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
