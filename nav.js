/* Page changes without reload.
   Why: browsers unlock sound only after a click, and only for the page currently loaded.
   Reloading the next page locks sound again. So on a click on an
   internal link only the content is swapped; sound (sound.js) keeps playing, even while scrolling.
   Flow:
     - internal links (*.html) are intercepted, the page is fetched and inserted
     - everything the old page registered (window listeners, animations, timers and
       observers) is unregistered first, so nothing runs twice
     - the new page's scripts then run as usual
     - browser back/forward works, the address bar is correct
   If anything goes wrong, the page simply loads normally. Must be the first script in <head>. */
(function () {
  if (window.SoftNav) return;
  let gen = 0;                       // Number of the page currently shown
  const tracked = [];                // [target, type, function, options, gen]
  const observers = [];              // [observer, gen]
  const intervals = [];              // [id, gen]

  // Keep the originals before we wrap them
  const raw = {
    winAdd: window.addEventListener.bind(window),
    docAdd: document.addEventListener.bind(document),
    winRemove: window.removeEventListener.bind(window),
    docRemove: document.removeEventListener.bind(document),
    raf: window.requestAnimationFrame.bind(window),
    setTimeout: window.setTimeout.bind(window),
    setInterval: window.setInterval.bind(window),
    clearInterval: window.clearInterval.bind(window)
  };

  // Record window and document listeners so they're removed on page change
  window.addEventListener = function (type, fn, opt) { tracked.push([window, type, fn, opt, gen]); return raw.winAdd(type, fn, opt); };
  document.addEventListener = function (type, fn, opt) { tracked.push([document, type, fn, opt, gen]); return raw.docAdd(type, fn, opt); };
  // The old page's animations and timers don't keep running after the change
  window.requestAnimationFrame = function (cb) { const g = gen; return raw.raf(t => { if (g === gen) cb(t); }); };
  window.setTimeout = function (cb, ms, ...a) { const g = gen; return raw.setTimeout(() => { if (g === gen && typeof cb === 'function') cb(...a); }, ms); };
  window.setInterval = function (cb, ms, ...a) { const id = raw.setInterval(cb, ms, ...a); intervals.push([id, gen]); return id; };
  ['IntersectionObserver', 'ResizeObserver', 'MutationObserver'].forEach(name => {
    const O = window[name]; if (!O) return;
    window[name] = class extends O { constructor(cb, o) { super(cb, o); observers.push([this, gen]); } };
  });

  function cleanup(old) {
    for (let i = tracked.length - 1; i >= 0; i--) {
      const [t, type, fn, opt, g] = tracked[i];
      if (g !== old) continue;
      (t === window ? raw.winRemove : raw.docRemove)(type, fn, opt);
      tracked.splice(i, 1);
    }
    for (let i = observers.length - 1; i >= 0; i--) if (observers[i][1] === old) { observers[i][0].disconnect(); observers.splice(i, 1); }
    for (let i = intervals.length - 1; i >= 0; i--) if (intervals[i][1] === old) { raw.clearInterval(intervals[i][0]); intervals.splice(i, 1); }
  }

  const SKIP = /(^|\/)(nav|sound|pixel|cursor)\.js(\?|$)/;
  function runScripts(scripts) {
    for (const old of scripts) {
      const src = old.getAttribute('src');
      const loaded = src && ((/sound\.js/.test(src) && window.Sound) || (/pixel\.js/.test(src) && window.PixelFont) || /nav\.js/.test(src) || (/cursor\.js/.test(src) && window.Cursor));
      if (src && SKIP.test(src) && loaded) {
        if (/pixel\.js/.test(src) && window.PixelFont) document.querySelectorAll('[data-pixel]').forEach(el => { if (!el.querySelector('svg')) PixelFont.render(el); });
        if (/sound\.js/.test(src) && window.Sound && Sound.bindToggles) Sound.bindToggles();
        old.remove(); continue;
      }
      const s = document.createElement('script');
      if (src) s.src = src; else s.textContent = old.textContent;
      old.replaceWith(s);
    }
  }

  let busy = false;
  async function go(url, push) {
    if (busy) return; busy = true;
    try {
      const res = await fetch(url, { credentials: 'same-origin', cache: 'no-cache' });   // Always ask the server for HTML: no stale page after an update
      if (!res.ok) throw new Error(res.status);
      const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
      if (!doc.body || !doc.querySelector('script[src*="nav.js"]')) throw new Error('keine Soft-Seite');
      const old = gen; gen++; cleanup(old);
      if (push) history.pushState({ soft: true }, '', url);
      document.title = doc.title;
      const md = document.querySelector('meta[name="description"]'), nd = doc.querySelector('meta[name="description"]');
      if (md && nd) md.setAttribute('content', nd.getAttribute('content'));
      document.documentElement.className = doc.documentElement.className;
      document.documentElement.lang = doc.documentElement.lang || 'de';   // Language of the new page (de / en) for screen readers and the sound/language toggle
      const headScripts = [...doc.head.querySelectorAll('script')].filter(s => !s.src);
      const body = document.adoptNode(doc.body);
      document.body.replaceWith(body);
      // The new page's head scripts (e.g. the "js" class) first, then those in the body
      headScripts.forEach(h => { const s = document.createElement('script'); s.textContent = h.textContent; document.head.appendChild(s); s.remove(); });
      runScripts([...body.querySelectorAll('script')]);
      if (window.Sound && Sound.pageChanged) Sound.pageChanged();
      if (window.Cursor) Cursor.attach();
      const hash = new URL(url, location.href).hash;
      const target = hash && document.getElementById(decodeURIComponent(hash.slice(1)));
      if (target) target.scrollIntoView(); else window.scrollTo(0, 0);
      // Focus the content so keyboard and screen reader start on the new page
      const main = document.getElementById('inhalt') || document.getElementById('case') || document.querySelector('main');
      if (main) { if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1'); main.setAttribute('data-softfocus', ''); main.focus({ preventScroll: true }); }
    } catch (e) {
      console.warn('Seitenwechsel ohne Neuladen nicht möglich, lade normal:', e);
      location.href = url;
    } finally { busy = false; }
  }

  function internal(a) {
    if (!a || a.target || a.hasAttribute('download')) return false;
    const href = a.getAttribute('href'); if (!href || href.startsWith('#') || href.startsWith('mailto:')) return false;
    const u = new URL(href, location.href);
    if (u.origin !== location.origin) return false;
    if (!/\.html$/.test(u.pathname) && !u.pathname.endsWith('/')) return false;
    if (u.pathname === location.pathname && u.hash) return false;   // Jump within the page
    return u.href;
  }

  // On file:// (opened locally) fetch can't load: then everything stays a normal page change
  const enabled = location.protocol === 'http:' || location.protocol === 'https:';
  if (enabled) {
    raw.docAdd('click', e => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const url = internal(e.target.closest && e.target.closest('a'));
      if (!url) return;
      e.preventDefault(); go(url, true);
    });
    raw.winAdd('popstate', () => go(location.href, false));
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  }

  window.SoftNav = {
    enabled,
    go: url => enabled ? go(new URL(url, location.href).href, true) : (location.href = url),
    // Timers that outlast a page change (for sound and tests)
    later: (fn, ms) => raw.setTimeout(fn, ms),
    raf: cb => raw.raf(cb),
    // For permanent things (sound) that should stay across page changes
    on: (t, type, fn, opt) => (t === document ? raw.docAdd : raw.winAdd)(type, fn, opt)
  };
})();
