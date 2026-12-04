# Chrome Web Store listing

Everything to paste into the Developer Dashboard
(https://chrome.google.com/webstore/devconsole). Upload the zip built by
`sh package.sh` (`dist/firecast-extension-<version>.zip`).

## Store listing tab

**Name** (from the manifest)
FireCast - Cast a tab to your TV browser

**Summary** (from the manifest, max 132 characters)
Cast the current tab, with sound, to a TV browser on your own Wi-Fi. No account, no time limit, nothing leaves your network.

**Description**

FireCast sends the tab you are looking at, picture and sound, to a TV on your own Wi-Fi. It was built for the Fire TV Stick's Silk browser and works with any TV, tablet or computer that has a modern browser.

No account. No time limit. No watermark. No ads. Nothing leaves your network.

HOW IT WORKS
FireCast has two parts:
1. A small free companion program that runs on your computer and serves the TV page. Get it at https://github.com/HossamSanad/firecast (requires Node.js).
2. This extension, which captures the tab and streams it straight to the TV over WebRTC.

HOW TO USE IT
1. Start the companion program on your computer.
2. On the TV, open the browser and go to the address the program shows.
3. In Chrome, open the page you want to watch, click the FireCast icon and press "Cast this tab".

FEATURES
• One click to cast the current tab, tab sound included
• Keeps casting while you work in other tabs
• Choose resolution (720p to native), frame rate (30 or 60) and bitrate, and change them while casting
• Fill the whole TV screen, show everything with bars, or stretch
• Cast to several screens at once
• Uses no memory or CPU when you are not casting
• Works with Chrome on Windows, macOS and Linux
• Open source (MIT)

GOOD TO KNOW
• The companion program is required; the extension does nothing on its own.
• Copy-protected video (Netflix, Prime Video and similar) appears black. This is their protection and cannot be bypassed.
• Anyone on your network who opens the TV address can watch, so use it on networks you trust.

FireCast is an independent open-source project. It is not affiliated with or endorsed by Amazon or Google. Fire TV is a trademark of Amazon.com, Inc. or its affiliates.

**Category**
Tools  (alternative: Entertainment)

**Language**
English

**Images**
- Store icon, 128×128: `extension/icons/icon128.png`
- Screenshot, 1280×800: `store/screenshot-1280x800.png`
- Small promo tile, 440×280: `store/promo-440x280.png`

**Homepage URL**
https://github.com/HossamSanad/firecast

**Support URL**
https://github.com/HossamSanad/firecast/issues

## Privacy practices tab

**Single purpose**
Cast the current browser tab's video and audio to a screen on the user's local network.

**Permission justifications**

- tabCapture: Captures the video and audio of the tab the user chose to cast, after the user clicks "Cast this tab". This is the extension's core function.
- activeTab: Identifies the tab that is active when the user clicks the extension, so that tab (and its title, shown in the popup) is the one that is cast.
- offscreen: The capture stream and the WebRTC connections live in an offscreen document so the cast continues after the popup closes. The document is created when a cast starts and closed when it stops.
- storage: Saves five user settings locally: the address to cast to, resolution, frame rate, bitrate and picture fill mode.

**Remote code**
No, I am not using remote code. All JavaScript is included in the package.

**Data usage**
Tick nothing: the extension does not collect or use any user data. The captured tab content is streamed directly to a device on the user's local network that the user chose; it is not sent to the developer or any third party, and it is not stored.

Certify all three statements:
- I do not sell or transfer user data to third parties, outside of the approved use cases
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose
- I do not use or transfer user data to determine creditworthiness or for lending purposes

**Privacy policy URL**
https://github.com/HossamSanad/firecast/blob/main/PRIVACY.md

## Distribution tab

- Visibility: Public
- Regions: All regions
- Pricing: Free

## Notes for the reviewer (optional "test instructions" field)

The extension needs the open-source companion server to do anything:
1. `git clone https://github.com/HossamSanad/firecast && cd firecast && node server.js`
2. Open http://localhost:7878 in a second browser window (this is the "TV").
3. In another tab open any website, click the extension, press "Cast this tab".
The tab appears in the window from step 2.
