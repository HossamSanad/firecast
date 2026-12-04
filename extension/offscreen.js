// Hidden page: captures the tab and sends it to every screen waiting at the
// FireCast address. Same handshake as the /cast page of the FireCast server.
// It lives only while a cast is running (see background.js).

const MAX_SCREENS = 6; // each screen costs one video encode; keep it bounded
const MAX_PENDING = 64; // ICE candidates held while waiting for an answer

const id = 'ext-' + Math.random().toString(36).slice(2, 10);
const receivers = new Set();
const peers = new Map(); // receiver id -> { pc, pending }

let stream = null;
let base = '';
let settings = { res: 1080, fps: 30, rate: 12e6, fit: 'cover' };
let es = null;
let title = '';
let linkUp = false;
let statsLine = '';
let lastStat = null;
let statsTimer = null;

let chain = Promise.resolve();
function send(to, data) {
  chain = chain.then(() => fetch(base + '/signal', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: id, to, data }),
  })).catch(() => {});
}

function status() {
  return { casting: !!stream, title, address: base, screens: receivers.size, linkUp, stats: statsLine };
}

function videoLimits() {
  const c = { frameRate: { max: settings.fps } };
  if (settings.res) { c.height = { max: settings.res }; c.width = { max: Math.round(settings.res * 16 / 9) }; }
  return c;
}

function preferH264(pc) {
  const caps = RTCRtpSender.getCapabilities('video');
  if (!caps) return;
  const rank = (c) => (/h264/i.test(c.mimeType) ? 0 : 1);
  const codecs = caps.codecs.slice().sort((a, b) => rank(a) - rank(b));
  for (const t of pc.getTransceivers()) {
    if (t.sender.track && t.sender.track.kind === 'video') {
      try { t.setCodecPreferences(codecs); } catch {}
    }
  }
}

async function tune(pc) {
  for (const sender of pc.getSenders()) {
    if (!sender.track || sender.track.kind !== 'video') continue;
    const p = sender.getParameters();
    if (!p.encodings || !p.encodings.length) p.encodings = [{}];
    p.encodings[0].maxBitrate = settings.rate;
    p.encodings[0].maxFramerate = settings.fps;
    await sender.setParameters(p).catch(() => {});
  }
}

function drop(rid) {
  const peer = peers.get(rid);
  if (!peer) return;
  clearTimeout(peer.retry);
  peer.pc.onconnectionstatechange = null;
  peer.pc.onicecandidate = null;
  peer.pc.close();
  peers.delete(rid);
}

async function connect(rid) {
  drop(rid);
  if (!stream) return;
  const pc = new RTCPeerConnection({ iceServers: [] });
  const peer = { pc, pending: [], retry: 0 };
  peers.set(rid, peer);

  stream.getTracks().forEach((t) => pc.addTrack(t, stream));
  preferH264(pc);
  pc.onicecandidate = (e) => { if (e.candidate) send(rid, { candidate: e.candidate }); };
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'failed' && peers.get(rid) === peer) {
      peer.retry = setTimeout(() => { if (receivers.has(rid) && peers.get(rid) === peer) connect(rid); }, 1500);
    }
  };

  const offer = await pc.createOffer();
  await pc.setLocalDescription(offer);
  send(rid, { sdp: pc.localDescription });
  send(rid, { fit: settings.fit });
}

async function onSignal(rid, data) {
  const peer = peers.get(rid);
  if (!peer) return;
  if (data.sdp && data.sdp.type === 'answer') {
    await peer.pc.setRemoteDescription(data.sdp);
    for (const c of peer.pending) await peer.pc.addIceCandidate(c).catch(() => {});
    peer.pending = [];
    await tune(peer.pc);
  } else if (data.candidate) {
    if (peer.pc.remoteDescription) peer.pc.addIceCandidate(data.candidate).catch(() => {});
    else if (peer.pending.length < MAX_PENDING) peer.pending.push(data.candidate);
  }
}

function join(rid) {
  if (!receivers.has(rid) && receivers.size >= MAX_SCREENS) return;
  receivers.add(rid);
  connect(rid).catch(() => {});
}

function leave(rid) {
  receivers.delete(rid);
  drop(rid);
}

function openLink() {
  es = new EventSource(base + '/events?role=sender&id=' + id);
  es.onopen = () => { linkUp = true; };
  es.onerror = () => { linkUp = false; };
  es.onmessage = (e) => {
    let msg;
    try { msg = JSON.parse(e.data); } catch { return; }
    if (msg.type === 'receivers') {
      [...receivers].forEach((r) => { if (!msg.ids.includes(r)) leave(r); });
      msg.ids.forEach(join);
    } else if (msg.type === 'join') {
      join(msg.id);
    } else if (msg.type === 'leave') {
      leave(msg.id);
    } else if (msg.type === 'signal') {
      onSignal(msg.from, msg.data).catch(() => {});
    }
  };
}

async function pollStats() {
  const first = peers.values().next().value;
  if (!first) { statsLine = ''; lastStat = null; return; }
  const report = await first.pc.getStats();
  report.forEach((s) => {
    if (s.type !== 'outbound-rtp' || s.kind !== 'video') return;
    if (lastStat && s.timestamp > lastStat.t) {
      const mbps = ((s.bytesSent - lastStat.b) * 8) / (s.timestamp - lastStat.t) / 1000;
      statsLine = `${s.frameWidth || '?'}×${s.frameHeight || '?'} · ${Math.round(s.framesPerSecond || 0)} fps · ${mbps.toFixed(1)} Mbps`;
    }
    lastStat = { b: s.bytesSent, t: s.timestamp };
  });
}

async function start(msg) {
  if (stream) await stop(true);
  base = msg.address;
  settings = msg.settings;
  title = msg.title || '';

  // Fail early with a clear message if nothing is listening at the address.
  try {
    const r = await fetch(base + '/info', { cache: 'no-store', signal: AbortSignal.timeout(4000) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
  } catch {
    throw new Error('Nothing answers at ' + base.replace(/^https?:\/\//, '') + '. Is FireCast running there?');
  }

  const video = { chromeMediaSource: 'tab', chromeMediaSourceId: msg.streamId, maxFrameRate: settings.fps };
  if (settings.res) { video.maxHeight = settings.res; video.maxWidth = Math.round(settings.res * 16 / 9); }

  stream = await navigator.mediaDevices.getUserMedia({
    audio: { mandatory: { chromeMediaSource: 'tab', chromeMediaSourceId: msg.streamId } },
    video: { mandatory: video },
  });
  const vt = stream.getVideoTracks()[0];
  vt.contentHint = 'motion';
  vt.onended = () => stop(); // the tab was closed or navigated away from capture

  openLink();
  statsTimer = setInterval(() => pollStats().catch(() => {}), 2000);
  chrome.runtime.sendMessage({ target: 'bg', type: 'state', casting: true }).catch(() => {});
  return status();
}

// Releases everything: capture, encoders, connections, timers. Unless we are
// about to start again, the service worker then closes this page entirely.
async function stop(restarting) {
  if (stream) {
    stream.getTracks().forEach((t) => { t.onended = null; t.stop(); });
    stream = null;
    send('*', { stopped: true });
    await chain;
  }
  [...peers.keys()].forEach(drop);
  receivers.clear();
  if (es) { es.close(); es = null; }
  clearInterval(statsTimer);
  statsTimer = null;
  linkUp = false;
  statsLine = '';
  lastStat = null;
  if (!restarting) chrome.runtime.sendMessage({ target: 'bg', type: 'state', casting: false }).catch(() => {});
  return status();
}

async function retune(next) {
  settings = next;
  if (!stream) return status();
  send('*', { fit: settings.fit });
  await stream.getVideoTracks()[0].applyConstraints(videoLimits()).catch(() => {});
  for (const { pc } of peers.values()) await tune(pc);
  return status();
}

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (!msg || msg.target !== 'offscreen') return;
  const run = msg.type === 'start' ? start(msg)
    : msg.type === 'stop' ? stop()
    : msg.type === 'settings' ? retune(msg.settings)
    : Promise.resolve(status());
  run.then((s) => reply({ ok: true, status: s }))
    .catch((e) => reply({ ok: false, error: String((e && e.message) || e) }));
  return true;
});
