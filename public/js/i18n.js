// i18n, theme and safe storage (STANDARD.md §2). Works in the browser and in Node tests (vm).
(function (global) {
  // ---- Strings: keep pt and en keys identical (tests check parity). No emoji, sentence case. ----
  const STRINGS = {
    pt: {
      appTagline: 'Um jogo Gametable',
      moreGames: 'Mais jogos',
      licenses: 'Licenças',
      rules: 'Regras',
      lobbyTitle: 'Prepare a mesa',
      lobbySub: 'Cada jogador escaneia o próprio QR na tela principal.',
      players: 'Jogadores',
      addPlayer: 'Adicionar jogador',
      addBot: 'Adicionar bot',
      typePlayer: 'Jogador',
      typeBot: 'Bot IA',
      remove: 'Remover',
      waitingPhone: 'Aguardando celular',
      connected: 'Conectado',
      openOnDevice: 'Abrir neste dispositivo',
      settings: 'Configurações',
      language: 'Idioma',
      theme: 'Tema',
      themeLight: 'Claro',
      themeDark: 'Escuro',
      effects: 'Efeitos visuais',
      fxAuto: 'Auto',
      fxFull: 'Completo',
      fxLite: 'Leve',
      fxAutoNote: 'Auto escolheu: {mode}',
      start: 'Começar',
      needTwo: 'São necessários pelo menos 2 jogadores.',
      turnOf: 'Vez de {name}',
      round: 'Rodada {n}',
      endTurn: 'Encerrar vez',
      yourTurn: 'Sua vez!',
      waitTurn: 'Aguarde a sua vez.',
      yourSecret: 'Seu segredo',
      secretHint: 'Só você vê isto. Exemplo de dado privado por jogador.',
      backToLobby: 'Voltar ao lobby',
      connecting: 'Conectando...',
      connectingSub: 'Aguarde um instante',
      reconnect: 'Reconectar',
      seatKeyMissingTitle: 'Escaneie seu QR de novo',
      seatKeyMissingSub: 'Este link está incompleto. Escaneie o seu QR na tela principal.',
      you: 'Você'
    },
    en: {
      appTagline: 'A Gametable game',
      moreGames: 'More games',
      licenses: 'Licenses',
      rules: 'Rules',
      lobbyTitle: 'Set the table',
      lobbySub: 'Each player scans their own QR code on the main screen.',
      players: 'Players',
      addPlayer: 'Add player',
      addBot: 'Add bot',
      typePlayer: 'Player',
      typeBot: 'AI bot',
      remove: 'Remove',
      waitingPhone: 'Waiting for phone',
      connected: 'Connected',
      openOnDevice: 'Open on this device',
      settings: 'Settings',
      language: 'Language',
      theme: 'Theme',
      themeLight: 'Light',
      themeDark: 'Dark',
      effects: 'Visual effects',
      fxAuto: 'Auto',
      fxFull: 'Full',
      fxLite: 'Lite',
      fxAutoNote: 'Auto picked: {mode}',
      start: 'Start',
      needTwo: 'At least 2 players are needed.',
      turnOf: '{name}’s turn',
      round: 'Round {n}',
      endTurn: 'End turn',
      yourTurn: 'Your turn!',
      waitTurn: 'Wait for your turn.',
      yourSecret: 'Your secret',
      secretHint: 'Only you can see this. Example of private per-player data.',
      backToLobby: 'Back to lobby',
      connecting: 'Connecting...',
      connectingSub: 'One moment',
      reconnect: 'Reconnect',
      seatKeyMissingTitle: 'Scan your QR code again',
      seatKeyMissingSub: 'This link is incomplete. Scan your QR code on the main screen.',
      you: 'You'
    }
  };

  // ---- Safe storage: every access wrapped (private mode, blocked storage) ----
  const store = {
    get(k) { try { return global.localStorage.getItem(k); } catch (_) { return null; } },
    set(k, v) { try { global.localStorage.setItem(k, v); } catch (_) {} }
  };

  // ?lang=pt|en (e.g. from the Gametable hub) sets and remembers the language.
  try {
    const q = new URLSearchParams(global.location.search).get('lang');
    if (q === 'pt' || q === 'en') store.set('classicos_lang', q);
  } catch (_) {}

  function getLang() { return store.get('classicos_lang') === 'en' ? 'en' : 'pt'; }
  function setLang(lang) {
    const l = lang === 'en' ? 'en' : 'pt';
    store.set('classicos_lang', l);
    if (global.document) global.document.documentElement.lang = l === 'en' ? 'en' : 'pt-BR';
    return l;
  }
  function getTheme() { return store.get('classicos_theme') === 'light' ? 'light' : 'dark'; }
  function setTheme(theme) {
    const t = theme === 'light' ? 'light' : 'dark';
    store.set('classicos_theme', t);
    if (global.document) global.document.documentElement.dataset.theme = t;
    return t;
  }

  function t(key, vars, lang) {
    const dict = STRINGS[lang || getLang()] || STRINGS.pt;
    let s = dict[key] != null ? dict[key] : (STRINGS.pt[key] != null ? STRINGS.pt[key] : key);
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
    return s;
  }

  // Every player-supplied string goes through this before innerHTML (STANDARD.md §5).
  function escapeHtml(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  global.I18N = { STRINGS, t, getLang, setLang, getTheme, setTheme, escapeHtml, store };
})(typeof window !== 'undefined' ? window : globalThis);
