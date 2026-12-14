# Relay configuration knobs

Values below describe the implementation currently in the repository. Change the source of truth listed in the last column, then run the project checks and deploy the Worker or Pages app as applicable.

| Setting                     |                                                 Current value | Source                                                                                    |
| --------------------------- | ------------------------------------------------------------: | ----------------------------------------------------------------------------------------- |
| Application name            |                                                         Relay | `apps/web/src/config/app.config.ts`                                                       |
| Production signaling URL    |             `https://relay-signal.pepeignacio105.workers.dev` | `apps/web/src/config/app.config.ts`; override with Pages build variable `VITE_SIGNAL_URL` |
| Development signaling URL   |                                       `http://127.0.0.1:8787` | `apps/web/src/config/app.config.ts`                                                       |
| Allowed production origin   |                              `https://relay-stream.pages.dev` | `apps/signal/wrangler.jsonc` (`ALLOWED_ORIGINS`)                                          |
| Room lifetime               |                                                       8 hours | `apps/signal/src/index.ts` (`ROOM_TTL_MS`)                                                |
| Host reconnect grace        |                                                     2 minutes | `apps/signal/src/room.ts` (`HOST_GRACE_MS`)                                               |
| Viewer handshake timeout    |                                                     5 seconds | `apps/signal/src/room.ts` (`HANDSHAKE_MS`)                                                |
| WebSocket heartbeat timeout |                                                    45 seconds | `apps/signal/src/room.ts` (`HEARTBEAT_TIMEOUT_MS`)                                        |
| Heartbeat interval          |                                                    20 seconds | `apps/web/src/signal/client.ts`                                                           |
| Room capacity choices       |                                                   1–6 viewers | `apps/web/src/views/HostRoom.tsx`                                                         |
| Default room capacity       |                                                     6 viewers | `apps/web/src/views/HostRoom.tsx`                                                         |
| Host PIN minimum length     |                                                  8 characters | `apps/signal/src/index.ts` and `apps/web/src/views/HostRoom.tsx`                          |
| Ask before viewers join     |                                            Enabled by default | `apps/web/src/views/HostRoom.tsx`                                                         |
| Private relay               |                 Enabled by default; requires TURN credentials | Host UI and `apps/signal/src/turn.ts`                                                     |
| Free Direct connection      |                  Cloudflare STUN; no TURN relay or IP privacy | `apps/signal/src/turn.ts`                                                                 |
| Smooth quality              |                                              2.5 Mbps, 30 fps | `apps/web/src/config/app.config.ts`                                                       |
| Balanced quality            |                                              4.5 Mbps, 30 fps | `apps/web/src/config/app.config.ts`                                                       |
| Sharp quality               |                                                8 Mbps, 60 fps | `apps/web/src/config/app.config.ts`                                                       |
| Text quality                |                                                3 Mbps, 15 fps | `apps/web/src/config/app.config.ts`                                                       |
| Data saver                  |                 40% of selected bitrate; video scaled down 2× | `apps/web/src/rtc/RtcHost.ts`                                                             |
| Failed PIN attempts         |  5 per 60 seconds (Cloudflare approximate per-location limit) | `apps/signal/wrangler.jsonc` (`PIN_LIMITER`)                                              |
| Room creation               |  8 per 60 seconds (Cloudflare approximate per-location limit) | `apps/signal/wrangler.jsonc` (`CREATE_LIMITER`)                                           |
| Room join attempts          | 24 per 60 seconds (Cloudflare approximate per-location limit) | `apps/signal/wrangler.jsonc` (`JOIN_LIMITER`)                                             |
| WebSocket message size      |                                                        64 KiB | `packages/shared/src/index.ts` (`MAX_MESSAGE_BYTES`)                                      |
| Room creation request size  |                                                         4 KiB | `apps/signal/src/index.ts` (`MAX_REQUEST_BYTES`)                                          |
| Chat message limit          |                                    500 chars, 50-msg history  | `packages/shared/src/index.ts` (`MAX_CHAT_LENGTH`, `MAX_CHAT_HISTORY`)                    |
| Shared YouTube queue limit  |                                                      50 items | `packages/shared/src/index.ts` (`MAX_QUEUE_ITEMS`)                                        |
| Guest profile local storage |               `relay:guest-profile:v1:<CODE>` (10 SVG presets) | `apps/web/src/features/profile/avatars.tsx`                                               |

Secrets are configured separately from these values. Set `HOST_PIN`, `TURN_KEY_ID`, `TURN_KEY_API_TOKEN`, and optionally `YOUTUBE_API_KEY` with the interactive Wrangler commands in `docs/RUNBOOK.md`; never commit them or put them in Pages build variables.
