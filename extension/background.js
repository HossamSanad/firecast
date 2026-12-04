// Service worker: owns the hidden "offscreen" page that holds the capture and
// the WebRTC connections, so casting keeps running after the popup closes.
// The offscreen page exists only while a cast is running; when casting stops
// it is closed, so the extension uses no memory or CPU when idle.

async function ensureOffscreen() {
  if (await chrome.offscreen.hasDocument()) return;
  await chrome.offscreen.createDocument({
    url: 'offscreen.html',
    reasons: ['USER_MEDIA'],
    justification: 'Capture the tab and stream it to the TV over the local network.',
  });
}

async function closeOffscreen() {
  if (await chrome.offscreen.hasDocument()) await chrome.offscreen.closeDocument();
}

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (!msg || msg.target !== 'bg') return;
  (async () => {
    if (msg.type === 'ensure') {
      await ensureOffscreen();
    } else if (msg.type === 'state') {
      await chrome.action.setBadgeBackgroundColor({ color: '#ff9a3c' });
      await chrome.action.setBadgeText({ text: msg.casting ? 'ON' : '' });
      if (!msg.casting) await closeOffscreen();
    }
    reply({ ok: true });
  })().catch((e) => reply({ ok: false, error: String((e && e.message) || e) }));
  return true;
});

// A browser restart ends any cast; make sure the badge does not claim otherwise.
chrome.runtime.onStartup.addListener(() => chrome.action.setBadgeText({ text: '' }));
