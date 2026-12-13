// ---------- In-app updates from GitHub ----------
// Small changes arrive as a new app bundle (no reinstall). Changes to the Android part download a new APK.
/* global toast, APK_URL */
const Updater = (() => {
  const RAW = 'https://raw.githubusercontent.com/salilibrahimckl-ops/family-budget/games-builds/';
  const cur = () => Number(window.__KK_BUILD || 0);
  const builtIn = () => Number(window.__KK_BUILT_IN || 0);
  const native = () => !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  async function info() {
    const r = await fetch(RAW + 'version.json?t=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) throw new Error('offline');
    return r.json();
  }
  const needApk = (v) => native() && builtIn() < (v.nativeBuild || 0);
  async function check(msgEl) {
    const say = (t) => { if (msgEl) msgEl.textContent = t; };
    say('Checking…');
    let v;
    try { v = await info(); } catch { return say('Could not reach the update server – check internet'); }
    if (!(v.build > cur()) && !needApk(v)) return say('You have the newest version (' + cur() + ')');
    if (needApk(v)) {
      const inst = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.ApkInstaller;
      if (!inst) { location.href = APK_URL + '?v=' + v.build; return say('Downloading – open the download to install'); }
      try {
        if (!(await inst.canInstall()).allowed) { await inst.openInstallSettings(); return say('Allow “Install unknown apps” for Kalikkalam, then tap Check for update again'); }
        const h = await inst.addListener('progress', (e) => say('Downloading ' + Math.round((e.progress || 0) * 100) + '%'));
        say('Downloading…');
        await inst.downloadAndInstall({ url: APK_URL + '?v=' + v.build });
        if (h && h.remove) h.remove();
        return say('Tap “Update” on the next screen');
      } catch (e) { return say(String(e.message || e)); }
    }
    say('Downloading update…');
    try {
      const b = await (await fetch(RAW + 'bundle.json?t=' + Date.now(), { cache: 'no-store' })).json();
      if (!b.js || !b.css || !(b.build > cur()) || b.js.length < 20000) throw new Error('bad');
      localStorage.setItem('kk.ota.js', b.js); localStorage.setItem('kk.ota.css', b.css); localStorage.setItem('kk.ota.v', String(b.build));
      localStorage.removeItem('kk.ota.bad'); localStorage.removeItem('kk.ota.booting');
      say('Updated – restarting…');
      setTimeout(() => location.reload(), 600);
    } catch { say('Update download failed – try again'); }
  }
  async function auto() {
    try { localStorage.removeItem('kk.ota.booting'); } catch { /* */ }
    try {
      const v = await info();
      if (v.build > cur() || needApk(v)) toast('New version available – open ⚙️ Settings → Check for update', 5000);
    } catch { /* offline */ }
  }
  return { check, auto, version: () => cur() + (window.__KK_OTA ? ' (updated)' : '') };
})();
