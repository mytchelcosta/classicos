// Stroke icons (24x24) for buttons on the main screen and phones. Drawn for this project; no icon font.
(function (global) {
  'use strict';
  const P = {
    home: 'M3 11 12 4l9 7M5 10v10h14V10',
    qr: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2M14 18h2M18 18h2v2M16 16h2v2',
    rules: 'M5 4h10a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h10M9 8h5',
    pause: 'M8 5v14M16 5v14',
    play: 'M7 4.5v15l12-7.5z',
    fullscreen: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
    globe: 'M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0',
    moon: 'M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10z',
    sun: 'M12 4V2M12 22v-2M4 12H2M22 12h-2M5.6 5.6 4.2 4.2M19.8 19.8l-1.4-1.4M5.6 18.4l-1.4 1.4M19.8 4.2l-1.4 1.4M8 12a4 4 0 1 0 8 0 4 4 0 1 0-8 0',
    help: 'M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17.5h.01M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0',
    flag: 'M5 21V4M5 4h11l-2 4 2 4H5',
    handshake: 'M7 11 3 15l4 4M17 13l4-4-4-4M3 15h12M21 9H9',
    clock: 'M12 7v5l3 2M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0',
    close: 'M6 6l12 12M18 6 6 18',
    lock: 'M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4',
    back: 'M21 6H9l-6 6 6 6h12zM16 10l-4 4M12 10l4 4',
    rotate: 'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7',
    volumeOn: 'M4 9v6h4l5 4V5L8 9H4zM16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12',
    volumeOff: 'M4 9v6h4l5 4V5L8 9H4zM17 9l5 6M22 9l-5 6',
    eye: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
    trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
    tap: 'M9 11V5a2 2 0 0 1 4 0v6M13 10a2 2 0 0 1 4 0v2M17 11a2 2 0 0 1 4 0v3a7 7 0 0 1-7 7h-1a7 7 0 0 1-5.6-2.8L4 15a2 2 0 0 1 3-2.5L9 15'
  };
  function icon(name, cls) {
    const d = P[name] || P.help;
    return `<svg class="ico${cls ? ` ${cls}` : ''}" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
  }
  global.Icons = { icon, names: Object.keys(P) };
})(typeof window !== 'undefined' ? window : globalThis);
