#!/usr/bin/env node
// FireCast — cast this laptop's screen to any browser on the local network
// (built for the Amazon Fire TV Stick's Silk browser). No dependencies, no
// accounts, no time limits: video goes laptop -> TV directly over WebRTC,
// this server only serves the two pages and relays the connection handshake.

const http = require('http');
const https = require('https');
const net = require('net');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');

const args = process.argv.slice(2);
const NO_OPEN = args.includes('--no-open');
const PORTS = process.env.PORT ? [Number(process.env.PORT)] : [80, 7878, 7879];

const PAGES = {
  '/': 'receiver.html',
  '/tv': 'receiver.html',
  '/cast': 'sender.html',
};

const MAX_CLIENTS = 32; // open connections kept at once

/** id -> { role, res, ip, localIp } */
const clients = new Map();

const cleanIp = (ip) => (ip || '').replace(/^::ffff:/, '');
const isLoopback = (ip) => ip === '127.0.0.1' || ip === '::1';

// The address other devices on the Wi-Fi can reach this machine at. Virtual
// adapters (VPNs, Docker, WSL, VirtualBox...) are skipped where recognisable.
function lanIp() {
  const virtual = /^(lo|docker|br-|veth|virbr|vmnet|vboxnet|utun|tun|tap|tailscale|zt|wg|awdl|llw|bridge)|virtual|vethernet|vmware|hyper-v|wsl|loopback|bluetooth/i;
  const isPrivate = (ip) => /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
  const all = [];
  for (const [name, addrs] of Object.entries(os.networkInterfaces())) {
    for (const a of addrs || []) {
      if (a.family !== 'IPv4' || a.internal || a.address.startsWith('169.254.')) continue;
      const score = (virtual.test(name) ? 0 : 2) + (isPrivate(a.address) ? 1 : 0);
      all.push({ address: a.address, score });
    }
  }
  all.sort((a, b) => b.score - a.score);
  return all.length ? all[0].address : '127.0.0.1';
}

function push(id, msg) {
  const c = clients.get(id);
  if (c) c.res.write(`data: ${JSON.stringify(msg)}\n\n`);
}

function pushRole(role, msg) {
  for (const [id, c] of clients) if (c.role === role) push(id, msg);
}

// Browsers hide their LAN address behind random "xxxx.local" mDNS names, which
// the Fire TV often cannot resolve. We know each peer's real address from its
// HTTP connection, so swap it in.
function fixCandidate(data, fromId, toId) {
  const cand = data && data.candidate && data.candidate.candidate;
  if (!cand || !/\.local\b/.test(cand)) return data;
  const from = clients.get(fromId);
  const to = clients.get(toId);
  if (!from || !to) return data;
  // A peer on this machine (loopback) is reachable at whatever address the
  // other peer used to reach this server.
  let ip = isLoopback(from.ip) ? (isLoopback(to.ip) ? '127.0.0.1' : to.localIp) : from.ip;
  if (!ip || ip.includes(':')) return data;
  return {
    ...data,
    candidate: { ...data.candidate, candidate: cand.replace(/\S+\.local\b/, ip) },
  };
}

function handleEvents(req, res, url) {
  const role = url.searchParams.get('role') === 'sender' ? 'sender' : 'receiver';
  const id = (url.searchParams.get('id') || '').slice(0, 64);
  if (!id) return void res.writeHead(400).end('missing id');
  if (!clients.has(id) && clients.size >= MAX_CLIENTS) return void res.writeHead(503).end('too many screens');

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.write('retry: 1500\n\n');

  const old = clients.get(id);
  if (old) old.res.end();

  const client = {
    role,
    res,
    ip: cleanIp(req.socket.remoteAddress),
    localIp: cleanIp(req.socket.localAddress),
  };
  clients.set(id, client);

  if (role === 'receiver') {
    console.log(`  TV connected    (${client.ip})`);
    pushRole('sender', { type: 'join', id });
  } else {
    const ids = [...clients].filter(([, c]) => c.role === 'receiver').map(([rid]) => rid);
    push(id, { type: 'receivers', ids });
  }

  const ping = setInterval(() => res.write(': ping\n\n'), 15000);
  req.on('close', () => {
    clearInterval(ping);
    if (clients.get(id) !== client) return; // replaced by a reconnect
    clients.delete(id);
    if (role === 'receiver') {
      console.log(`  TV disconnected (${client.ip})`);
      pushRole('sender', { type: 'leave', id });
    }
  });
}

function handleSignal(req, res) {
  let body = '';
  req.on('data', (chunk) => {
    body += chunk;
    if (body.length > 1e6) req.destroy();
  });
  req.on('end', () => {
    try {
      const { from, to, data } = JSON.parse(body);
      if (to === '*') {
        pushRole('receiver', { type: 'signal', from, data });
      } else {
        push(to, { type: 'signal', from, data: fixCandidate(data, from, to) });
      }
      res.writeHead(204).end();
    } catch {
      res.writeHead(400).end('bad json');
    }
  });
}

let port = 0;

const app = (req, res) => {
  // Let the FireCast Chrome extension (and nothing else) talk to us cross-origin.
  const origin = req.headers.origin || '';
  if (origin.startsWith('chrome-extension://')) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Allow-Private-Network', 'true');
    res.setHeader('Vary', 'Origin');
    if (req.method === 'OPTIONS') return void res.writeHead(204).end();
  }
  const url = new URL(req.url, 'http://x');

  if (url.pathname === '/events') return handleEvents(req, res, url);
  if (url.pathname === '/signal' && req.method === 'POST') return handleSignal(req, res);
  if (url.pathname === '/info') {
    const host = lanIp() + (port === 80 ? '' : `:${port}`);
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    return void res.end(JSON.stringify({ tvUrl: `http://${host}`, host }));
  }

  const page = PAGES[url.pathname];
  if (!page) return void res.writeHead(404).end('not found');
  fs.readFile(path.join(__dirname, page), (err, buf) => {
    if (err) return void res.writeHead(500).end('missing ' + page);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(buf);
  });
};

// Fire TV's Silk browser often insists on https://, so the same port answers
// both plain HTTP and HTTPS (with a self-signed certificate made on first run).
// Minimal self-signed X.509 certificate (ECDSA P-256) for this machine's
// address, built by hand so no external tool such as openssl is required.
function selfSignedCert(ip) {
  const der = (tag, ...parts) => {
    const body = Buffer.concat(parts);
    const len = [];
    if (body.length < 128) len.push(body.length);
    else {
      let n = body.length;
      while (n) { len.unshift(n & 255); n >>= 8; }
      len.unshift(0x80 | len.length);
    }
    return Buffer.concat([Buffer.from([tag, ...len]), body]);
  };
  const seq = (...p) => der(0x30, ...p);
  const oid = (str) => {
    const a = str.split('.').map(Number);
    const out = [a[0] * 40 + a[1]];
    for (const v of a.slice(2)) {
      const part = [v & 127];
      for (let n = v >>> 7; n; n >>>= 7) part.unshift((n & 127) | 128);
      out.push(...part);
    }
    return der(0x06, Buffer.from(out));
  };
  const time = (d) => der(0x17, Buffer.from(d.toISOString().replace(/[-:T]/g, '').slice(2, 14) + 'Z'));

  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const serial = crypto.randomBytes(8);
  serial[0] = (serial[0] & 0x7f) | 0x40; // positive, minimal encoding
  const sigAlg = seq(oid('1.2.840.10045.4.3.2')); // ecdsa-with-SHA256
  const name = seq(der(0x31, seq(oid('2.5.4.3'), der(0x0c, Buffer.from('FireCast')))));
  const now = Date.now();
  const san = seq(
    der(0x87, Buffer.from(ip.split('.').map(Number))),
    der(0x82, Buffer.from('localhost')),
    der(0x87, Buffer.from([127, 0, 0, 1])),
  );
  const tbs = seq(
    der(0xa0, der(0x02, Buffer.from([2]))), // version 3
    der(0x02, serial),
    sigAlg,
    name,
    seq(time(new Date(now - 864e5)), time(new Date(now + 800 * 864e5))),
    name,
    publicKey.export({ type: 'spki', format: 'der' }),
    der(0xa3, seq(seq(oid('2.5.29.17'), der(0x04, san)))),
  );
  const signature = crypto.sign('sha256', tbs, privateKey);
  const cert = seq(tbs, sigAlg, der(0x03, Buffer.from([0]), signature));
  const pem = cert.toString('base64').match(/.{1,64}/g).join('\n');
  return {
    key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
    cert: `-----BEGIN CERTIFICATE-----\n${pem}\n-----END CERTIFICATE-----\n`,
  };
}

function loadCert() {
  const dir = path.join(__dirname, '.cert');
  const key = path.join(dir, 'key.pem');
  const cert = path.join(dir, 'cert.pem');
  const ipFile = path.join(dir, 'ip.txt');
  const ip = lanIp();
  try {
    if (!fs.existsSync(cert) || fs.readFileSync(ipFile, 'utf8') !== ip) {
      fs.mkdirSync(dir, { recursive: true });
      const made = selfSignedCert(ip);
      fs.writeFileSync(key, made.key, { mode: 0o600 });
      fs.writeFileSync(cert, made.cert);
      fs.writeFileSync(ipFile, ip);
    }
    return { key: fs.readFileSync(key), cert: fs.readFileSync(cert) };
  } catch {
    return null;
  }
}

const httpServer = http.createServer(app);
const tls = loadCert();
const httpsServer = tls ? https.createServer(tls, app) : null;

const server = net.createServer((sock) => {
  sock.on('error', () => {});
  sock.once('data', (buf) => {
    sock.pause();
    const isTls = buf[0] === 22; // TLS handshake record
    if (isTls && !httpsServer) return void sock.destroy();
    sock.unshift(buf);
    (isTls ? httpsServer : httpServer).emit('connection', sock);
    process.nextTick(() => sock.resume());
  });
});

// Opens the control page in Chrome where it can be found, otherwise in the
// default browser. Failing to open anything is fine: the address is printed.
function openInBrowser(url) {
  const tries = process.platform === 'darwin'
    ? [['open', ['-a', 'Google Chrome', url]], ['open', [url]]]
    : process.platform === 'win32'
      ? [['cmd', ['/c', 'start', '', 'chrome', url]], ['cmd', ['/c', 'start', '', url]]]
      : [['google-chrome', [url]], ['google-chrome-stable', [url]], ['chromium', [url]],
        ['chromium-browser', [url]], ['xdg-open', [url]]];
  const attempt = (i) => {
    if (i >= tries.length) return;
    const child = execFile(tries[i][0], tries[i][1], { windowsHide: true }, (err) => { if (err) attempt(i + 1); });
    child.on('error', () => {});
    if (child.unref) child.unref();
  };
  attempt(0);
}

function listen(i) {
  if (i >= PORTS.length) {
    console.error('Could not bind any port. Try: PORT=9000 node server.js');
    process.exit(1);
  }
  server.removeAllListeners('listening');
  server.once('error', (err) => {
    if (err.code === 'EADDRINUSE' || err.code === 'EACCES') return listen(i + 1);
    throw err;
  });
  server.listen(PORTS[i], '0.0.0.0', () => {
    server.removeAllListeners('error');
    port = PORTS[i];
    const suffix = port === 80 ? '' : `:${port}`;
    const castUrl = `http://localhost${suffix}/cast`;
    console.log('\n  FireCast is running\n');
    console.log(`  On the Fire Stick (Silk browser), open:   http://${lanIp()}${suffix}`);
    console.log(`  On this laptop (Chrome), open:            ${castUrl}\n`);
    if (httpsServer) console.log('  (https:// works too - choose Advanced > Proceed on the warning.)\n');
    console.log('  Press Ctrl+C to stop.\n');
    if (!NO_OPEN) openInBrowser(castUrl);
  });
}

listen(0);
