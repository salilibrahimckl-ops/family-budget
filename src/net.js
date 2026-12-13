// ---------- Online rooms ----------
// Each room is a Supabase Realtime "broadcast" channel (no database tables needed).
// Messages go to everyone else in the room. For testing in one browser, ?local=1 uses BroadcastChannel instead.
const Net = (() => {
  const CFG = window.__KK_CLOUD || {};
  const LOCAL = /[?&]local=1/.test(location.search);

  function supabaseChannel(topic, onMsg, onStatus) {
    let ws = null, ref = 0, joinRef = null, hb = null, closed = false, joined = false, retry = 0;
    const queue = [];
    const url = CFG.url.replace(/^http/, 'ws').replace(/\/$/, '') + '/realtime/v1/websocket?apikey=' + encodeURIComponent(CFG.key) + '&vsn=1.0.0';
    const sendRaw = (o) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); };
    function connect() {
      if (closed) return;
      onStatus('connecting');
      try { ws = new WebSocket(url); } catch (e) { onStatus('offline'); return setTimeout(connect, 3000); }
      ws.onopen = () => {
        retry = 0;
        joinRef = String(++ref);
        sendRaw({ topic: 'realtime:' + topic, event: 'phx_join', join_ref: joinRef, ref: joinRef,
          payload: { config: { broadcast: { self: false, ack: false }, presence: { key: '' }, postgres_changes: [], private: false } } });
        clearInterval(hb);
        hb = setInterval(() => sendRaw({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: String(++ref) }), 25000);
      };
      ws.onmessage = (ev) => {
        let m; try { m = JSON.parse(ev.data); } catch { return; }
        if (m.event === 'phx_reply' && m.ref === joinRef) {
          if (m.payload && m.payload.status === 'ok') {
            joined = true; onStatus('online');
            while (queue.length) send(queue.shift());
          } else { onStatus('error', m.payload && m.payload.response); }
        } else if (m.event === 'broadcast' && m.payload) {
          onMsg(m.payload.payload);
        } else if (m.event === 'phx_error' || m.event === 'phx_close') {
          joined = false;
        }
      };
      ws.onclose = () => {
        joined = false; clearInterval(hb);
        if (closed) return;
        onStatus('reconnecting');
        setTimeout(connect, Math.min(1000 * 2 ** retry++, 8000));
      };
      ws.onerror = () => { try { ws.close(); } catch { /* */ } };
    }
    function send(payload) {
      if (!joined) { if (queue.length < 50) queue.push(payload); return; }
      sendRaw({ topic: 'realtime:' + topic, event: 'broadcast', join_ref: joinRef, ref: String(++ref),
        payload: { type: 'broadcast', event: 'm', payload } });
    }
    connect();
    return {
      send,
      close() { closed = true; clearInterval(hb); try { sendRaw({ topic: 'realtime:' + topic, event: 'phx_leave', payload: {}, ref: String(++ref) }); ws.close(); } catch { /* */ } },
      reconnectNow() { if (!joined && ws) { try { ws.close(); } catch { /* */ } } },
    };
  }

  function localChannel(topic, onMsg, onStatus) {
    const bc = new BroadcastChannel('kk-' + topic);
    bc.onmessage = (e) => onMsg(e.data);
    setTimeout(() => onStatus('online'), 50);
    return { send: (p) => bc.postMessage(p), close: () => bc.close(), reconnectNow() {} };
  }

  function open(code, onMsg, onStatus) {
    const topic = 'kk-room-' + code.toUpperCase();
    if (LOCAL || !CFG.url) return localChannel(topic, onMsg, onStatus);
    return supabaseChannel(topic, onMsg, onStatus);
  }
  return { open };
})();
