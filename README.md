# Clássicos

Classic games in one Gametable title: **xadrez / chess, damas / checkers (Brazilian rules), trilha / nine men's morris, dominó / dominoes, gamão / backgammon, batalha naval / naval battle, campo minado / minefield and resta 1 / peg solitaire**. Open it on the main screen (TV, tablet or computer). Each player scans their own QR code and plays from their phone, or everyone shares the main screen. Any seat can be an AI bot.

- Live: https://classicos.pages.dev
- Rules: [docs/INSTRUCTIONS.md](docs/INSTRUCTIONS.md)
- Standard: `STANDARD.md` in `mytchelcosta/gametable`

## Run
```bash
npm ci
npm start          # local Wi-Fi server on :3100 (phones j## What's here
- **Rules engines** (`public/js/game-engine.js`): one pure module per game with complete legal-move generation; every move from a phone or the main screen is matched against it.
- **Bots:** chess alpha-beta with capture search, checkers alpha-beta, greedy dominoes, backgammon that scores every full play (pips, blots, made points).
- **Phones:** tap-to-select / tap-to-move on your own board view; domino hands are private to their phone.
- **Look:** wood, stone and felt drawn in CSS/SVG, self-drawn pieces (no image assets), light/dark, Auto / Full / Lite effects.
- **Connections:** shared relay + local Wi-Fi + PeerJS, every phone message sealed with seat keys.
- **Tests:** chess perft on five positions plus edge cases for all four games (`tests/rules.js`), payload secrecy, fuzz of every phone action in every game, screenshot harness (`tools/screens.js`).
- **Plan:** [docs/DEV_PLAN.md](docs/DEV_PLAN.md).

STRUCTIONS.md` in PT and EN.
4. **Gametable side:** follow the "New game checklist" in `STANDARD.md` (relay allowlist, hub card, secret).

## TV tips
The main screen keeps the TV awake while people are playing (`js/keep-awake.js`) and dims and shifts static parts to protect OLED panels. Some TVs still switch off after a few hours without a remote press: turn off **Auto Power Off** (LG: Settings → General → Eco/Energy Saving; Samsung: General → Eco Solution) if that happens.
