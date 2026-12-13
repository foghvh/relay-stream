# Relay — setup report

Date: 2026-12-13
Host: Windows 10 Enterprise LTSC 2021 (10.0.19044) / PowerShell
Status: Phase -1 setup and Phase 1 are complete. Phase 0 passed: the user confirmed Rave detects Relay and recognizes its test media as eligible. The signaling Worker is deployed, and the initial host/viewer WebRTC flows, room invite links, reconnect handling, room controls, and per-viewer quality settings are implemented. Host PINs require at least 8 characters. Direct mode uses free Cloudflare STUN without TURN credentials; Private mode still requires TURN. Room creation waits for the Host PIN secret. Real two-viewer playback in Rave and the remaining product phases are not complete.

## Environment and repository

- Node.js: v24.22.0 (meets Vite's documented Node 20.19+/22.12+ requirement)
- npm: 11.19.1
- Git: 2.56.0.windows.4
- Internet: `registry.npmjs.org:443` reachable
- Free disk at start: approximately 104 GB
- Project directory: `outputs/relay`
- Cloudflare account: user confirmed it exists (step A)
- Git remote: `https://github.com/foghvh/relay-stream.git`; branch `main` tracks `origin/main`
- Latest source commit: `f3d868d` (`test: cover kicks and heartbeat expiry`); Pages production deployment for this commit is Active.
- Phase 0 and setup changes were pushed to GitHub on `main` in commit `4385d55`.
- Wrangler browser login: complete; `wrangler whoami` confirms an account (step B)
- Worker deployed: `https://relay-signal.pepeignacio105.workers.dev`; health endpoint verified `{ "ok": true }`.
- Latest Worker version: `61c60ee8-89a6-46dc-aa76-57e1a50b5517`; public `/api/health` returns `{ "ok": true }`.
- Room creation safely remains disabled until `HOST_PIN` is configured; TURN credentials are also not configured yet. The Worker now returns free Cloudflare STUN for Direct mode; Private mode remains disabled until TURN credentials are configured.

## Installed direct dependencies (exact versions)

- Root: `@biomejs/biome` 2.6.11, `@playwright/test` 1.66.0, `typescript` 7.0.2, `vitest` 4.1.12
- `@relay/web`: `@fontsource-variable/inter` 5.3.2, `lucide-react` 1.91.0, `react` 19.3.1, `react-dom` 19.3.1, `zod` 4.6.7, `zustand` 5.1.0, `@tailwindcss/vite` 4.3.5, `@types/react` 19.3.3, `@types/react-dom` 19.3.0, `@vitejs/plugin-react` 6.3.1, `tailwindcss` 4.3.5, `typescript` 7.0.2, `vite` 8.4.2
- `@relay/signal`: `@relay/shared` workspace, `hono` 5.0.2, `zod` 4.6.7, `@cloudflare/vitest-plugin` 1.11.3, `@cloudflare/workers-types` 5.20261208.1, `typescript` 7.0.2, `vitest` 4.1.12, `wrangler` 4.173.1
- `@relay/shared`: `zod` 4.6.7

## UI library audit

- BoardUI CLI catalog checked on 2026-12-13. Free exact matches exist for `button`, `input`, `switch`, `select`, `tooltip`, `toast`, and `popover`. There is no `dialog` slug; `modal` is the available dialog-like component. No copied components yet.
- beUI registry checked on 2026-12-13. Free `otp-input` and `animated-toast-stack` entries exist. Neither was installed; both wait for the UI phase and shadcn configuration.
- No skills or MCP servers installed.
- gitleaks: pending; its installation is approval-gated in the plan.

## Implemented setup and Phase 0 page

- npm workspaces, exact package versions, `.npmrc`, `.gitignore`, Wrangler config, TypeScript strict mode, Biome config, Tailwind Vite plugin, shared tokens, config/copy placeholders, Pages `_headers`, `robots.txt`, docs placeholders, and `.dev.vars.example` are present.
- `/` plays a 10-second VP8 WebM file with explicit container duration metadata from `/rave-test-v3.webm` in one standard `<video id="stage">`. The HTML also publishes Open Graph video metadata and Schema.org `VideoObject` JSON-LD, with a poster image, title, dimensions, duration, and direct content URL. `robots.txt` allows crawling and points to a sitemap. The UI reports whether the browser loaded the media metadata.
- The same WebM can be uploaded to Google Drive and opened through Rave's Drive integration, bypassing Google Search discovery.
- The test page allows search indexing. Google indexing is asynchronous and may take time after deployment.
- The user confirmed Rave detects the deployed page and offers its media as eligible. Playback synchronization with another viewer is not yet tested.
- The home, host PIN gate, and viewer room-code entry screens are now implemented as the Phase 1 visual shell. Actions do not create rooms yet.

## Phase 2 signaling implementation

- Added the shared Zod signaling protocol and unbiased room-code helpers.
- Added the Hono Worker API (`/api/health`, room creation, and room WebSocket upgrade), Durable Object room lifecycle, role-gated signaling, reconnect tokens, join approval, room controls, persistent handshake/expiry/grace alarms, and Cloudflare TURN credential generation.
- Added Wrangler Durable Object and Rate Limiting bindings. Current limits are 5 failed PIN attempts, 8 room creates, and 24 joins per minute. Cloudflare's built-in limiter is approximate and per location; the plan's 10-minute PIN cooldown is not yet guaranteed by this configuration.
- Added Worker runtime integration tests. No secrets are checked in; without `HOST_PIN`, room creation deliberately returns `service_not_configured`.
- Rave discovery gate passed. Playback control behavior and the second participant still need manual confirmation.
- Added host room creation, room code, screen capture, share controls, viewer join/reconnect token handling, Rave video stream attachment, and the initial WebRTC offer/answer/ICE pipeline. Production builds default to the deployed Worker URL; `VITE_SIGNAL_URL` can override it.
- Added four host quality presets (Smooth, Balanced, Sharp, Text), a configurable 1–6 viewer room limit, viewer data-saver encoding, source replacement, and ICE restart recovery for interrupted peer connections.
- Removed decorative R, lock, and link badges from the home and entry screens. Added one-click invite links that open a room from `?code=ABC234` or the bare query form `?=ABC234`.
- Added an 8-character minimum Host PIN in the host form and Worker request validation. When TURN keys are absent, the Worker supplies Cloudflare's free STUN server so the host can deliberately switch to Direct mode.

## Verification completed

- `npm install`: passed; workspaces linked and lockfile current.
- `npm run typecheck`: passed for shared, Worker, and web.
- `npm run build`: passed; output at `apps/web/dist`.
- `npm run lint`: passed with Biome 2.6.11.
- `npm run test`: 12 tests passed (shared protocol and Worker integration, including PIN rate limits, invalid host key, viewer approval/reconnect/role rejection, kick and kicked-token rejection, heartbeat timeout cleanup, room capacity/lock/end, expiry alarm, and unknown/expired code behavior).
- `npm run e2e`: 2 Playwright checks passed for the Home/Host/Watch navigation and the single-video Rave test route.
- The same 2 Playwright checks passed against the live `https://relay-stream.pages.dev` deployment. Its CSP includes the deployed Worker HTTPS/WSS origins. User manually confirmed that Rave detects Relay and its media as eligible; this confirms discovery, not playback between two participants.
- Phase 2 checks: `npm run typecheck`, `npm run lint`, `npm run test`, and `npm run build` passed. `wrangler deploy --dry-run` accepted the Worker configuration and listed the Durable Object and three Rate Limiting bindings. Local `wrangler dev` responded `{ "ok": true }` at `/api/health`.
- `npm audit --omit=dev`: 0 production dependency vulnerabilities.
- `npm audit`: 0 vulnerabilities.
- `npx playwright --version`: 1.66.0; Chromium 160.0.8195.19 / Playwright build 1259 installed.
- The previous canvas/`MediaStream` prototype was replaced with a URL-backed VP8 WebM. The user confirmed Rave detects the Relay page and its test media as eligible. No Plan B was needed. A second-viewer playback test is still pending.
- `npm exec --workspace @relay/signal -- wrangler --version`: 4.173.1.
- `.dev.vars` and `.env` remain ignored and are not tracked.
- Worker integration coverage now verifies kick and kicked-token rejection, plus heartbeat timeout cleanup. Still pending: `HOST_PIN`, optional TURN secrets for Private mode, a two-viewer media test, Rave play/pause and second-viewer checks, manual browser WebRTC recovery, and remaining UI, debug, and hardening phases.

## Changes from the plans and issues resolved

- Cloudflare renamed `@cloudflare/vitest-pool-workers` to `@cloudflare/vitest-plugin`; installed the maintained package at 1.11.3.
- BoardUI's `modal` is the substitute for the unavailable `dialog` slug.
- Vite 9's CLI mishandled an absolute Windows scaffold path on the first attempt; the generated React TypeScript scaffold was moved into `apps/web`.
- Two overlapping npm installs conflicted while replacing the Cloudflare test package. Both were stopped; the clean install completed and audits cleanly.
- Running `npx wrangler` at the monorepo root did not find the workspace binary; `npm exec --workspace @relay/signal -- wrangler --version` works.
- Current Wrangler documentation lists Windows 11, not Windows 10, as supported. Despite that, Wrangler 4.173.1 and the local Worker runtime both ran successfully on this Windows 10 machine. No OS-level install or change was made.

## Still needed from the person

1. Choose a strong Host PIN (at least 8 characters) and enter it locally with `wrangler secret put HOST_PIN` or in the ignored `apps/signal/.dev.vars` file (step E). A TURN key is optional; without one, use Direct mode with free STUN. Never send secrets in chat.
2. Decide whether to install gitleaks through a system package manager; the plan requires approval first.
3. Rave detection is confirmed. After secrets are configured, continue with playback synchronization and second-viewer tests. Confirm host approval, data saver, kick/close behavior, and Rave play/pause with two real clients.

## Cloudflare Pages values for this monorepo

- Repository: `foghvh/rave-stream`
- Production branch: `main`
- Framework preset: React (Vite)
- Root directory: `/`
- Build command: `npm run build`
- Build output directory: `apps/web/dist`
- Preview builds: enabled
- Cloudflare Access: disabled, so viewers are not forced to sign in
- Build variables: none for the static site

The Worker implementation is now present in `apps/signal`, and its dry-run configuration is valid. Deploy only after local Wrangler login and the Host PIN/TURN secrets are configured. Worker runtime secrets are not Pages build variables.
