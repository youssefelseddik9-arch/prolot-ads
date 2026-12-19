/* ─────────────────────────────────────────────────────────────────────────
   proLOT — ad slots
   ─────────────────────────────────────────────────────────────────────────
   `units` holds the snippets your network gave you (from ads.txt).
   `slots` says where each unit appears. An empty slot stays hidden: no request,
   no gap, no layout shift.

   Two unit shapes:
     { atOptions: {…}, src: '…' }  → the loader sets window.atOptions itself and
                                     appends the script. It must NOT be pasted as
                                     an inline <script>: the site's CSP allows
                                     only hashed inline scripts, so an injected
                                     one is blocked outright.
     { html: '…' }                 → parsed and mounted as-is (used for units that
                                     ship a container div).

   Rules baked into this site:
     · calculator — one full-width banner after the calculator grid
     · article    — one banner at the end; the Native side rail is disabled
     · blog index — one banner above the article grid

   Network constraints:
     1. `atOptions` is a global; two atOptions units on ONE page collide. Each
        page here mounts at most one, which is why the calculator uses a single
        responsive slot rather than two.
     2. A container id cannot be filled twice on the same page.

   Never add popunder / social-bar / adult units. They are what makes a finance
   site look like a scam, and this site's whole pitch is honest numbers.

   DELIVERY MODE: Adsterra's official invoke.js, hosted in an OPAQUE-ORIGIN
   sandbox frame on this same site (owner decision 2026-11-24). The app page
   keeps its hash-only CSP; /ads/frame.html carries the looser policy that the
   network's rotating child script needs. On the app origin it stays opaque;
   allow-same-origin is used only on a verified separate origin, so the ad code
   cannot read this page's DOM, storage or cookies (F1 stays closed).
   `mode: 'direct'` is explicit — any other value mounts nothing (fail closed).
   To switch ads off without a redeploy: localStorage.prolot_ads = 'off'.
   ───────────────────────────────────────────────────────────────────────── */

window.PROLOT_ADS = {
  enabled: true,

  // Static third-party origin for the ad document. This is NOT the app origin.
  // allow-same-origin is permitted only there, never on prolot.netlify.app.
  frameOrigin: 'https://youssefelseddik9-arch.github.io/prolot-ads',

  // Only 'direct' is a supported delivery mode. The loader and build-csp.mjs
  // both read this field; an unknown value keeps the site ad-free.
  mode: 'direct',

  // Hosts the CSP must allow. scripts/build-csp.mjs reads this array, so the
  // header and the loader cannot drift apart.
  //
  // The owner supplied a new mobile 320x50 unit on 2026-12-10. It replaces
  // Native after observed unsuitable inventory; only measured units are used.
  // Empty by design since 2026-11-24: the network's code now runs in
  // /ads/frame.html, whose path-scoped CSP allows the rotating creative hosts.
  // Keeping them in the APP policy would authorise third-party scripts on every
  // page for no benefit. Interstitial (disabled) would need its own hosts.
  hosts: [],

  // History: in top-level delivery, invoke.js injected one exact inline script
  // that the app's hash-only CSP blocked. Since 2026-11-24 that script runs in
  // /ads/frame.html under a path-scoped policy, so no hash is needed here —
  // leaving it would authorise third-party code site-wide for no benefit.
  inlineScriptHashes: [],

  units: {
    // 728x90 — desktop leaderboard
    banner728: {
      size: [728, 90],
      atOptions: { key: 'f0544a320ecda8659d6fa95aa60147df', format: 'iframe', height: 90, width: 728, params: {} },
      src: 'https://www.highrevenueformat.com/f0544a320ecda8659d6fa95aa60147df/invoke.js',
    },

    // 320x50 — owner-supplied mobile banner, replacing unsuitable Native inventory
    banner320: {
      size: [320, 50],
      atOptions: { key: 'fb8c57b7b4138163e9215ebf1e26fc6e', format: 'iframe', height: 50, width: 320, params: {} },
      src: 'https://bauval.org/22/fb8c57b7b4138163e9215ebf1e26fc6e',
    },
  },

  slots: {
    // `unit` may be one name or {mobile, desktop} to pick by viewport.
    // The result slot is relocated after .calc-grid so the 728px creative is
    // not clipped. It wins the shared-unit guard, so calculator-bottom stays
    // unused. The Native article rail is disabled; article-bottom is the only
    // article placement. Mobile slots use the owner-supplied 320x50 unit.
    'calculator-results': { unit: { mobile: 'banner320', desktop: 'banner728' }, minHeight: 90, minHeightMobile: 50 },
    'calculator-bottom': { unit: { mobile: 'banner320', desktop: 'banner728' }, minHeight: 90, minHeightMobile: 50 },
    'article-bottom': { unit: { mobile: 'banner320', desktop: 'banner728' }, minHeight: 90, minHeightMobile: 50 },
    'article-rail': { unit: '', minHeight: 50 },
    'blog-top': { unit: { mobile: 'banner320', desktop: 'banner728' }, minHeight: 90, minHeightMobile: 50 },
    'longtail-bottom': { unit: { mobile: 'banner320', desktop: 'banner728' }, minHeight: 90, minHeightMobile: 50 },
  },

  // Full-screen interstitial on Calculate / Compare. FAIL-CLOSED: `enabled`
  // stays false until a REAL Adsterra Interstitial zone is pasted below. The
  // banner zone keys above are different formats and must NOT be
  // reused here — that misrepresents the creative to the network.
  //
  // TO ENABLE (owner, 3 steps):
  //   1. paste the Interstitial `key` and the full `src` URL from Adsterra
  //      into `unit` below, and set `enabled: true`;
  //   2. if its host is not already in `hosts` above, add it there (otherwise
  //      the hash-only CSP silently blocks the script);
  //   3. `npm run csp && node scripts/build-dist.mjs`, then run
  //      `node .audit/interstitial.mjs` and `node .audit/ads-isolation.mjs`.
  interstitial: {
    enabled: false,
    unit: { atOptions: { key: '', format: 'iframe', height: 600, width: 300, params: {} }, src: '' },
    oncePerSession: true,
    delayAfterResult: 450,
    triggers: ['btn-calculate', 'btn-compare-specs', 'btn-pf-compare'],
  },
};
