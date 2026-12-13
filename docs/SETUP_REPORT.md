# Relay — setup report

Date: 2026-12-13
Host: Windows 10 Enterprise LTSC 2021 (10.0.19044) / PowerShell
Status: Phase -1 setup is complete except account-bound Worker checks. Phase 0 page is deployed and user-confirmed as detected by Rave. Phase 1 entry screens are implemented; signaling and WebRTC are not yet implemented.

## Environment and repository

- Node.js: v24.22.0 (meets Vite's documented Node 20.19+/22.12+ requirement)
- npm: 11.19.1
- Git: 2.56.0.windows.4
- Internet: `registry.npmjs.org:443` reachable
- Free disk at start: approximately 104 GB
- Project directory: `outputs/relay`
- Cloudflare account: user confirmed it exists (step A)
- Git remote: `https://github.com/foghvh/relay-stream.git`; branch `main` tracks `origin/main`
- Phase 0 and setup changes were pushed to GitHub on `main` in commit `4385d55`.
- Wrangler browser login: pending (step B)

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
- No Worker signaling, Durable Object class, or real screen-sharing pipeline is implemented yet.

## Verification completed

- `npm install`: passed; workspaces linked and lockfile current.
- `npm run typecheck`: passed for shared, Worker scaffold, and web scaffold.
- `npm run build`: passed; output at `apps/web/dist`.
- `npm run lint`: passed with Biome 2.6.11.
- `npm run test`: 1 smoke test passed.
- `npm audit`: 0 vulnerabilities.
- `npx playwright --version`: 1.66.0; Chromium 160.0.8195.19 / Playwright build 1259 installed.
- The previous canvas/`MediaStream` prototype was replaced with a URL-backed VP8 WebM. The user confirmed Rave detects the Relay page and its test media as eligible. No Plan B was needed. A second-viewer playback test is still pending.
- `npm exec --workspace @relay/signal -- wrangler --version`: 4.173.1.
- `.dev.vars` and `.env` remain ignored and are not tracked.
- Still pending: Wrangler account login / `whoami`, local Worker health endpoint, Rave play/pause and second-viewer checks, and the real screen share after signaling and WebRTC are implemented.

## Changes from the plans and issues resolved

- Cloudflare renamed `@cloudflare/vitest-pool-workers` to `@cloudflare/vitest-plugin`; installed the maintained package at 1.11.3.
- BoardUI's `modal` is the substitute for the unavailable `dialog` slug.
- Vite 9's CLI mishandled an absolute Windows scaffold path on the first attempt; the generated React TypeScript scaffold was moved into `apps/web`.
- Two overlapping npm installs conflicted while replacing the Cloudflare test package. Both were stopped; the clean install completed and audits cleanly.
- Running `npx wrangler` at the monorepo root did not find the workspace binary; `npm exec --workspace @relay/signal -- wrangler --version` works.
- Current Wrangler documentation lists Windows 11, not Windows 10, as supported. The CLI runs here, but local Worker runtime support has not been verified. No OS-level install or change was made.

## Still needed from the person

1. Wrangler login in a browser (step B); do not paste credentials into chat.
2. Generate a Cloudflare TURN key and a strong Host PIN, then enter them locally with `wrangler secret put` or in the ignored `apps/signal/.dev.vars` file (steps D/E). Never send either value in chat.
3. Decide whether to install gitleaks through a system package manager; the plan requires approval first.
4. After the Pages test deployment, open its URL in Rave and report whether Rave detects the test video. This gates all later application phases.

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

Do not create a Worker deployment from the current `apps/signal` stub. The Worker must be implemented and configured after the Rave gate; its runtime secrets are not Pages build variables.
