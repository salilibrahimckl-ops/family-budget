// ---------- Voice chat (WebRTC, peer to peer; signalling goes through the room) ----------
/* global send, room, me, toast */
const Voice = (() => {
  let stream = null, muted = false;
  const pcs = {}; // peerId -> RTCPeerConnection
  const ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
  const active = () => !!stream;

  function audioEl(id) {
    let a = document.getElementById('aud-' + id);
    if (!a) { a = document.createElement('audio'); a.id = 'aud-' + id; a.autoplay = true; a.playsInline = true; document.body.appendChild(a); }
    return a;
  }
  function close(id) {
    const pc = pcs[id];
    if (pc) { try { pc.close(); } catch { /* */ } delete pcs[id]; }
    const a = document.getElementById('aud-' + id); if (a) a.remove();
  }
  function make(id) {
    close(id);
    const pc = new RTCPeerConnection({ iceServers: ICE });
    pcs[id] = pc;
    stream.getTracks().forEach((t) => pc.addTrack(t, stream));
    pc.onicecandidate = (e) => { if (e.candidate) send({ t: 'rtc', to: id, kind: 'ice', data: e.candidate.toJSON() }); };
    pc.ontrack = (e) => { const a = audioEl(id); a.srcObject = e.streams[0]; a.play().catch(() => {}); };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed') { close(id); if (active() && me.id < id) setTimeout(() => call(id), 2000); }
    };
    return pc;
  }
  async function call(id) {
    if (!active() || !room) return;
    const pc = make(id);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    send({ t: 'rtc', to: id, kind: 'offer', data: { type: offer.type, sdp: offer.sdp } });
  }
  async function signal(from, kind, data) {
    if (!active()) return;
    try {
      if (kind === 'offer') {
        const pc = make(from);
        await pc.setRemoteDescription(data);
        const ans = await pc.createAnswer();
        await pc.setLocalDescription(ans);
        send({ t: 'rtc', to: from, kind: 'answer', data: { type: ans.type, sdp: ans.sdp } });
      } else if (kind === 'answer' && pcs[from]) {
        await pcs[from].setRemoteDescription(data);
      } else if (kind === 'ice' && pcs[from]) {
        await pcs[from].addIceCandidate(data).catch(() => {});
      }
    } catch (e) { console.warn('voice', e); }
  }
  async function start() {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false });
    } catch (e) {
      toast('Microphone not allowed – allow it in phone Settings → Apps → Kalikkalam → Permissions', 5000);
      return;
    }
    muted = false;
    send({ t: 'voice', on: true });
    for (const [id, p] of Object.entries(room.peers)) if (p.voice && me.id < id) call(id);
    toast('Voice on – friends who tap 🎧 Voice can hear you');
  }
  function stop() {
    if (!stream) return;
    stream.getTracks().forEach((t) => t.stop());
    stream = null;
    Object.keys(pcs).forEach(close);
    try { send({ t: 'voice', on: false }); } catch { /* */ }
  }
  return {
    active,
    muted: () => muted,
    async toggle() {
      if (!active()) return start();
      if (!muted) { muted = true; stream.getAudioTracks().forEach((t) => { t.enabled = false; }); send({ t: 'voice', on: true }); toast('Mic muted – tap again to leave voice'); return; }
      stop(); toast('Left voice chat');
    },
    stop,
    signal,
    peerVoice(id, on) {
      if (!on) return close(id);
      if (active() && me.id < id && !pcs[id]) call(id);
    },
    peerLeft: close,
  };
})();
