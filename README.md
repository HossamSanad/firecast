# FireCast

Cast a laptop screen or a browser tab to a TV over your own Wi-Fi. Built for
the Amazon Fire TV Stick, but any device with a modern browser works as the
screen.

- No account, no time limit, no watermark, no ads
- Video and sound go straight from the laptop to the TV (WebRTC); nothing
  leaves your network
- No dependencies: one Node.js file and two web pages
- Optional Chrome extension: cast the current tab, with sound, in one click

FireCast is an independent project and is not affiliated with or endorsed by
Amazon or Google.

## How it works

```
 laptop                                   TV (Fire Stick, Silk browser)
┌──────────────────────────┐             ┌──────────────────────────┐
│ Chrome: /cast page       │   WebRTC    │ TV page                  │
│   or FireCast extension  │ ══════════▶ │ plays the stream         │
│                          │ video+audio │                          │
│ server.js (port 7878)    │ ◀─────────▶ │                          │
│ serves pages, relays the │  handshake  │                          │
│ connection handshake     │             │                          │
└──────────────────────────┘             └──────────────────────────┘
```

The server never touches the video. It serves the two pages and passes the
small WebRTC handshake messages between laptop and TV.

## Quick start

Requires [Node.js](https://nodejs.org) 18 or newer and Chrome on the laptop.

```sh
git clone https://github.com/HossamSanad/firecast.git
cd firecast
node server.js
```

Or use the start script for your system:

| System | Start with |
|---|---|
| Windows | double-click `start.bat` |
| macOS | double-click `start.command` |
| Linux | `./start.sh` |

Works with Chrome on Windows, macOS and Linux. The first time, your system may
ask whether Node.js may accept incoming connections (Windows Defender Firewall,
macOS firewall): allow it on private networks, otherwise the TV cannot connect.
On Linux with a firewall enabled, open the port, for example
`sudo ufw allow 7878/tcp`.

The terminal prints two addresses:

1. **On the TV**, open the browser (Silk on a Fire Stick) and go to the TV
   address, for example `https://192.168.1.20:7878`. Accept the certificate
   warning once (Advanced → Proceed). You should see "Ready to cast".
2. **On the laptop**, Chrome opens `http://localhost:7878/cast`. Click
   **Start casting** and pick a screen, window or tab.
3. The picture and sound start on the TV by themselves. If the TV's browser
   blocks sound until a button is pressed, the page says so: press OK / Select
   once.

Resolution, frame rate and bitrate can be changed while casting.

## Chrome extension

The extension replaces step 2: open any web page, click the FireCast icon and
press **Cast this tab**. Tab sound is included automatically and the cast keeps
running while you use other tabs.

Install from source:

1. Open `chrome://extensions` and switch on **Developer mode**.
2. Click **Load unpacked** and choose the `extension` folder.
3. Pin FireCast to the toolbar.

The **Cast to address** field is where the FireCast server runs. Leave it as
`localhost:7878` when the server runs on the same laptop.

The extension uses no memory or CPU when it is not casting: the capture page
exists only during a cast and is closed when you stop.

## Good to know

- **Protected video** (Netflix, Prime Video and similar) shows a black picture.
  That is their copy protection; no screen-casting tool can bypass it.
- **Sound** with the `/cast` page is most reliable when sharing a Chrome tab
  with "Also share audio" ticked. The extension always includes tab sound.
- **Anyone on your network** who opens the TV address can watch the cast.
  There is no PIN, so use it on networks you trust.
- **Why https on the TV?** Some TV browsers refuse plain http addresses. The
  same port answers both; the certificate is generated on your machine at
  first start (no extra tools needed) and never leaves it.
- **Port** defaults to 80, falling back to 7878. Override with
  `PORT=9000 node server.js`.

## Project layout

| Path | Purpose |
|---|---|
| `server.js` | Page server and handshake relay |
| `sender.html` | Laptop control page (`/cast`) |
| `receiver.html` | TV page (`/`) |
| `extension/` | Chrome extension (Manifest V3) |
| `store/` | Chrome Web Store listing text and images |
| `start.bat`, `start.command`, `start.sh` | Start scripts for Windows, macOS, Linux |
| `package.sh` | Builds the extension zip for the store |

## Privacy

FireCast collects nothing. See [PRIVACY.md](PRIVACY.md).

## License

[MIT](LICENSE)
