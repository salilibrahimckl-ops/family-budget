// ---------- Kalikkalam: Ludo + Chess with friends ----------
/* global Ludo, Chess, Net, Voice, Updater */
const PROTO = 1;
const $ = (sel, el = document) => el.querySelector(sel);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = {
  get(k, d) { try { const v = localStorage.getItem('kk.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('kk.' + k, JSON.stringify(v)); } catch { /* */ } },
};
const rid = (n = 10) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');
const forcedId = new URLSearchParams(location.search).get('pid'); // testing several players in one browser
if (forcedId) { const k0 = store.get; store.get = (k, d) => k0(forcedId + '.' + k, d); const s0 = store.set; store.set = (k, v) => s0(forcedId + '.' + k, v); }
const me = { id: store.get('id') || rid(), name: store.get('name') || '' };
store.set('id', me.id);
const APK_URL = 'https://raw.githubusercontent.com/salilibrahimckl-ops/family-budget/games-builds/Kalikkalam.apk';
const LUDO_HEX = { 0: '#E5484D', 1: '#30A46C', 2: '#F5B400', 3: '#3E8BF0' };
const LUDO_NAME = ['Red', 'Green', 'Yellow', 'Blue'];
const EMOJIS = ['😂', '👏', '🔥', '😡', '😭', '😎', '🙏', '👍'];
const BOT_NAMES = ['Robo Rani', 'Chip Chacko', 'Byte Babu', 'Dice Devan'];

// ---------- Sound + vibration ----------
let actx = null;
function beep(freq = 520, ms = 70, type = 'sine', vol = 0.06) {
  if (store.get('mute', false)) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = type; o.frequency.value = freq; g.gain.value = vol;
    o.connect(g); g.connect(actx.destination);
    o.start(); g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + ms / 1000); o.stop(actx.currentTime + ms / 1000 + 0.02);
  } catch { /* */ }
}
const sfx = {
  dice() { for (let i = 0; i < 5; i++) setTimeout(() => beep(300 + Math.random() * 300, 35, 'square', 0.03), i * 60); },
  step() { beep(660, 40, 'triangle', 0.05); },
  cap() { beep(220, 160, 'sawtooth', 0.06); setTimeout(() => beep(160, 200, 'sawtooth', 0.05), 120); try { navigator.vibrate && navigator.vibrate(80); } catch { /* */ } },
  win() { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => beep(f, 160, 'triangle', 0.07), i * 140)); },
  turn() { beep(880, 60, 'sine', 0.05); try { navigator.vibrate && navigator.vibrate(30); } catch { /* */ } },
  move() { beep(440, 50, 'triangle', 0.05); },
};

// ---------- App state ----------
const ui = { screen: 'home', chessSel: null, promo: null, chatOpen: false, unread: 0, toast: '', status: 'online' };
let room = null; // { code, ch, s (shared state), local, peers, chat }

function toast(t, ms = 2200) {
  ui.toast = t;
  const el = $('#toast');
  if (el) { el.textContent = t; el.classList.add('show'); clearTimeout(toast.h); toast.h = setTimeout(() => el.classList.remove('show'), ms); }
}

// ---------- Rooms ----------
const isHost = () => room && room.s && room.s.host === me.id;
const maxSeats = (game) => (game === 'chess' ? 2 : 4);
function send(msg) { if (room && room.ch) room.ch.send({ ...msg, from: me.id, name: me.name }); }
function online(id) { if (id === me.id) return true; const p = room && room.peers[id]; return !!(p && Date.now() - p.seen < 13000); }

function makeRoom(code, local) {
  room = { code, local, ch: null, s: null, peers: {}, chat: [], lastAct: Date.now(), anim: 0 };
  if (!local) {
    room.ch = Net.open(code, onMsg, (st, info) => {
      ui.status = st;
      if (st === 'error') toast('Could not join the room server' + (info && info.reason ? ': ' + info.reason : ''));
      if (st === 'online') { send({ t: 'hello', proto: PROTO }); if (isHost()) broadcastState(); }
      renderStatus();
    });
    store.set('lastRoom', code);
  }
}

function createRoom(game, local, opts = {}) {
  leaveRoom(true);
  const code = local ? 'LOCAL' : rid(5).toUpperCase();
  makeRoom(code, local);
  room.s = { v: 1, proto: PROTO, code, host: me.id, game, status: 'lobby', players: [{ id: me.id, name: me.name }], g: null, level: opts.level || 2 };
  if (local) {
    if (game === 'ludo') for (let i = 1; i < (opts.count || 4); i++) room.s.players.push(botPlayer(i));
    else room.s.players.push(botPlayer(1));
    if (game === 'chess' && opts.side === 'b') room.s.players.reverse();
    startGame(true);
  }
  ui.screen = room.s.status === 'playing' ? 'game' : 'lobby';
  render();
}

function joinRoom(code) {
  code = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length < 4) return toast('Enter the room code your friend sent');
  leaveRoom(true);
  makeRoom(code, false);
  ui.screen = 'lobby';
  render();
  setTimeout(() => { if (room && room.code === code && !room.s) { ui.joinFail = true; render(); } }, 9000);
}

function leaveRoom(silent) {
  if (!room) return;
  if (!room.local) { send({ t: 'bye' }); Voice.stop(); }
  try { room.ch && room.ch.close(); } catch { /* */ }
  room = null;
  ui.chatOpen = false; ui.unread = 0; ui.joinFail = false; ui.chessSel = null;
  if (!silent) { store.set('lastRoom', null); ui.screen = 'home'; render(); }
}

function botPlayer(i) { return { id: 'bot' + i + rid(3), name: BOT_NAMES[(i - 1) % 4], bot: true }; }

function broadcastState() { if (room && !room.local) send({ t: 'state', s: room.s }); }

function commit() { // host: state changed
  room.s.v++;
  room.lastAct = Date.now();
  broadcastState();
  onState(null);
}

function startGame(silent) {
  const s = room.s;
  if (s.game === 'ludo') {
    if (s.players.length < 2) return toast('Need at least 2 players – invite a friend or add the computer');
    const colors = s.players.length === 2 ? [0, 2] : s.players.length === 3 ? [0, 1, 2] : [0, 1, 2, 3];
    s.players.forEach((p, i) => { p.color = colors[i]; });
    s.g = Ludo.newGame(colors);
  } else {
    if (s.players.length < 2) return toast('Need 2 players – invite a friend or add the computer');
    if (!room.local && !silent && Math.random() < 0.5) s.players.reverse();
    s.players.forEach((p, i) => { p.color = i === 0 ? 'w' : 'b'; });
    s.g = Chess.newGame();
  }
  s.status = 'playing';
  if (!silent) commit(); else { s.v++; onState(null); }
}

// Host applies an action from a player
function apply(from, a) {
  const s = room.s;
  if (!s) return;
  const pl = s.players.find((p) => p.id === from);
  const human = (id) => s.players.find((p) => p.id === id);
  if (a.type === 'setGame' && from === s.host && s.status === 'lobby') {
    s.game = a.game; s.players = s.players.slice(0, maxSeats(a.game)); return commit();
  }
  if (a.type === 'sit' && s.status === 'lobby' && !pl && s.players.length < maxSeats(s.game)) {
    s.players.push({ id: from, name: a.name || 'Friend' }); return commit();
  }
  if (a.type === 'addBot' && from === s.host && s.status === 'lobby' && s.players.length < maxSeats(s.game)) {
    s.players.push(botPlayer(s.players.length)); return commit();
  }
  if (a.type === 'kick' && from === s.host && s.status === 'lobby') {
    s.players = s.players.filter((p) => p.id !== a.id); return commit();
  }
  if (a.type === 'level' && from === s.host) { s.level = a.level; return commit(); }
  if (a.type === 'start' && from === s.host && s.status === 'lobby') return startGame();
  if (a.type === 'lobby' && from === s.host) { s.status = 'lobby'; s.g = null; return commit(); }
  if (a.type === 'rematch' && from === s.host) return startGame();
  if (s.status !== 'playing' || !pl) return;
  const g = s.g;
  if (s.game === 'ludo') {
    const cur = s.players.find((p) => p.color === Ludo.current(g));
    if (!cur || (cur.id !== from && !(a.forBot && from === s.host))) return;
    if (a.type === 'roll' && Ludo.roll(g)) return commit();
    if (a.type === 'move' && Ludo.move(g, a.i)) { if (g.over) s.status = 'over'; return commit(); }
    if (a.type === 'pass' && Ludo.pass(g)) return commit();
  } else {
    if (a.type === 'resign') {
      if (g.result) return;
      g.result = { winner: pl.color === 'w' ? 'b' : 'w', why: pl.name + ' resigned' }; s.status = 'over'; return commit();
    }
    const turnP = s.players.find((p) => p.color === g.turn);
    if (!turnP || (turnP.id !== from && !(a.forBot && from === s.host))) return;
    if (a.type === 'move') {
      const n = Chess.play(g, a.from, a.to, a.promo);
      if (!n) return;
      s.g = n; if (n.result) s.status = 'over';
      return commit();
    }
  }
  void human;
}

function act(a) {
  if (!room || !room.s) return;
  if (isHost()) apply(me.id, a);
  else send({ t: 'act', a });
}

// ---------- Incoming messages ----------
function onMsg(m) {
  if (!room || !m || m.from === me.id) return;
  const known = room.peers[m.from];
  room.peers[m.from] = { name: m.name, seen: Date.now(), voice: known ? known.voice : false };
  switch (m.t) {
    case 'hello':
      if (isHost()) {
        if (m.proto !== PROTO) send({ t: 'old', to: m.from });
        broadcastState();
      }
      if (Voice.active()) send({ t: 'voice', on: true });
      renderPlayers();
      break;
    case 'old': if (m.to === me.id) toast('Your app and your friend’s app are different versions – both please tap Settings → Check for update', 6000); break;
    case 'state':
      if (!room.s || m.s.v > room.s.v || (m.s.host !== room.s.host && m.s.v >= room.s.v)) {
        const prev = room.s;
        room.s = m.s;
        ui.joinFail = false;
        if (room.s.status === 'lobby' && !room.s.players.some((p) => p.id === me.id) && room.s.players.length < maxSeats(room.s.game) && !room.sitAsked) {
          room.sitAsked = true; send({ t: 'act', a: { type: 'sit', name: me.name } });
        }
        if (room.s.status === 'lobby') room.sitAsked = room.s.players.some((p) => p.id === me.id) ? false : room.sitAsked;
        onState(prev);
      }
      break;
    case 'act': if (isHost()) apply(m.from, m.a); break;
    case 'chat': addChat(m.from, m.name, m.text); break;
    case 'emo': floatEmoji(m.from, m.e); break;
    case 'ping': renderPlayersSoon(); break;
    case 'bye': if (room.peers[m.from]) room.peers[m.from].seen = 0; Voice.peerLeft(m.from); renderPlayers(); break;
    case 'voice': room.peers[m.from].voice = m.on; Voice.peerVoice(m.from, m.on); renderPlayers(); break;
    case 'rtc': if (m.to === me.id) Voice.signal(m.from, m.kind, m.data); break;
    default: break;
  }
}
let rpTimer = null;
function renderPlayersSoon() { if (!rpTimer) rpTimer = setTimeout(() => { rpTimer = null; renderPlayers(); }, 300); }

// Called when shared state changes (prev = old state or null)
function onState(prev) {
  const s = room.s;
  const wantScreen = s.status === 'lobby' ? 'lobby' : 'game';
  if (ui.screen !== wantScreen || !prev || prev.status !== s.status || prev.game !== s.game || (prev.g == null) !== (s.g == null)) {
    ui.screen = wantScreen; ui.chessSel = null; render(prev);
  } else if (ui.screen === 'lobby') render(prev);
  else updateGame(prev);
}

// ---------- Host loop: computer players, auto-pass, host hand-over ----------
setInterval(() => {
  if (!room) return;
  if (!room.local) send({ t: 'ping' });
}, 4000);

setInterval(() => {
  if (!room || !room.s) return;
  const s = room.s;
  // Host hand-over if the host disappeared
  if (!room.local && !isHost() && !online(s.host)) {
    const cands = s.players.filter((p) => !p.bot && online(p.id)).map((p) => p.id)
      .concat(Object.keys(room.peers).filter((id) => online(id)).sort(), [me.id]);
    if (cands[0] === me.id) {
      s.host = me.id; s.v += 1; broadcastState(); toast('You are now the room host'); renderPlayers();
    }
  }
  if (!isHost() || s.status !== 'playing') return;
  const now = Date.now();
  if (now - room.lastAct < 450 || now < room.anim) return;
  const g = s.g;
  if (s.game === 'ludo') {
    const cur = s.players.find((p) => p.color === Ludo.current(g));
    const auto = cur.bot || (!online(cur.id) && now - room.lastAct > 15000);
    if (g.pendingPass && now - room.lastAct > 1100) return apply(cur.id, { type: 'pass', forBot: true });
    if (!auto) return;
    if (!g.rolled && now - room.lastAct > 650) return apply(cur.id, { type: 'roll', forBot: true });
    if (g.rolled && !g.pendingPass && now - room.lastAct > 700) {
      const i = Ludo.botChoice(g);
      if (i != null) apply(cur.id, { type: 'move', i, forBot: true });
    }
  } else {
    const cur = s.players.find((p) => p.color === g.turn);
    if (!cur || !cur.bot || g.result || now - room.lastAct < 600) return;
    room.lastAct = now + 5000; // thinking
    setTimeout(() => {
      if (!room || room.s !== s || s.g !== g) return;
      const m = Chess.bestMove(g, s.level || 2);
      room.lastAct = Date.now();
      if (m) apply(cur.id, { type: 'move', from: m.from, to: m.to, promo: m.promo, forBot: true });
    }, 30);
  }
}, 250);

// ---------- Chat + emoji ----------
function addChat(from, name, text) {
  if (!room) return;
  room.chat.push({ from, name, text: String(text).slice(0, 300), ts: Date.now() });
  if (room.chat.length > 80) room.chat.shift();
  if (!ui.chatOpen && from !== me.id) { ui.unread++; beep(990, 50); }
  renderChat();
}
function sendChat(text) {
  text = text.trim();
  if (!text || !room) return;
  addChat(me.id, me.name, text);
  send({ t: 'chat', text });
}
function sendEmoji(e) { floatEmoji(me.id, e); send({ t: 'emo', e }); }
function floatEmoji(from, e) {
  if (!EMOJIS.includes(e)) return;
  const layer = $('#fx'); if (!layer) return;
  const pl = room && room.s && room.s.players.find((p) => p.id === from);
  const name = (pl && pl.name) || (room && room.peers[from] && room.peers[from].name) || '';
  const d = document.createElement('div');
  d.className = 'emo';
  d.style.left = 15 + Math.random() * 65 + '%';
  d.innerHTML = `<b>${e}</b><small>${esc(name)}</small>`;
  layer.appendChild(d);
  setTimeout(() => d.remove(), 2600);
}

// ---------- Rendering ----------
function render(prev) {
  const app = $('#app');
  if (ui.screen === 'home') app.innerHTML = homeHTML();
  else if (ui.screen === 'lobby') app.innerHTML = lobbyHTML();
  else app.innerHTML = gameHTML();
  if (ui.screen === 'game') updateGame(prev, true);
  renderChat();
  renderStatus();
}

function homeHTML() {
  const last = store.get('lastRoom', null);
  return `
  <header class="top"><div class="brand"><span class="logo">🎲</span><div><h1>Kalikkalam</h1><small>Ludo · Chess with friends</small></div></div>
    <button class="icon" data-a="settings" aria-label="Settings">⚙️</button></header>
  <main class="home">
    <label class="namebox">Your name<input id="name" maxlength="16" placeholder="Type your name" value="${esc(me.name)}"></label>
    <section class="card play">
      <h2>Play with friends</h2>
      <p>Create a room, send the code on WhatsApp, and play from anywhere.</p>
      <div class="row"><button class="btn big ludo" data-a="create" data-g="ludo">🎲 New Ludo room</button>
      <button class="btn big chess" data-a="create" data-g="chess">♞ New Chess room</button></div>
      <div class="join"><input id="code" maxlength="6" placeholder="Room code" autocapitalize="characters"><button class="btn" data-a="join">Join</button></div>
      ${last ? `<button class="link" data-a="rejoin">↩︎ Rejoin room ${esc(last)}</button>` : ''}
    </section>
    <section class="card">
      <h2>Play vs computer</h2>
      <div class="opt"><span>Ludo</span><div class="seg">${[2, 3, 4].map((n) => `<button data-a="bot-ludo" data-n="${n}">${n} players</button>`).join('')}</div></div>
      <div class="opt"><span>Chess</span><div class="seg">${[['1', 'Easy'], ['2', 'Medium'], ['3', 'Hard']].map(([l, t]) => `<button data-a="bot-chess" data-l="${l}">${t}</button>`).join('')}</div></div>
    </section>
  </main>`;
}

function playerChip(p, i) {
  const s = room.s;
  const lc = s.players.length === 2 ? [0, 2] : [0, 1, 2, 3];
  const col = s.game === 'ludo' ? LUDO_HEX[lc[i]] : null;
  const on = p.bot || online(p.id);
  const peer = room.peers[p.id];
  const voice = p.id === me.id ? Voice.active() : peer && peer.voice;
  return `<li><span class="dot" style="background:${col || (i === 0 ? '#eee' : '#222')}"></span>
    <b>${esc(p.name)}${p.id === me.id ? ' (you)' : ''}</b>
    ${p.bot ? '<em>computer</em>' : on ? '' : '<em class="off">offline</em>'}${p.id === s.host ? '<em>host</em>' : ''}${voice ? ' 🎙️' : ''}
    ${isHost() && p.id !== me.id && s.status === 'lobby' ? `<button class="x" data-a="kick" data-id="${esc(p.id)}">✕</button>` : ''}</li>`;
}

function lobbyHTML() {
  if (!room.s) {
    return `<header class="top"><button class="icon" data-a="leave">←</button><h1>Room ${esc(room.code)}</h1><span id="net"></span></header>
    <main class="center">${ui.joinFail ? `<p class="big">Room <b>${esc(room.code)}</b> not found.</p><p>Check the code, and ask your friend to keep the app open.</p><button class="btn" data-a="retry">Try again</button>` : '<div class="spin"></div><p>Joining room…</p>'}</main>`;
  }
  const s = room.s;
  const seated = s.players.some((p) => p.id === me.id);
  const full = s.players.length >= maxSeats(s.game);
  return `<header class="top"><button class="icon" data-a="leave">←</button><h1>${s.game === 'ludo' ? '🎲 Ludo' : '♞ Chess'} room</h1><span id="net"></span></header>
  <main class="lobby">
    <section class="card code"><small>Room code</small><div class="bigcode">${esc(s.code)}</div>
      <div class="row"><button class="btn wa" data-a="invite">Invite on WhatsApp</button><button class="btn ghost" data-a="copy">Copy code</button></div></section>
    ${isHost() ? `<div class="seg wide"><button class="${s.game === 'ludo' ? 'on' : ''}" data-a="setGame" data-g="ludo">🎲 Ludo</button><button class="${s.game === 'chess' ? 'on' : ''}" data-a="setGame" data-g="chess">♞ Chess</button></div>` : ''}
    <section class="card"><h2>Players ${s.players.length}/${maxSeats(s.game)}</h2><ul class="players" id="plist">${s.players.map(playerChip).join('')}</ul>
      ${isHost() && !full ? '<button class="btn ghost" data-a="addBot">+ Add computer player</button>' : ''}
      ${!seated && !full ? '<button class="btn" data-a="sit">Take a seat</button>' : ''}
      ${!seated && full ? '<p class="muted">Room is full – you can watch.</p>' : ''}
      ${isHost() && s.game === 'chess' && s.players.some((p) => p.bot) ? `<div class="opt"><span>Computer level</span><div class="seg">${[[1, 'Easy'], [2, 'Medium'], [3, 'Hard']].map(([l, t]) => `<button class="${s.level === l ? 'on' : ''}" data-a="level" data-l="${l}">${t}</button>`).join('')}</div></div>` : ''}
    </section>
    ${isHost() ? `<button class="btn big go" data-a="start" ${s.players.length < 2 ? 'disabled' : ''}>Start game</button>` : '<p class="muted center">Waiting for the host to start…</p>'}
  </main>
  ${socialHTML()}`;
}

function socialHTML() {
  if (!room || room.local) return '<div id="fx"></div>';
  return `<div id="fx"></div>
  <div class="social">
    <div class="emobar">${EMOJIS.map((e) => `<button data-a="emo" data-e="${e}">${e}</button>`).join('')}</div>
    <button class="sbtn ${Voice.active() ? 'live' : ''}" data-a="voice" id="vbtn">${Voice.active() ? (Voice.muted() ? '🔇' : '🎙️') : '🎧'}<small>${Voice.active() ? (Voice.muted() ? 'Muted' : 'Voice on') : 'Voice'}</small></button>
    <button class="sbtn" data-a="chat">💬<small>Chat</small><i id="unread" class="${ui.unread ? '' : 'hide'}">${ui.unread}</i></button>
  </div>
  <div class="sheet ${ui.chatOpen ? 'open' : ''}" id="chat"><div class="sheethead"><b>Room chat</b><button class="icon" data-a="chat">✕</button></div>
    <div class="msgs" id="msgs"></div>
    <form id="chatform"><input id="chatin" maxlength="300" placeholder="Message" autocomplete="off"><button class="btn">Send</button></form></div>`;
}

function renderChat() {
  const box = $('#msgs');
  if (box && room) {
    box.innerHTML = room.chat.length ? room.chat.map((c) => `<div class="msg ${c.from === me.id ? 'mine' : ''}"><small>${esc(c.name)}</small><p>${esc(c.text)}</p></div>`).join('') : '<p class="muted">Say hi 👋</p>';
    box.scrollTop = box.scrollHeight;
  }
  const u = $('#unread');
  if (u) { u.textContent = ui.unread; u.classList.toggle('hide', !ui.unread); }
}
function renderStatus() {
  const n = $('#net');
  if (!n || !room || room.local) return;
  const t = { online: '', connecting: 'Connecting…', reconnecting: 'Reconnecting…', offline: 'Offline', error: 'Server error' }[ui.status] || '';
  n.textContent = t; n.className = t ? 'net bad' : 'net';
}
function renderPlayers() {
  if (!room || !room.s) return;
  const pl = $('#plist');
  if (pl) pl.innerHTML = room.s.players.map(playerChip).join('');
  if (ui.screen === 'game') renderBar();
  const vb = $('#vbtn');
  if (vb) { vb.className = 'sbtn ' + (Voice.active() ? 'live' : ''); vb.innerHTML = `${Voice.active() ? (Voice.muted() ? '🔇' : '🎙️') : '🎧'}<small>${Voice.active() ? (Voice.muted() ? 'Muted' : 'Voice on') : 'Voice'}</small>`; }
}

// ---------- Game screen ----------
function gameHTML() {
  const s = room.s;
  return `<header class="top"><button class="icon" data-a="leave">←</button><h1>${s.game === 'ludo' ? '🎲 Ludo' : '♞ Chess'}${room.local ? ' · vs computer' : ' · ' + esc(s.code)}</h1><span id="net"></span>
    <button class="icon" data-a="menu">⋯</button></header>
  <main class="game ${s.game}">
    <div class="bar" id="bar"></div>
    ${s.game === 'ludo' ? `<div class="board ludo" id="board">${ludoBoardSVG()}<div id="tokens"></div></div>
      <div class="dicezone"><div class="turnlabel" id="turnlabel"></div><button class="dice" id="dice" data-a="roll"></button></div>`
    : `<div class="cap" id="capTop"></div><div class="board chess" id="board"></div><div class="cap" id="capBot"></div><div class="moves" id="moves"></div>`}
    <div class="over hide" id="over"></div>
  </main>
  ${socialHTML()}`;
}

function renderBar() {
  const s = room.s, bar = $('#bar');
  if (!bar) return;
  const g = s.g;
  bar.innerHTML = s.players.map((p) => {
    let turn = false, col = '#888';
    if (s.game === 'ludo') { col = LUDO_HEX[p.color]; turn = !g.over && Ludo.current(g) === p.color; }
    else { col = p.color === 'w' ? '#f4f1ea' : '#1b1b1b'; turn = !g.result && g.turn === p.color; }
    const on = p.bot || online(p.id), peer = room.peers[p.id];
    const voice = p.id === me.id ? Voice.active() && !Voice.muted() : peer && peer.voice;
    const place = s.game === 'ludo' ? g.winners.indexOf(p.color) : -1;
    return `<div class="pchip ${turn ? 'turn' : ''} ${on ? '' : 'off'}" data-pid="${esc(p.id)}"><span class="dot" style="background:${col}"></span><span>${esc(p.name)}${p.id === me.id ? ' (you)' : ''}</span>${p.bot ? '🤖' : ''}${voice ? '🎙️' : ''}${place >= 0 ? `<b class="medal">${['🥇', '🥈', '🥉', '4th'][place]}</b>` : ''}</div>`;
  }).join('');
}

function updateGame(prev, fresh) {
  if (!room || !room.s || !room.s.g) return;
  renderBar();
  if (room.s.game === 'ludo') updateLudo(prev, fresh); else updateChess(prev);
  const over = $('#over'), s = room.s;
  const done = s.status === 'over';
  if (over) {
    if (done && !over.dataset.shown) {
      over.dataset.shown = '1';
      let title = '', sub = '';
      if (s.game === 'ludo') {
        const first = s.players.find((p) => p.color === s.g.winners[0]);
        title = first.id === me.id ? 'You won! 🏆' : esc(first.name) + ' won! 🏆';
        sub = s.g.winners.map((c, i) => `${['🥇', '🥈', '🥉', '4th'][i]} ${esc((s.players.find((p) => p.color === c) || {}).name)}`).join('<br>');
      } else {
        const r = s.g.result;
        const w = r.winner && s.players.find((p) => p.color === r.winner);
        title = w ? (w.id === me.id ? 'You won! 🏆' : esc(w.name) + ' won') : 'Draw 🤝';
        sub = esc(r.why);
      }
      const delay = room.anim > Date.now() ? room.anim - Date.now() + 300 : 400;
      setTimeout(() => {
        if (!$('#over')) return;
        over.innerHTML = `<div class="overcard"><h2>${title}</h2><p>${sub}</p>${isHost() ? '<button class="btn big go" data-a="rematch">Play again</button>' + (room.local ? '' : '<button class="btn ghost" data-a="tolobby">Back to room</button>') : '<p class="muted">Waiting for the host…</p>'}<button class="link" data-a="hideover">Look at the board</button><button class="link" data-a="leave">${room.local ? 'Home' : 'Leave room'}</button></div>`;
        over.classList.remove('hide');
        if (title.startsWith('You won')) sfx.win();
      }, delay);
    } else if (!done) { over.classList.add('hide'); delete over.dataset.shown; }
  }
}

// ---------- Ludo view ----------
function ludoBoardSVG() {
  const s = room.s;
  const used = new Set(s.g.colors);
  let o = '<svg viewBox="0 0 15 15" class="lboard">';
  o += '<rect x="0" y="0" width="15" height="15" fill="#fff"/>';
  const yards = [[0, 0], [9, 0], [9, 9], [0, 9]];
  yards.forEach(([x, y], c) => {
    const col = LUDO_HEX[c], dim = used.has(c) ? 1 : 0.35;
    o += `<g opacity="${dim}"><rect x="${x}" y="${y}" width="6" height="6" fill="${col}"/><rect x="${x + 0.8}" y="${y + 0.8}" width="4.4" height="4.4" rx="0.5" fill="#fff"/>`;
    for (const [cx, cy] of Ludo.YARD[c]) o += `<circle cx="${cx}" cy="${cy}" r="0.62" fill="${col}" opacity="0.28"/>`;
    o += '</g>';
  });
  Ludo.TRACK.forEach(([x, y], i) => {
    let fill = '#fff';
    const st = Ludo.START.indexOf(i);
    if (st >= 0) fill = LUDO_HEX[st];
    o += `<rect x="${x}" y="${y}" width="1" height="1" fill="${fill}" stroke="#2a2a2a" stroke-width="0.04"/>`;
    if (Ludo.SAFE.has(i)) o += `<text x="${x + 0.5}" y="${y + 0.74}" font-size="0.7" text-anchor="middle" fill="${st >= 0 ? '#fff' : '#999'}">${st >= 0 ? '➜' : '★'}</text>`;
  });
  Ludo.HOMECOL.forEach((cells, c) => cells.forEach(([x, y]) => { o += `<rect x="${x}" y="${y}" width="1" height="1" fill="${LUDO_HEX[c]}" stroke="#2a2a2a" stroke-width="0.04"/>`; }));
  // centre triangles
  o += `<polygon points="6,6 7.5,7.5 6,9" fill="${LUDO_HEX[0]}"/><polygon points="6,6 9,6 7.5,7.5" fill="${LUDO_HEX[1]}"/>`;
  o += `<polygon points="9,6 9,9 7.5,7.5" fill="${LUDO_HEX[2]}"/><polygon points="6,9 9,9 7.5,7.5" fill="${LUDO_HEX[3]}"/>`;
  o += '<rect x="0" y="0" width="15" height="15" fill="none" stroke="#2a2a2a" stroke-width="0.08"/></svg>';
  return o;
}

const tokenEls = {};
let shownLudo = null; // token positions currently drawn
function ludoPlace(el, c, pos, i, all) {
  const [x, y] = Ludo.cell(c, pos, i);
  // spread tokens that share a square
  let k = 0, n = 1;
  if (pos >= 0) {
    const same = [];
    for (const [cc, arr] of Object.entries(all)) arr.forEach((p, j) => { if (p >= 0 && sameCell(+cc, p, c, pos)) same.push(cc + ':' + j); });
    n = same.length; k = same.indexOf(c + ':' + i);
  }
  const off = n > 1 ? (k - (n - 1) / 2) * 0.22 : 0;
  el.style.left = ((x + 0.5 + off) / 15) * 100 + '%';
  el.style.top = ((y + 0.5 - (n > 1 ? off * 0.4 : 0)) / 15) * 100 + '%';
  el.style.zIndex = 10 + Math.round(y * 2) + k;
}
function sameCell(c1, p1, c2, p2) {
  if (p1 === Ludo.HOME || p2 === Ludo.HOME) return false;
  const a = Ludo.cell(c1, p1, 0), b = Ludo.cell(c2, p2, 0);
  return a[0] === b[0] && a[1] === b[1];
}

function updateLudo(prev, fresh) {
  const s = room.s, g = s.g;
  const layer = $('#tokens');
  if (!layer) return;
  if (fresh || !shownLudo) {
    layer.innerHTML = '';
    for (const c of g.colors) for (let i = 0; i < 4; i++) {
      const el = document.createElement('button');
      el.className = 'token'; el.style.setProperty('--c', LUDO_HEX[c]); el.dataset.a = 'tok'; el.dataset.i = i; el.dataset.c = c;
      layer.appendChild(el); tokenEls[c + ':' + i] = el;
    }
    shownLudo = JSON.parse(JSON.stringify(g.tokens));
    drawTokens();
  }
  // Animate the last move step by step
  const L = g.last;
  if (prev && prev.g && L && L.token != null && JSON.stringify(prev.g.tokens) !== JSON.stringify(g.tokens)) {
    const path = [];
    if (L.from < 0) path.push(0); else for (let p = L.from + 1; p <= L.to; p++) path.push(p);
    const stepMs = 150;
    room.anim = Date.now() + path.length * stepMs + 250;
    path.forEach((p, k) => setTimeout(() => {
      if (!shownLudo) return;
      shownLudo[L.c][L.token] = p; drawTokens(); sfx.step();
      if (k === path.length - 1) {
        if (L.captured && L.captured.length) { sfx.cap(); L.captured.forEach(([oc, oi]) => { shownLudo[oc][oi] = -1; }); }
        shownLudo = JSON.parse(JSON.stringify(room && room.s && room.s.g ? room.s.g.tokens : shownLudo)); drawTokens();
      }
    }, k * stepMs));
  } else {
    shownLudo = JSON.parse(JSON.stringify(g.tokens)); drawTokens();
  }
  // Dice
  const d = $('#dice'), cur = s.players.find((p) => p.color === Ludo.current(g));
  const mine = cur && cur.id === me.id;
  const rolledNow = prev && prev.g && g.rollId !== prev.g.rollId;
  if (d) {
    const face = (n) => `<span class="pips p${n}">${'<i></i>'.repeat(n)}</span>`;
    if (rolledNow) {
      sfx.dice(); d.classList.add('rolling');
      let k = 0; const spin = setInterval(() => { d.innerHTML = face(1 + Math.floor(Math.random() * 6)); if (++k > 6) { clearInterval(spin); d.classList.remove('rolling'); d.innerHTML = face(g.dice); } }, 70);
    } else d.innerHTML = g.dice ? face(g.dice) : face(6);
    d.style.setProperty('--c', LUDO_HEX[Ludo.current(g)]);
    d.classList.toggle('ready', mine && !g.rolled && !g.over);
    d.disabled = !(mine && !g.rolled && !g.over);
  }
  const tl = $('#turnlabel');
  if (tl && cur) {
    let t;
    if (g.over) t = 'Game over';
    else if (g.last && g.last.three && !g.rolled && prev && prev.g && prev.g.turn !== g.turn) t = esc(LUDO_NAME[g.last.c]) + ' rolled three 6s – turn lost';
    else if (mine) t = !g.rolled ? 'Your turn – tap the dice' : g.pendingPass ? 'No move possible' : 'Tap a glowing token';
    else t = `${esc(cur.name)}’s turn${g.pendingPass ? ' – no move' : ''}`;
    tl.innerHTML = t;
    tl.style.color = LUDO_HEX[Ludo.current(g)];
  }
  if (prev && prev.g && prev.g.turn !== g.turn && mine) sfx.turn();
  // highlight movable tokens
  const mv = mine && g.rolled ? Ludo.movable(g) : [];
  Object.entries(tokenEls).forEach(([k, el]) => {
    const [c, i] = k.split(':').map(Number);
    el.classList.toggle('can', c === Ludo.current(g) && mv.includes(i));
  });
  // Only one possible move: play it after a moment
  if (mine && g.rolled && mv.length === 1 && store.get('automove', true)) {
    const rid0 = g.rollId;
    setTimeout(() => { if (room && room.s && room.s.g && room.s.g.rollId === rid0 && room.s.g.rolled) act({ type: 'move', i: mv[0] }); }, 650);
  }
}
function drawTokens() {
  if (!shownLudo) return;
  for (const [c, arr] of Object.entries(shownLudo)) arr.forEach((p, i) => {
    const el = tokenEls[c + ':' + i];
    if (el) { ludoPlace(el, +c, p, i, shownLudo); el.classList.toggle('home', p === Ludo.HOME); }
  });
}

// ---------- Chess view ----------
const GLYPH = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };
function myChessColor() { const p = room.s.players.find((x) => x.id === me.id); return p ? p.color : null; }
function updateChess(prev) {
  const s = room.s, g = s.g, el = $('#board');
  if (!el) return;
  const mine = myChessColor();
  const flip = mine === 'b';
  const sel = ui.chessSel;
  const legal = sel != null && !g.result && mine === g.turn ? Chess.legal(g).filter((m) => m.from === sel) : [];
  const targets = new Set(legal.map((m) => m.to));
  const check = !g.result || g.result.why === 'Checkmate' ? (Chess.inCheck(g) ? Chess.kingSq(g.b, g.turn) : -1) : -1;
  let h = '';
  for (let k = 0; k < 64; k++) {
    const sq = flip ? 63 - k : k;
    const r = sq >> 3, c = sq & 7, p = g.b[sq];
    const cls = ['sq', (r + c) % 2 ? 'dk' : 'lt'];
    if (g.last && (g.last.from === sq || g.last.to === sq)) cls.push('last');
    if (sel === sq) cls.push('sel');
    if (targets.has(sq)) cls.push(p ? 'hitcap' : 'hit');
    if (sq === check) cls.push('check');
    const lab = (flip ? r === 0 : r === 7) ? `<i class="f">${'abcdefgh'[c]}</i>` : '';
    const rl = (flip ? c === 7 : c === 0) ? `<i class="r">${8 - r}</i>` : '';
    h += `<button class="${cls.join(' ')}" data-a="sq" data-s="${sq}">${lab}${rl}${p ? `<span class="pc ${Chess.colorOf(p)}">${GLYPH[p.toLowerCase()]}︎</span>` : ''}</button>`;
  }
  el.innerHTML = h;
  // captured pieces
  const count = (b) => { const n = {}; b.forEach((p) => { if (p) n[p] = (n[p] || 0) + 1; }); return n; };
  const now = count(g.b), full = { P: 8, N: 2, B: 2, R: 2, Q: 1, p: 8, n: 2, b: 2, r: 2, q: 1 };
  const lost = (col) => Object.keys(full).filter((p) => Chess.colorOf(p) === col).map((p) => GLYPH[p.toLowerCase()].repeat(Math.max(0, full[p] - (now[p] || 0)))).join('');
  const top = flip ? 'w' : 'b', bot = flip ? 'b' : 'w';
  const ct = $('#capTop'), cb = $('#capBot');
  if (ct) ct.innerHTML = `<span class="pc ${top}">${lost(top)}</span>`;
  if (cb) cb.innerHTML = `<span class="pc ${bot}">${lost(bot)}</span>`;
  const mv = $('#moves');
  if (mv) {
    let t = '';
    for (let i = 0; i < g.moves.length; i += 2) t += `<span><i>${i / 2 + 1}.</i> ${esc(g.moves[i])} ${esc(g.moves[i + 1] || '')}</span>`;
    mv.innerHTML = t || '<span class="muted">' + (mine ? (mine === g.turn ? 'Your move – you are ' + (mine === 'w' ? 'White' : 'Black') : 'Waiting for the other player') : 'Watching') + '</span>';
    mv.scrollLeft = mv.scrollWidth;
  }
  if (prev && prev.g && prev.g.moves.length !== g.moves.length) {
    const lm = g.moves[g.moves.length - 1] || '';
    if (lm.includes('x')) sfx.cap(); else sfx.move();
    if (mine === g.turn && !g.result) sfx.turn();
  }
  if (ui.promo) showPromo();
}
function chessTap(sq) {
  const g = room.s.g, mine = myChessColor();
  if (!mine || g.result) return;
  if (mine !== g.turn) { toast('Wait for your turn'); return; }
  const p = g.b[sq];
  if (ui.chessSel != null) {
    const ms = Chess.legal(g).filter((m) => m.from === ui.chessSel && m.to === sq);
    if (ms.length) {
      if (ms[0].promo) { ui.promo = { from: ui.chessSel, to: sq }; ui.chessSel = null; updateChess(null); return; }
      act({ type: 'move', from: ui.chessSel, to: sq }); ui.chessSel = null; updateChess(null); return;
    }
  }
  ui.chessSel = p && Chess.colorOf(p) === mine && ui.chessSel !== sq ? sq : null;
  updateChess(null);
}
function showPromo() {
  const over = $('#over'), col = myChessColor();
  over.classList.remove('hide');
  over.innerHTML = `<div class="overcard"><h2>Promote pawn to</h2><div class="promo">${['q', 'r', 'b', 'n'].map((t) => `<button data-a="promo" data-p="${t}"><span class="pc ${col}">${GLYPH[t]}︎</span></button>`).join('')}</div><button class="link" data-a="promo" data-p="">Cancel</button></div>`;
}

// ---------- Settings / menu sheets ----------
function sheet(html) {
  let el = $('#modal');
  if (!el) { el = document.createElement('div'); el.id = 'modal'; document.body.appendChild(el); }
  el.innerHTML = html ? `<div class="mbg" data-a="closemodal"></div><div class="mcard">${html}</div>` : '';
}
function settingsSheet() {
  sheet(`<h2>Settings</h2>
    <label class="tog"><input type="checkbox" id="setMute" ${store.get('mute', false) ? 'checked' : ''}> Mute game sounds</label>
    <label class="tog"><input type="checkbox" id="setAuto" ${store.get('automove', true) ? 'checked' : ''}> Ludo: auto-move when only one token can move</label>
    <button class="btn wide" data-a="update">Check for update</button><p class="muted" id="updmsg">Version ${Updater.version()}</p>
    <button class="btn ghost wide" data-a="shareapp">Share the app with friends</button>
    <button class="link" data-a="closemodal">Close</button>`);
}
function menuSheet() {
  const s = room.s;
  sheet(`<h2>Game</h2>
    ${s.game === 'chess' && myChessColor() && s.status === 'playing' ? '<button class="btn wide ghost" data-a="resign">Resign</button>' : ''}
    ${isHost() && s.status !== 'lobby' && !room.local ? '<button class="btn wide ghost" data-a="tolobby">End game, back to room</button>' : ''}
    ${isHost() ? '<button class="btn wide ghost" data-a="rematch">Restart game</button>' : ''}
    ${!room.local ? '<button class="btn wide ghost" data-a="invite">Invite more friends</button>' : ''}
    <label class="tog"><input type="checkbox" id="setMute" ${store.get('mute', false) ? 'checked' : ''}> Mute game sounds</label>
    <button class="btn wide danger" data-a="leave">Leave ${room.local ? 'game' : 'room'}</button>
    <button class="link" data-a="closemodal">Close</button>`);
}

function openExternal(url) {
  const a = document.createElement('a'); a.href = url; a.target = '_blank'; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove();
}
function inviteText() {
  const s = room.s;
  return `Let's play ${s.game === 'ludo' ? 'Ludo 🎲' : 'Chess ♞'} on Kalikkalam!\nRoom code: *${s.code}*\n\nNo app yet? Download it here (Android): ${APK_URL}`;
}
async function copyText(t, msg) {
  try { await navigator.clipboard.writeText(t); toast(msg || 'Copied'); }
  catch { const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); toast(msg || 'Copied'); } catch { toast(t, 5000); } ta.remove(); }
}

function needName() {
  const n = ($('#name') && $('#name').value.trim()) || me.name;
  if (!n) { toast('Type your name first'); const i = $('#name'); if (i) i.focus(); return false; }
  me.name = n.slice(0, 16); store.set('name', me.name); return true;
}

// ---------- Events ----------
document.addEventListener('click', async (e) => {
  const t = e.target.closest('[data-a]');
  if (!t) return;
  const a = t.dataset.a;
  try { if (actx && actx.state === 'suspended') actx.resume(); } catch { /* */ }
  switch (a) {
    case 'settings': settingsSheet(); break;
    case 'menu': menuSheet(); break;
    case 'closemodal': sheet(''); break;
    case 'create': if (needName()) createRoom(t.dataset.g, false); break;
    case 'join': if (needName()) joinRoom($('#code').value); break;
    case 'rejoin': if (needName()) joinRoom(store.get('lastRoom', '')); break;
    case 'retry': joinRoom(room.code); break;
    case 'bot-ludo': if (needName()) createRoom('ludo', true, { count: +t.dataset.n }); break;
    case 'bot-chess': if (needName()) { const side = Math.random() < 0.5 ? 'w' : 'b'; createRoom('chess', true, { level: +t.dataset.l, side }); toast(side === 'w' ? 'You play White' : 'You play Black – computer moves first'); } break;
    case 'leave': sheet(''); leaveRoom(false); break;
    case 'invite': sheet(''); openExternal('https://wa.me/?text=' + encodeURIComponent(inviteText())); break;
    case 'copy': copyText(room.s.code, 'Room code copied'); break;
    case 'shareapp': openExternal('https://wa.me/?text=' + encodeURIComponent('Play Ludo and Chess with me on Kalikkalam! Download (Android): ' + APK_URL)); break;
    case 'setGame': act({ type: 'setGame', game: t.dataset.g }); break;
    case 'addBot': act({ type: 'addBot' }); break;
    case 'kick': act({ type: 'kick', id: t.dataset.id }); break;
    case 'sit': room.sitAsked = true; act({ type: 'sit', name: me.name }); break;
    case 'level': act({ type: 'level', level: +t.dataset.l }); break;
    case 'start': act({ type: 'start' }); break;
    case 'rematch': sheet(''); act({ type: 'rematch' }); break;
    case 'tolobby': sheet(''); act({ type: 'lobby' }); break;
    case 'hideover': $('#over').classList.add('hide'); break;
    case 'roll': if (Date.now() < room.anim) return; act({ type: 'roll' }); break;
    case 'tok': {
      const g = room.s.g, c = +t.dataset.c, i = +t.dataset.i;
      const cur = room.s.players.find((p) => p.color === Ludo.current(g));
      if (cur && cur.id === me.id && c === Ludo.current(g) && g.rolled && Ludo.movable(g).includes(i)) act({ type: 'move', i });
      break;
    }
    case 'sq': chessTap(+t.dataset.s); break;
    case 'promo': { const p = ui.promo; ui.promo = null; $('#over').classList.add('hide'); if (p && t.dataset.p) act({ type: 'move', from: p.from, to: p.to, promo: t.dataset.p }); updateChess(null); break; }
    case 'resign': sheet(''); if (confirmBox()) act({ type: 'resign' }); break;
    case 'chat': ui.chatOpen = !ui.chatOpen; if (ui.chatOpen) ui.unread = 0; $('#chat').classList.toggle('open', ui.chatOpen); renderChat(); if (ui.chatOpen) setTimeout(() => $('#chatin') && $('#chatin').focus(), 250); break;
    case 'emo': sendEmoji(t.dataset.e); break;
    case 'voice': await Voice.toggle(); renderPlayers(); break;
    case 'update': Updater.check($('#updmsg')); break;
    default: break;
  }
});
function confirmBox() { try { return window.confirm('Resign this game?'); } catch { return true; } }
document.addEventListener('submit', (e) => {
  if (e.target.id === 'chatform') { e.preventDefault(); const i = $('#chatin'); sendChat(i.value); i.value = ''; }
});
document.addEventListener('change', (e) => {
  if (e.target.id === 'setMute') store.set('mute', e.target.checked);
  if (e.target.id === 'setAuto') store.set('automove', e.target.checked);
  if (e.target.id === 'name') { me.name = e.target.value.trim().slice(0, 16); store.set('name', me.name); }
});
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'code') { if (needName()) joinRoom(e.target.value); } });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && room && room.ch) { room.ch.reconnectNow(); send({ t: 'hello', proto: PROTO }); } });

// Android back button (Capacitor)
try {
  const App = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
  if (App) App.addListener('backButton', () => {
    if ($('#modal') && $('#modal').innerHTML) return sheet('');
    if (ui.chatOpen) { ui.chatOpen = false; $('#chat').classList.remove('open'); return; }
    if (ui.screen !== 'home') { if (room && !room.local && room.s && room.s.status === 'playing') return menuSheet(); return leaveRoom(false); }
    App.exitApp();
  });
} catch { /* */ }

window.KK = { get room() { return room; }, me, act, ui, Chess, Ludo }; // for testing
render();
setTimeout(() => Updater.auto(), 4000);
