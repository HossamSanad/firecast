const $ = (id) => document.getElementById(id);
const DEFAULTS = { address: 'localhost:7878', res: '1080', fps: '30', rate: '12', fit: 'cover' };
const FIELDS = ['address', 'res', 'fps', 'rate', 'fit'];

let casting = false;
let busy = false;

function normalize(raw) {
  let a = (raw || '').trim().replace(/\/+$/, '') || DEFAULTS.address;
  if (!/^https?:\/\//i.test(a)) a = 'http://' + a;
  return a;
}

function settings() {
  return { res: +$('res').value, fps: +$('fps').value, rate: +$('rate').value * 1e6, fit: $('fit').value };
}

// Resolves to undefined when nobody is listening (no cast running).
async function ask(msg) {
  try { return await chrome.runtime.sendMessage(msg); } catch { return undefined; }
}

function line(cls, text) {
  const el = document.createElement('div');
  if (cls) el.className = cls;
  el.textContent = text;
  return el;
}

function render(st, error) {
  casting = !!(st && st.casting);
  $('go').textContent = casting ? 'Stop casting' : 'Cast this tab';
  $('go').classList.toggle('stop', casting);
  $('go').disabled = busy;
  $('address').disabled = casting;

  const box = $('state');
  box.replaceChildren();
  if (error) return void box.append(line('bad', error));
  if (!casting) return void box.append(line('', 'Open the TV page first, then cast any tab to it.'));

  const head = document.createElement('div');
  const b = document.createElement('b');
  b.textContent = st.title || 'this tab';
  head.append('Casting ', b);
  box.append(head);

  const where = st.address.replace(/^https?:\/\//, '');
  if (!st.linkUp) box.append(line('bad', 'Lost contact with ' + where + '. Retrying…'));
  else if (!st.screens) box.append(line('', 'Waiting for a screen to open the TV page…'));
  else box.append(line('ok', st.screens === 1 ? 'Screen connected' : st.screens + ' screens connected'));
  if (st.stats) box.append(line('mono', st.stats));
}

async function refresh() {
  if (busy) return;
  const r = await ask({ target: 'offscreen', type: 'status' });
  render(r && r.ok ? r.status : null);
}

async function start() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) throw new Error('No tab to cast.');
  let streamId;
  try {
    streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tab.id });
  } catch {
    throw new Error('Chrome does not allow capturing this page. Try a normal web page.');
  }
  const ready = await ask({ target: 'bg', type: 'ensure' });
  if (!ready || !ready.ok) throw new Error((ready && ready.error) || 'Could not start the capture page.');
  const r = await ask({
    target: 'offscreen', type: 'start', streamId,
    address: normalize($('address').value), settings: settings(), title: tab.title,
  });
  if (!r || !r.ok) {
    await ask({ target: 'bg', type: 'state', casting: false }); // release the capture page
    throw new Error((r && r.error) || 'Could not start casting.');
  }
  return r.status;
}

$('go').onclick = async () => {
  if (busy) return;
  busy = true;
  $('go').disabled = true;
  try {
    if (casting) {
      await ask({ target: 'offscreen', type: 'stop' });
      busy = false;
      render(null);
    } else {
      const st = await start();
      busy = false;
      render(st);
    }
  } catch (e) {
    busy = false;
    render(null, e.message);
  }
};

for (const f of FIELDS) {
  $(f).onchange = async () => {
    const saved = {};
    for (const k of FIELDS) saved[k] = $(k).value;
    await chrome.storage.local.set(saved);
    if (casting && f !== 'address') await ask({ target: 'offscreen', type: 'settings', settings: settings() });
  };
}

(async () => {
  const saved = await chrome.storage.local.get(DEFAULTS);
  for (const k of FIELDS) $(k).value = saved[k];
  await refresh();
  // Only runs while the popup is open; it is torn down with the popup.
  setInterval(refresh, 1000);
})();
