# Clássicos

A Gametable party game: open it on the main screen (TV, tablet or computer). Each player scans their own QR code and plays from their phone, or everyone shares the main screen.

- Live: https://classicos.pages.dev
- Rules: [docs/INSTRUCTIONS.md](docs/INSTRUCTIONS.md)
- Standard: `STANDARD.md` in `mytchelcosta/gametable`

## Run
```bash
npm ci
npm start          # local Wi-Fi server on :3100 (phones join over the LAN)
npm test           # rules, secrecy, i18n, server security, seat crypto
npm run test:fuzz  # hostile phone messages
```

## What's already here
- **Lobby:** seats with a Player / AI bot switch, QR join, PT | EN, light/dark and Auto / Full / Lite effects.
- **Game shell:** a turn loop where each phone holds a private secret. It's an example of private per-player data.
- **Connections:** shared relay + local Wi-Fi + PeerJS, every phone message sealed with seat keys.
- **Security:** strict CSP (`public/_headers`), self-hosted fonts and a hardened local server.
- **CI:** tests and fuzz gate every deploy, and each PR gets a preview URL.

## Make it a game
1. **Mechanics:** in `public/js/game-engine.js`, replace the parts marked `GAME:` (setup, turns, bots, actions, payload).
2. **Theme:** restyle the parts marked `THEME:` in `css/` and `assets/brand/`, and add the logo from `gametable/brand/`.
3. **Rules page:** write `docs/INSTRUCTIONS.md` in PT and EN.
4. **Gametable side:** follow the "New game checklist" in `STANDARD.md` (relay allowlist, hub card, secret).

## TV tips
The main screen keeps the TV awake while people are playing (`js/keep-awake.js`) and dims and shifts static parts to protect OLED panels. Some TVs still switch off after a few hours without a remote press: turn off **Auto Power Off** (LG: Settings → General → Eco/Energy Saving; Samsung: General → Eco Solution) if that happens.
