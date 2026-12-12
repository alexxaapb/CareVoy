// Which CareVoy backend this page talks to. Live is the default; any address that contains "staging" (or localhost)
// uses the staging project, and shows a banner so nobody mistakes test data for real data.
// Staging values are filled in once, after the staging Supabase project exists (see docs/STAGING.md).
(function () {
  var h = location.hostname;
  var staging = /staging/i.test(h) || h === 'localhost' || h === '127.0.0.1';
  var LIVE = {
    supa: 'https://byflpckbjjumxxjxoplk.supabase.co',
    key: 'sb_publishable_z2cTzmjGH3njGM1pGqEV7g_h2ys8C0H',
    keyAlt: 'sb_publishable_mwR5uT4W3C2M-K5LbBag4g_GdN0plrT',
    api: 'https://care-voy-api-server.vercel.app',
    name: 'live'
  };
  var STAGING = {
    supa: 'https://YOUR-STAGING-PROJECT-REF.supabase.co',
    key: 'YOUR-STAGING-PUBLISHABLE-KEY',
    keyAlt: 'YOUR-STAGING-PUBLISHABLE-KEY',
    api: 'https://YOUR-STAGING-API.vercel.app',
    name: 'staging'
  };
  // Safety: never run in "staging" mode until the placeholders above are replaced, so a stray match can't break live.
  var ready = STAGING.supa.indexOf('YOUR-') === -1;
  var env = staging && ready ? STAGING : LIVE;
  window.CV_ENV = env;
  if (staging && !ready) console.warn('CareVoy: staging address, but staging values are not set in env.js. Using live.');
  if (env.name === 'staging') {
    document.addEventListener('DOMContentLoaded', function () {
      var b = document.createElement('div');
      b.setAttribute('role', 'status');
      b.textContent = 'STAGING: test data only. Nothing here is real.';
      b.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:99999;background:#92400E;color:#fff;font:600 12px/1.2 system-ui,sans-serif;text-align:center;padding:7px 10px';
      document.body.appendChild(b);
    });
  }
})();
