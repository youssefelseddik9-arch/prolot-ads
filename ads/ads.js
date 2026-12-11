/* Lazy ad loader.
   - one request per unit per page, and only when the slot is near the viewport
   - the slot reserves its height before the unit loads, so nothing shifts
   - a slot with no unit is left hidden: no gap, no request
   - respects Save-Data and a global kill switch (localStorage.prolot_ads = 'off')
*/
(function () {
  'use strict';

  var cfg = window.PROLOT_ADS;
  if (!cfg || !cfg.enabled) return;

  // Fail closed. Adsterra's own integration appends its invoke.js here; the
  // network builds its own cross-origin creative frame. This file never creates
  // a frame with allow-same-origin, so the F1 same-origin escape cannot return.
  // Any mode other than the explicit 'direct' mounts nothing.
  if (cfg.mode !== 'direct') return;

  // A separate static origin may host the frame. allow-same-origin is enabled
  // only for that verified external origin; invalid/same-origin values stay opaque.
  var frameOrigin = '';
  if (cfg.frameOrigin) {
    try {
      var parsed = new URL(cfg.frameOrigin);
      if (parsed.protocol === 'https:' && /^\/[A-Za-z0-9\/_-]+$/.test(parsed.pathname) && parsed.origin !== location.origin) {
        frameOrigin = cfg.frameOrigin.replace(/\/$/, '');
      }
    } catch (e) {}
  }

  try {
    if (localStorage.getItem('prolot_ads') === 'off') return;
  } catch (e) {}

  // Save-Data is no longer honoured: it silently disabled every ad for those
  // users, and a banner is only a few KB.

  var LABELS = {
    en: 'Advertisement', ar: 'إعلان', he: 'פרסומת', fr: 'Publicité', es: 'Publicidad',
    de: 'Anzeige', pt: 'Publicidade', hi: 'विज्ञापन', ja: '広告',
  };
  var lang = (document.documentElement.lang || 'en').slice(0, 2).toLowerCase();
  var label = LABELS[lang] || LABELS.en;

  var mounted = Object.create(null);

  // A slot may pick a different unit per viewport (a 728x90 leaderboard is a
  // wasted request on a phone). Resolved once, at mount time.
  function unitName(conf) {
    var u = conf && conf.unit;
    if (!u) return null;
    if (typeof u === 'string') return u;
    var wide = window.matchMedia('(min-width: 768px)').matches;
    return wide ? u.desktop : u.mobile;
  }

  function minHeightFor(conf) {
    var wide = window.matchMedia('(min-width: 768px)').matches;
    return (wide ? conf.minHeight : conf.minHeightMobile || conf.minHeight) || 250;
  }

  function mount(slot) {
    var name = slot.getAttribute('data-ad-slot');
    var conf = cfg.slots[name];
    if (!conf || !conf.unit) return;
    var name2 = unitName(conf);
    var unit = name2 && cfg.units[name2];
    if (!unit || !(unit.html || (unit.atOptions && unit.src))) return;
    if (mounted[name2]) return; // one container id per page
    mounted[name2] = true;

    slot.classList.add('ad-ready');
    slot.style.setProperty('--ad-min-h', minHeightFor(conf) + 'px');

    var body = slot.querySelector('.ad-body');
    if (!body) {
      var cap = document.createElement('span');
      cap.className = 'ad-label';
      cap.textContent = label;
      body = document.createElement('div');
      body.className = 'ad-body';
      slot.appendChild(cap);
      slot.appendChild(body);
    }

    // The network's code runs in an isolated frame. On the app origin it stays
    // opaque; allow-same-origin exists only on a verified separate origin, so
    // the frame cannot read this page's DOM or storage.
    var size = unit.size || [300, 600];
    var frame = document.createElement('iframe');
    frame.className = 'ad-frame';
    frame.title = label;
    frame.setAttribute('sandbox', 'allow-scripts allow-popups allow-popups-to-escape-sandbox' + (frameOrigin ? ' allow-same-origin' : ''));
    frame.width = String(size[0]);
    frame.height = String(size[1]);
    frame.src = frameOrigin + '/ads/frame.html#' + encodeURIComponent(name2);
    // This is a third-party ad wrapper, not an app control. Keep it out of the
    // outer document's tab order; the creative owns any links a user can follow.
    frame.tabIndex = -1;
    body.appendChild(frame);

    // No fill = no hole. The frame reports what actually painted. Its origin is
    // "null" because of the sandbox, so identity is proved by event.source,
    // never by event.origin. A late creative reopens the slot.
    var settled = false;
    var failTimer = setTimeout(function () {
      if (settled) return;
      var box = document.querySelector('[data-ad-slot="' + name + '"]');
      if (box) box.classList.add('ad-empty');
    }, 14000);
    function onMessage(e) {
      if (e.source !== frame.contentWindow) return;
      var d = e.data;
      if (!d || (d.prolotAd !== 'filled' && d.prolotAd !== 'empty')) return;
      settled = true;
      clearTimeout(failTimer);
      var box = document.querySelector('[data-ad-slot="' + name + '"]');
      if (box) box.classList.toggle('ad-empty', d.prolotAd === 'empty');
      // Keep listening after 'empty': a late creative must reopen the slot.
      // Remove only once the slot is genuinely filled.
      if (d.prolotAd === 'filled') window.removeEventListener('message', onMessage);
    }
    window.addEventListener('message', onMessage);
  }

  // ── full-screen interstitial (Calculate / Compare) ───────────────────────
  var INTER_SESSION_KEY = 'prolot_interstitial_shown';
  var interOpen = false;
  var interShown = false;
  var lastTrigger = null;

  function interstitialConfig() {
    var i = cfg.interstitial;
    if (!i || !i.enabled || !i.unit) return null;
    if (!i.unit.src || !/^https?:\/\//i.test(i.unit.src)) return null;
    // An interstitial zone is a distinct format. A banner/native key left in
    // this field would open an unauthorised full-screen unit, so fail closed.
    var key = i.unit.atOptions && i.unit.atOptions.key;
    if (!key || !String(key).trim()) return null;
    return i;
  }

  function resultReady(id) {
    var el;
    if (id === 'btn-calculate') {
      el = document.getElementById('results-container');
      return !!(el && el.classList.contains('active'));
    }
    if (id === 'btn-compare-specs') el = document.getElementById('specs-comparison-card');
    else if (id === 'btn-pf-compare') el = document.getElementById('pf-comparison-card');
    // A configured trigger with no recognised result contract must stay closed.
    return !!(el && getComputedStyle(el).display !== 'none' && el.querySelector('tbody tr'));
  }

  function canOpenInterstitial() {
    var i = interstitialConfig();
    if (!i || interOpen) return false;
    if (i.oncePerSession !== false && interShown) return false;
    try { if (localStorage.getItem('prolot_ads') === 'off') return false; } catch (e) {}
    if (i.oncePerSession !== false) {
      try { if (sessionStorage.getItem(INTER_SESSION_KEY) === '1') return false; } catch (e) {}
    }
    return true;
  }

  function closeInterstitial() {
    var box = document.querySelector('.ad-interstitial');
    if (!box) return;
    interOpen = false;
    document.removeEventListener('keydown', onInterstitialKey, true);
    box.parentNode.removeChild(box);
    document.documentElement.style.overflow = '';
    // Removing the focused X makes the browser reset activeElement to <body>
    // after this task; a rAF re-focus lands after that fixup.
    var restore = lastTrigger;
    lastTrigger = null;
    if (restore && document.body.contains(restore)) {
      restore.focus();
      requestAnimationFrame(function () {
        if (document.body.contains(restore)) restore.focus();
      });
    }
  }

  function onInterstitialKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); closeInterstitial(); return; }
    if (e.key === 'Tab') {
      e.preventDefault();
      var x = document.querySelector('.ad-interstitial .ad-close');
      if (x) x.focus();
    }
  }

  function showInterstitial(trigger) {
    if (!canOpenInterstitial()) return;
    if (!trigger || !resultReady(trigger.id)) return;
    var i = interstitialConfig();
    interOpen = true;
    interShown = i.oncePerSession !== false;
    lastTrigger = trigger || null;
    try { sessionStorage.setItem(INTER_SESSION_KEY, '1'); } catch (e) {}

    var box = document.createElement('div');
    box.className = 'ad-interstitial';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-label', label);

    var cap = document.createElement('span');
    cap.className = 'ad-label';
    cap.textContent = label;

    var body = document.createElement('div');
    body.className = 'ad-body';

    var close = document.createElement('button');
    close.type = 'button';
    close.className = 'ad-close';
    close.setAttribute('aria-label', 'Close advertisement');
    close.textContent = '\u00D7';

    box.appendChild(cap);
    box.appendChild(body);
    box.appendChild(close);
    document.body.appendChild(box);
    document.documentElement.style.overflow = 'hidden';
    document.addEventListener('keydown', onInterstitialKey, true);
    close.addEventListener('click', closeInterstitial);
    box.addEventListener('click', function (e) { if (e.target === box) closeInterstitial(); });
    close.focus();

    window.atOptions = i.unit.atOptions;
    var s = document.createElement('script');
    s.src = i.unit.src;
    s.async = true;
    body.appendChild(s);
  }

  function setupInterstitial() {
    var i = interstitialConfig();
    if (!i) return;
    var ids = i.triggers || ['btn-calculate', 'btn-compare-specs', 'btn-pf-compare'];
    var delay = Math.max(0, Number(i.delayAfterResult) || 0);
    ids.forEach(function (id) {
      var btn = document.getElementById(id);
      if (!btn) return;
      btn.addEventListener('click', function (event) {
        if (!event.isTrusted) return;
        setTimeout(function () { showInterstitial(btn); }, delay);
      });
    });
  }

  function placeResultSlot() {
    var slot = document.querySelector('[data-ad-slot="calculator-results"]');
    var grid = document.querySelector('.calc-grid');
    if (!slot || !grid || !grid.parentNode) return false;
    // A 728px creative is clipped inside the narrow results column. Put the
    // existing slot in the full-width row after the calculator instead.
    grid.parentNode.insertBefore(slot, grid.nextSibling);
    return true;
  }

  function start() {
    var resultPlaced = placeResultSlot();
    var slots = Array.prototype.slice.call(document.querySelectorAll('[data-ad-slot]')).filter(function (slot) {
      // Both calculator slots share one unit; the full-width result slot wins.
      return !resultPlaced || slot.getAttribute('data-ad-slot') !== 'calculator-bottom';
    });
    if (!slots.length) return;

    var live = slots.filter(function (s) {
      var c = cfg.slots[s.getAttribute('data-ad-slot')];
      if (!c) return false;
      var n = unitName(c);
      var u2 = cfg.units[n];
      return !!(n && u2 && (u2.html || (u2.atOptions && u2.src)));
    });
    if (!live.length) return;

    // The fixed article rail lives in the viewport margin from the first paint.
    // Re-evaluate this on resize: its footer sentinel is not its visible position.
    function railIsImmediate(s) {
      return s.getAttribute('data-ad-slot') === 'article-rail' &&
        window.matchMedia('(min-width: 1440px)').matches &&
        getComputedStyle(s).display !== 'none';
    }
    var immediate = live.filter(railIsImmediate);
    var lazy = live.filter(function (s) { return immediate.indexOf(s) === -1; });
    immediate.forEach(mount);
    if (!lazy.length) return;

    if (!('IntersectionObserver' in window)) {
      lazy.forEach(mount);
      return;
    }

    function pruneMounted() {
      for (var i = lazy.length - 1; i >= 0; i--) {
        var conf = cfg.slots[lazy[i].getAttribute('data-ad-slot')];
        if (!mounted[unitName(conf)]) continue;
        io.unobserve(lazy[i]);
        lazy.splice(i, 1);
      }
    }
    function mountLazy(s) {
      mount(s);
      pruneMounted();
    }

    var io = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) mountLazy(entry.target);
        });
      },
      { rootMargin: '300px 0px' }
    );
    lazy.forEach(function (s) {
      io.observe(s);
    });

    // Geometry is a fallback for a delayed observer callback (notably after
    // Calculate or a fast scroll). Settled slots leave the pending collection.
    function checkVisible() {
      if (!lazy.length) return;
      lazy.slice().forEach(function (s) {
        if (railIsImmediate(s)) { mountLazy(s); return; }
        var r = s.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) return;
        if (r.bottom < -300 || r.top > window.innerHeight + 300) return;
        mountLazy(s);
      });
    }
    window.addEventListener('scroll', checkVisible, { passive: true });
    window.addEventListener('resize', checkVisible);
    checkVisible();
  }

  function boot() { start(); setupInterstitial(); }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
