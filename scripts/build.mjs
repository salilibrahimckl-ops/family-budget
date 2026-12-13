// Builds www/index.html (the app) and dist-ota/ (files for in-app updates). No npm packages needed.
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const rd = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const BUILD = Number(process.env.KK_BUILD || 0);
const cloud = JSON.parse(rd('config/cloud.json'));
const files = ['ludo', 'chess', 'net', 'voice', 'updater', 'app'];
const js = `window.__KK_CLOUD=${JSON.stringify({ url: cloud.supabaseUrl, key: cloud.supabaseAnon })};\n` +
  files.map((f) => `// ---- ${f}.js\n` + rd(`src/${f}.js`).replace(/\nif \(typeof module[^\n]*\n/, '\n')).join('\n');
const css = rd('src/style.css');
// Boot: run a newer downloaded bundle if one exists (falls back to the built-in one if it ever fails to start)
const boot = `(function(){var B=${BUILD};window.__KK_BUILT_IN=B;window.__KK_BUILD=B;try{var v=+localStorage.getItem('kk.ota.v')||0,bad=+localStorage.getItem('kk.ota.bad')||0,bt=+localStorage.getItem('kk.ota.booting')||0;if(v<=B||v===bad)return;if(bt===v){localStorage.setItem('kk.ota.bad',v);return}var j=localStorage.getItem('kk.ota.js'),c=localStorage.getItem('kk.ota.css');if(!j||!c)return;localStorage.setItem('kk.ota.booting',v);window.__KK_OTA=1;window.__KK_BUILD=v;document.getElementById('kk-style').textContent=c;document.addEventListener('DOMContentLoaded',function(){var s=document.createElement('script');s.textContent=j;document.body.appendChild(s)})}catch(e){}})();`;
const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, maximum-scale=1, user-scalable=no" />
<meta name="theme-color" content="#0f1220" />
<title>Kalikkalam</title>
<style id="kk-style">${css}</style>
</head>
<body>
<div id="app"></div><div id="toast"></div>
<script>${boot}</script>
<script>if(!window.__KK_OTA){${js.replace(/<\/script/g, '<\\/script')}\n}</script>
</body>
</html>`;
fs.mkdirSync(path.join(root, 'www'), { recursive: true });
fs.writeFileSync(path.join(root, 'www/index.html'), html);
const ota = path.join(root, 'dist-ota');
fs.mkdirSync(ota, { recursive: true });
const nativeBuild = JSON.parse(rd('config/native.json')).nativeBuild || 0;
fs.writeFileSync(path.join(ota, 'version.json'), JSON.stringify({ build: BUILD, nativeBuild, date: new Date().toISOString() }));
fs.writeFileSync(path.join(ota, 'bundle.json'), JSON.stringify({ build: BUILD, js, css }));
console.log('www/index.html', Math.round(html.length / 1024) + ' KB, build', BUILD);
