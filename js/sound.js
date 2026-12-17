/* Sounds generated in the browser (Web Audio), no audio files.
   Default: off. Every new visit starts with "ton aus". Choosing "ton an" turns sound on across all
   pages until the tab is closed (sessionStorage, this visit only).
   Browsers allow sound on each page only after a click, tap or key press
   (scrolling doesn't count). If sound is on but still locked (e.g. after a reload),
   the toggle shows "ton an"; the first tap anywhere on the page starts it.
   iPhone: sound plays even with the silent switch on (audioSession "playback").
   Usage:
     Sound.key()        short key click while typing
     Sound.tick()       small tone for buttons
     Sound.hover()      very quiet click on hover
     Sound.whoosh()     rising rush when zooming into a folder
     Sound.motion(x)    quiet rush whose volume follows the motion (0 … 1)
     Sound.count(k)     short tone while counting up, rises with k (0 … 1)
     Sound.pop()        soft tone when a screen changes in the showreel
     Sound.chime()      two bright tones when a new year appears
     Sound.gather(k)    dots gather into the year: fine drops, then a tone (k 0 … 1 = pitch)
     Sound.scatter()    dots fly back: soft, falling rush
     Sound.drift(x)     very quiet rustle while scrolling (0 … 1), About
   Page music: <body data-music="media/sounds/….mp3"> (en/ pages: ../media/…) starts quietly once sound is unlocked,
   loops, and crossfades smoothly into the next page's music on page change. */
(function () {
  let ctx = null, on = false, noise = null, bedGain = null, bedFilter = null;
  let musicBus = null, analyser = null, freq = null;   // Music runs through a bus with a "listener" for the beat
  let labels = [];
  const KEY = 'ton';         // Storage key for the choice in sessionStorage
  let chosen = false;        // already chose "an" or "aus" (in this visit)?
  let gestured = false;    // was there already a click, tap or key press in this session?
  let firstGesture = false; // is the current gesture the first one (sound was locked until just now)?
  // Safari sometimes reports "running" but plays nothing before the first click, so only the gesture counts
  const ready = () => gestured && !!ctx && ctx.state === 'running';
  const refresh = () => labels.forEach(f => f());
  // Effect sounds only on pages without their own music (home, About); Case and Contact only have their music
  const fx = () => on && !(document.body && document.body.dataset.music);
  // Permanent listeners: survive page changes without reload (nav.js)
  const listen = (tg, type, fn, opt) => window.SoftNav ? SoftNav.on(tg, type, fn, opt) : tg.addEventListener(type, fn, opt);

  // iPhone/iPad: otherwise Web Audio is silent with the silent switch on
  function playbackSession() {
    try { if (navigator.audioSession && navigator.audioSession.type !== 'playback') navigator.audioSession.type = 'playback'; } catch (e) {}
  }
  function init() {
    if (ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    ctx.onstatechange = refresh;
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // Base noise for motion: runs all the time but stays muted until something moves
    const src = ctx.createBufferSource(); src.buffer = noise; src.loop = true;
    bedFilter = ctx.createBiquadFilter(); bedFilter.type = 'bandpass'; bedFilter.frequency.value = 2600; bedFilter.Q.value = 0.9;
    bedGain = ctx.createGain(); bedGain.gain.value = 0;
    src.connect(bedFilter).connect(bedGain).connect(ctx.destination); src.start();
    musicBus = ctx.createGain(); musicBus.connect(ctx.destination);
    analyser = ctx.createAnalyser(); analyser.fftSize = 1024; analyser.smoothingTimeConstant = 0.35;
    musicBus.connect(analyser); freq = new Uint8Array(analyser.frequencyBinCount);
  }

  function burst(freq, vol, len, q) {
    if (!fx() || !ctx) return;
    const t = ctx.currentTime;
    const s = ctx.createBufferSource(); s.buffer = noise;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    s.connect(f).connect(g).connect(ctx.destination);
    s.start(t, Math.random() * 0.8, len + 0.02);
  }

  function tone(freq, vol, len) {
    if (!fx() || !ctx) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(freq * 1.5, t + len);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + len + 0.02);
  }

  // ---- Page music (files from Pixabay, stored locally in media/sounds) ----
  const MUSIC_VOL = 0.22, FADE = 0.8;
  const buffers = {};            // loaded music, once per file
  let music = null;              // { src, node, gain }: the current page's track
  const playing = new Set();     // all started tracks, so every one reliably ends on page change
  let musicOn = false;          // Page music: off by default, applies to all pages once switched on
  let musicGen = 0;
  let finishedSrc = '';          // A page's track without loop has ended: stay silent until the page changes
  const later = (fn, ms) => (window.SoftNav ? SoftNav.later(fn, ms) : setTimeout(fn, ms));
  async function loadBuffer(src) {
    if (!buffers[src]) buffers[src] = fetch(src).then(r => r.arrayBuffer()).then(b => new Promise((ok, no) => ctx.decodeAudioData(b, ok, no)));
    return buffers[src];
  }
  function stopMusic() {
    music = null;
    if (!ctx) { playing.clear(); return; }
    const t = ctx.currentTime;
    playing.forEach(m => {
      if (m.stopping) return; m.stopping = true;
      try { m.gain.gain.cancelScheduledValues(t); m.gain.gain.setTargetAtTime(0, t, FADE / 4); } catch (e) {}
      try { m.node.stop(t + FADE + 0.1); } catch (e) {}
      // Safety net: disconnect after the fade-out no matter what
      later(() => { try { m.node.disconnect(); m.gain.disconnect(); } catch (e) {} playing.delete(m); }, (FADE + 0.2) * 1000);
    });
  }
  async function syncMusic() {
    const rel = (document.body && document.body.dataset.music) || '';
    const src = rel && new URL(rel, location.href).href;   // full address: de and en pages (en/) share the same track
    if (!musicOn || !src || !ctx) { musicGen++; stopMusic(); return; }
    if (music && music.src === src && !music.stopping) return;      // already playing for this page
    if (src === finishedSrc) return;                                 // played once, now silent
    const my = ++musicGen;
    stopMusic();
    let buf;
    try { buf = await loadBuffer(src); } catch (e) { return; }
    if (my !== musicGen || !musicOn) return;                         // meanwhile a different page, or switched off again
    const node = ctx.createBufferSource(); node.buffer = buf;
    node.loop = true;   // every page loops its track (CLAUDE.md)
    const gain = ctx.createGain(); const t = ctx.currentTime;
    gain.gain.setValueAtTime(0, t); gain.gain.linearRampToValueAtTime(MUSIC_VOL, t + FADE);
    node.connect(gain).connect(musicBus || ctx.destination); node.start(t);
    const m = { src, node, gain, stopping: false }; music = m; playing.add(m);
    node.onended = () => { playing.delete(m); if (music === m) { music = null; if (!m.stopping) finishedSrc = m.src; } };
  }

  const Sound = {
    get on() { return on; },
    get musicSrc() { return music ? music.src : ''; },   // which page music is currently playing (for checks)
    get musicOn() { return musicOn; },
    get chosen() { return chosen; },                     // has "an" or "aus" already been chosen in this visit?
    // Bass level of the current music, 0 … 1 (for elements that pulse to the beat)
    level() {
      if (!analyser || !music || !ctx || ctx.state !== 'running') return 0;
      analyser.getByteFrequencyData(freq);
      const hz = ctx.sampleRate / analyser.fftSize, a = Math.max(1, Math.round(40 / hz)), b = Math.max(a + 1, Math.round(160 / hz));
      let s = 0; for (let i = a; i <= b; i++) s += freq[i];
      return s / ((b - a + 1) * 255);
    },
    // One switch for everything: effect sounds (home page) and page music (About, Case, Contact)
    set(v) {
      on = musicOn = !!v;
      chosen = true;
      try { sessionStorage.setItem(KEY, on ? '1' : '0'); } catch (e) {}
      if (on) { finishedSrc = ''; playbackSession(); Sound.resume(true); syncMusic(); }
      else {
        if (bedGain && ctx) bedGain.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
        musicGen++; stopMusic();
        // Off means off: stop all sound. Otherwise Safari doesn't always reliably stop playing tracks.
        if (ctx && ctx.state === 'running') later(() => { if (!on && ctx.state === 'running') ctx.suspend().catch(() => {}); }, 250);
      }
      refresh();
    },
    // Starts or wakes the sound. Unlocking only works inside a click, tap or key press (fromGesture).
    resume(fromGesture) {
      if (fromGesture) {
        gestured = true;
        init();
        if (ctx) {
          // silent mini tone inside the click: this makes Safari release the output too
          try { const b = ctx.createBuffer(1, 1, 22050), s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination); s.start(0); } catch (e) {}
        }
      }
      // iPhone also has "interrupted" (call, app switch): every state other than "running" gets woken
      if (on && gestured && !document.hidden && ctx && ctx.state !== 'running') { if (fromGesture) playbackSession(); ctx.resume().then(() => { refresh(); if (!music) syncMusic(); }).catch(() => {}); }
      else if (fromGesture && ctx && !music) syncMusic();   // first click on a music page: start the track
      refresh();
    },
    // After a page change without reload: old track off, new page's track on (if music is on)
    pageChanged() { finishedSrc = ''; if (bedGain && ctx) bedGain.gain.setTargetAtTime(0, ctx.currentTime, 0.05); syncMusic(); refresh(); },
    key() { burst(1800 + Math.random() * 1400, 0.09, 0.035, 6); },
    tick() { tone(880, 0.06, 0.09); },
    hover() { burst(3200, 0.03, 0.03, 8); },
    whoosh() {
      if (!fx() || !ctx) return;
      const t = ctx.currentTime;
      const s = ctx.createBufferSource(); s.buffer = noise;
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 2;
      f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(5000, t + 0.6);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.18, t + 0.25);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
      s.connect(f).connect(g).connect(ctx.destination); s.start(t, 0, 0.75);
    },
    count(k) { tone(420 + Math.max(0, Math.min(1, k)) * 760, 0.035, 0.05); },
    pop() { tone(520, 0.05, 0.12); burst(900, 0.025, 0.06, 3); },
    chime() {
      if (!fx() || !ctx) return;
      tone(660, 0.04, 0.18);
      setTimeout(() => tone(990, 0.03, 0.22), 90);
    },
    motion(x) {
      if (!fx() || !bedGain) return;
      const v = Math.max(0, Math.min(1, x));
      bedGain.gain.setTargetAtTime(v * 0.07, ctx.currentTime, 0.08);
      bedFilter.frequency.setTargetAtTime(1800 + v * 2400, ctx.currentTime, 0.1);
    },
    // About: dots fly to the year. Many small drops (the landing dots), then a round tone.
    // k = pitch: newest stop on top, older ones lower (pentatonic notes, always sound good together).
    gather(k) {
      if (!fx() || !ctx) return;
      const scale = [392, 440, 523.25, 587.33, 659.25, 783.99];   // G A C D E G
      const base = scale[Math.round(Math.max(0, Math.min(1, k)) * (scale.length - 1))];
      const t0 = ctx.currentTime;
      for (let i = 0; i < 9; i++) {
        const t = t0 + i * 0.045 + Math.random() * 0.02;
        const o = ctx.createOscillator(); o.type = 'sine';
        o.frequency.setValueAtTime(base * (2 + Math.random() * 1.5), t);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.012 + i * 0.002, t + 0.005);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
        o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + 0.08);
      }
      // round tone with a fifth once the number is set
      [[base, 0.05], [base * 1.5, 0.022]].forEach(([f, v], n) => {
        const t = t0 + 0.42 + n * 0.06;
        const o = ctx.createOscillator(); o.type = n ? 'sine' : 'triangle'; o.frequency.setValueAtTime(f, t);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
        o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + 1.15);
      });
    },
    // About: dots fly back into the portrait
    scatter() {
      if (!fx() || !ctx) return;
      const t = ctx.currentTime;
      const s = ctx.createBufferSource(); s.buffer = noise;
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.4;
      f.frequency.setValueAtTime(3600, t); f.frequency.exponentialRampToValueAtTime(700, t + 0.5);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.05, t + 0.06);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
      s.connect(f).connect(g).connect(ctx.destination); s.start(t, Math.random() * 0.3, 0.6);
    },
    // About: very quiet rustle while scrolling (the portrait turns along)
    drift(x) {
      if (!fx() || !bedGain) return;
      const v = Math.max(0, Math.min(1, x));
      bedGain.gain.setTargetAtTime(v * 0.025, ctx.currentTime, 0.12);
      bedFilter.frequency.setTargetAtTime(900 + v * 1400, ctx.currentTime, 0.15);
    }
  };
  window.Sound = Sound;
  // Any real user gesture may unlock sound (scrolling and mouse wheel don't count for the browser)
  ['pointerdown', 'pointerup', 'mousedown', 'click', 'keydown', 'touchend'].forEach(ev => listen(window, ev, () => {
    if (!gestured && (ev === 'pointerdown' || ev === 'mousedown' || ev === 'keydown' || ev === 'touchend')) firstGesture = true;
    Sound.resume(true);
  }, { passive: true, capture: true }));
  // Only the visible tab plays: a hidden tab or minimized window pauses the sound, coming back resumes it.
  // This keeps several open tabs from mixing.
  listen(document, 'visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) { if (ctx.state === 'running') ctx.suspend().catch(() => {}); }
    else Sound.resume();
  });
  listen(window, 'pageshow', () => Sound.resume());

  // The choice applies only to this visit (tab). Every new visit starts with "ton aus".
  // Delete the old, permanently stored choice from earlier versions: it made phones start with "ton an".
  try { localStorage.removeItem('sound'); } catch (e) {}
  let v = null; try { v = sessionStorage.getItem(KEY); } catch (e) {}
  chosen = v !== null; on = musicOn = v === '1';

  // Sound toggle as a small pill bottom left, the same on all pages.
  // Built once and only moved into the new page after a page change (bindToggles).
  // Bars move when sound is on; off: still dots and "ton aus" (two cues, not just color).
  let pill = null, pillText = null, dock = null, lang = null;
  const isEn = () => (document.documentElement.lang || '').slice(0, 2) === 'en';
  function buildPill() {
    dock = document.createElement('div'); dock.className = 'dock-l';
    pill = document.createElement('button');
    pill.type = 'button'; pill.className = 'snd'; pill.setAttribute('role', 'switch');
    pill.innerHTML = '<span class="snd-eq" aria-hidden="true"><i></i><i></i><i></i><i></i></span><span class="snd-t"></span>';
    pillText = pill.querySelector('.snd-t');
    pill.addEventListener('click', () => {
      // Very first click and sound is set to "an": start sound instead of turning it off (nothing was audible before)
      if (firstGesture && on) { firstGesture = false; Sound.set(true); return; }
      firstGesture = false;
      Sound.set(!on); if (on) Sound.tick();
    });
    listen(window, 'click', () => { later(() => { firstGesture = false; }, 0); }, { passive: true });
    labels.push(() => {
      const en = isEn();
      pill.setAttribute('aria-label', en ? 'Sound' : 'Ton');
      const txt = en ? (on ? 'sound on' : 'sound off') : (on ? 'ton an' : 'ton aus');
      if (pillText.textContent !== txt) pillText.textContent = txt;   // change only when needed (otherwise Safari drops clicks)
      pill.setAttribute('aria-checked', on);
      pill.classList.toggle('on', on);
    });
    // Language toggle "de en" on the left in the same bar: active language as text with an orange dot,
    // the other as a link to the same page in the other language (section #… is carried over).
    lang = document.createElement('span'); lang.className = 'lang'; lang.setAttribute('role', 'group');
    lang.addEventListener('click', e => { const a = e.target.closest('a'); if (!a) return; const u = new URL(a.href); u.hash = location.hash; a.href = u.href; });
    let langKey = '';
    labels.push(() => {
      const en = isEn();
      // German pages are in the root folder, English ones in en/ with the same file name
      const base = (location.pathname.split('/').pop() || 'index.html');
      const deFile = '../' + base;
      // Imprint and privacy policy exist only in German: "en" leads to the English home page there
      const enFile = /^(impressum|datenschutz)\.html$/.test(base) ? 'en/index.html' : 'en/' + base;
      const key = (en ? 'en' : 'de') + base;
      if (key === langKey) return; langKey = key;   // rebuild only when page or language changes
      lang.setAttribute('aria-label', en ? 'Language' : 'Sprache');
      const cur = (code, label) => '<span class="cur" lang="' + code + '" aria-current="true" title="' + label + '">' + code + '</span>';
      const link = (code, href, label) => '<a href="' + href + '" hreflang="' + code + '" lang="' + code + '" aria-label="' + label + '">' + code + '</a>';
      lang.innerHTML = en ? link('de', deFile, 'Deutsche Version') + cur('en', 'English')
                          : cur('de', 'Deutsch') + link('en', enFile, 'English version');
    });
    dock.append(lang, pill);
  }
  Sound.bindToggles = function () {
    if (!document.body) return;
    if (!pill) buildPill();
    if (dock.parentNode !== document.body) document.body.appendChild(dock);
    // hide old toggles at the top of the nav, in case a page still has them
    document.querySelectorAll('[data-sound-toggle]').forEach(b => b.remove());
    refresh();
  };
  Sound.bindToggles();
})();
