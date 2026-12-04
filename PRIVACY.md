# FireCast privacy policy

_Last updated: 4 December 2026_

FireCast casts a browser tab or screen from your computer to another screen on
your own local network.

## What FireCast collects

Nothing. FireCast has no accounts, no analytics, no advertising and no remote
servers. The developer receives no data of any kind.

## What stays on your device

The Chrome extension stores five settings in Chrome's local extension storage
on your computer: the address you cast to, your chosen resolution, frame rate
and bitrate, and how the picture fills the TV. They are never transmitted to the developer or any third
party, and they are deleted when you remove the extension.

## Where the picture and sound go

When you click "Cast this tab", the tab's video and audio are captured and sent
directly, over WebRTC, to the screens that have opened the FireCast TV page at
the address you entered. That address is a device on your own network (by
default the FireCast server running on your own computer). The stream is
encrypted in transit by WebRTC and is not recorded or stored anywhere.

Capture only starts when you click the button, and stops when you click
"Stop casting" or close the tab.

## Permissions

- **tabCapture** – capture the tab you chose to cast.
- **activeTab** – identify the current tab when you click the extension.
- **offscreen** – keep the cast running after the popup closes.
- **storage** – remember your settings.

## Contact

Questions or concerns: open an issue at
https://github.com/HossamSanad/firecast/issues
