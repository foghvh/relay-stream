# Relay QA checklist

- [x] Rave detects the deployed Relay page as eligible video media (confirmed by the user on 2026-12-13).
- [ ] In Rave, play and pause behave as expected.
- [ ] A second participant sees the same test video.
- [ ] Confirm whether Rave embeds the page in an iframe.
- [ ] Complete the end-to-end screen share and room controls after signaling and WebRTC are implemented.
- [x] Playwright checks keep one `#stage` video mounted and cover Host/Watch navigation.
- [x] Playwright checks verify guest avatar persistence in `localStorage`, in-room YouTube browser/queue, chat, and responsive desktop/mobile Rave sheets (with mocked Worker WebSocket).
- [ ] Verify invite links with `?code=ABC234` and the legacy bare form `?=ABC234` open and join the room automatically against a live Worker.
- [ ] Verify live two-device YouTube sync and P2P screen share playback against deployed Worker & Pages.
- [x] Host can copy a direct invite link; decorative R/lock/link badges were removed from the entry screens.
- [x] Direct mode can use Cloudflare's free STUN server when TURN secrets are unavailable; Private mode stays unavailable until TURN credentials exist.

## Signaling Worker

- [x] `/api/health` returns `{ "ok": true }` in Worker tests and local `wrangler dev`.
- [x] Room creation rejects a missing Origin and remains disabled when the Host PIN secret is absent.
- [x] Unknown and expired room codes return the same public status and error payload.
- [ ] Verify successful room creation with a private Host PIN and TURN credentials.
- [x] Exercise PIN rate limits, host authentication, viewer approval/reconnect/role rejection, room capacity/lock/end-room, expiry alarm, and identical public errors for unknown and expired rooms.
- [x] Exercise kick, reject a kicked viewer's old reconnect token, and clean up sockets after heartbeat timeout.
- [x] Deploy the Worker; verify its public health endpoint and leave room creation disabled until secrets are set.
- [x] Production web build uses the deployed Worker URL by default; `VITE_SIGNAL_URL` can override it.
- [x] Production Pages deployment passes both Playwright navigation and one-video Rave route checks.
