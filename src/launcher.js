/* The only part of the game that ships in the main script: a click handler for
   [data-ft-game] that fetches the game file the first time it is wanted. */
(function () {
  if (typeof document === 'undefined') return;
  const SELECTOR = '[data-ft-game]';
  // must be read while this script is first running
  const own = document.currentScript && document.currentScript.src;
  let loading = null, open = false;

  function source() {
    const cfg = window.FaultyTerminalConfig || {};
    if (cfg.gameSrc) return { src: cfg.gameSrc, integrity: '' };
    if (!own) return null;
    return { src: new URL('faulty-terminal.game.min.js', own).href, integrity: __FT_GAME_SRI__ };
  }

  function fetchGame() {
    if (window.FaultyTerminalGame) return Promise.resolve();
    if (loading) return loading;
    const from = source();
    if (!from) return Promise.reject(new Error('no game file address'));
    loading = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = from.src;
      if (from.integrity) { s.integrity = from.integrity; s.crossOrigin = 'anonymous'; }
      s.onload = () => (window.FaultyTerminalGame ? resolve() : reject(new Error('game file did not start')));
      s.onerror = () => { s.remove(); reject(new Error('game file failed to load')); };
      document.head.appendChild(s);
    }).catch((e) => { loading = null; throw e; });
    return loading;
  }

  const live = () => (window.FaultyTerminal && window.FaultyTerminal.instances) || [];
  const pages = (method) => live().forEach((i) => i[method] && i[method]());
  // knocked-out headings (the big 'Thanks') drop out of the field before the dive, and back in after
  const masks = (to, ms) => Promise.all(live().map((i) => (i.fadeMask ? i.fadeMask(ms, to) : null)));

  function play(options) {
    if (open) return Promise.resolve();
    open = true;
    const host = document.body.appendChild(document.createElement('div'));
    host.tabIndex = -1;
    // transparent while the file loads: the page dives into the glass once it is here
    host.style.cssText = 'position:fixed;inset:0;z-index:2147483647;display:flex;align-items:flex-end;justify-content:center;padding-bottom:24px;color:#3dc096;font:12px monospace;';
    const wait = setTimeout(() => { host.textContent = 'LOADING…'; }, 400);
    const t = options && options.from, r = t && t.getBoundingClientRect && t.getBoundingClientRect();
    const origin = r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;

    // these two only work inside the click itself, before the file arrives
    let audioContext = null;
    try { const AC = window.AudioContext || window.webkitAudioContext; if (AC) { audioContext = new AC(); audioContext.resume(); } } catch (_) { /* no sound */ }
    if (window.matchMedia && matchMedia('(pointer: coarse)').matches && host.requestFullscreen) host.requestFullscreen().catch(() => {});

    const closed = () => {
      open = false; pages('resume');
      setTimeout(() => masks(1, 900), 450);
      window.dispatchEvent(new CustomEvent('faulty-terminal:game-closed'));
    };
    const calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const cfg = window.FaultyTerminalConfig || {};
    return Promise.all([fetchGame(), masks(0, calm ? 1 : 650)]).then(() => {
      clearTimeout(wait);
      host.textContent = '';
      pages('suspend');
      return window.FaultyTerminalGame.open(Object.assign({ host, audioContext, onClose: closed, origin, allowSoftware: !!cfg.gameAllowSoftware }, options));
    }).catch((e) => {
      clearTimeout(wait);
      console.error('[faulty-terminal]', e);
      host.style.background = '#101a1d';
      host.style.alignItems = 'center';
      host.textContent = 'The game did not load. Tap to go back.';
      masks(1, 1);
      host.addEventListener('click', () => {
        host.remove(); open = false;
        if (audioContext) audioContext.close().catch(() => {});
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      }, { once: true });
    });
  }

  document.addEventListener('click', (e) => {
    const t = e.target && e.target.closest && e.target.closest(SELECTOR);
    if (!t) return;
    e.preventDefault();
    play({ from: t });
  });

  // no graphics hardware: don't offer a present that can't be unwrapped
  function hideIfUnplayable() {
    const buttons = document.querySelectorAll(SELECTOR);
    if (!buttons.length) return;
    let ok = false;
    try {
      const gl = document.createElement('canvas').getContext('webgl');
      if (gl) {
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        ok = !/swiftshader|llvmpipe|softpipe|software|basic render/i.test(String(gl.getParameter(gl.RENDERER)) + (ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : ''));
        const lose = gl.getExtension('WEBGL_lose_context');
        if (lose) lose.loseContext();
      }
    } catch (_) { /* treat as unavailable */ }
    if (!ok && !(window.FaultyTerminalConfig || {}).gameAllowSoftware) buttons.forEach((b) => { b.style.display = 'none'; });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', hideIfUnplayable);
  else hideIfUnplayable();

  window.FaultyTerminal = Object.assign(window.FaultyTerminal || {}, { playGame: play });
})();
