# Relay QA checklist

- [x] Rave detects the deployed Relay page as eligible video media (confirmed by the user on 2026-12-13).
- [ ] In Rave, play and pause behave as expected.
- [ ] A second participant sees the same test video.
- [ ] Confirm whether Rave embeds the page in an iframe.
- [ ] Complete the end-to-end screen share and room controls after signaling and WebRTC are implemented.

## Signaling Worker

- [x] `/api/health` returns `{ "ok": true }` in Worker tests and local `wrangler dev`.
- [x] Room creation rejects a missing Origin and remains disabled when the Host PIN secret is absent.
- [x] Unknown and expired room codes return the same public status and error payload.
- [ ] Verify host PIN success and failure throttling with private test secrets.
- [x] Exercise host authentication, viewer approval, viewer role rejection, room lock/end-room, and identical public errors for unknown and expired rooms.
- [ ] Exercise kick, reconnect token, full-room behavior, and room expiry alarm.
- [ ] Deploy the Worker after Wrangler login and secrets are configured.
