# Free LAN HLS bridge for Relay

This runs MediaMTX on the host PC. Relay publishes the selected screen to it over WHIP/WebRTC; MediaMTX exposes HLS for a player such as Rave. The server is free and runs on your own PC. The first startup script downloads the latest official Windows amd64 release from the MediaMTX GitHub releases page.

## Same-Wi-Fi test

1. Double-click `start-mediamtx.cmd` (or run it from CMD) and keep its window open. If Windows Firewall asks, allow access on **Private networks only**. Opening the `.ps1` itself usually opens it in an editor; do not paste its PowerShell code into CMD.
2. Copy one of the `http://<PC-LAN-IP>:8888` addresses printed in that window.
3. Open Relay on the PC, create a room, enable **Publish HLS to local MediaMTX**, enter that address as the HLS base URL, then share the screen.
4. Copy the HLS link Relay shows. Open that link on the phone while it is on the same Wi-Fi, or paste it into Rave and see if Rave recognizes the live HLS source.
5. Stop sharing in Relay and close the MediaMTX PowerShell window when finished.

The WHIP publisher address defaults to `http://127.0.0.1:8889` because Relay runs in the PC browser. HLS uses the PC's LAN address so the phone can reach it. If Windows Firewall blocks the phone, allow the app on the private network. Do not create router port-forward rules for this test.

## Privacy and limitations

The HLS path is a random bearer link, not account authentication. Anyone who gets that link and can reach the PC on the LAN can watch. The server is listening on the local network, so keep it running only while testing and do not expose its ports to the public internet. This setup is free, but it only serves devices that can reach the PC. Remote viewing would require a reachable server plus HTTPS/authentication; a free public tunnel would make the link reachable outside your home and should not be used for sensitive streams.

HLS is usually more delayed than Relay's direct WebRTC room. Rave's support for a live `.m3u8` URL is not guaranteed; this test checks that directly. MediaMTX supports publishing through browser WebRTC/WHIP and reading as HLS, with automatic protocol conversion (see the official docs linked below).

- https://mediamtx.org/docs/publish/webrtc-clients
- https://mediamtx.org/docs/read/hls
- https://mediamtx.org/docs/features/publish-and-read
