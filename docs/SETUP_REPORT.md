# Relay — setup report

Date: 2026-12-13
Host: Windows 10 Enterprise LTSC 2021 (10.0.19044) / PowerShell
Status: Phase -1 prepared through section 5. Paused before section 6, as required until Cloudflare account step A is confirmed.

## Environment

- Node.js: v24.22.0 (meets Vite's documented Node 20.19+/22.12+ requirement)
- OS compatibility note: current Cloudflare Wrangler docs list Windows 11, not Windows 10, as supported. `wrangler --version` works, but local Worker runtime support remains unverified. No OS-level install or update was made.
- npm: 11.19.1
- Git: 2.56.0.windows.4
- Internet: `registry.npmjs.org:443` reachable
- Free disk at start: approximately 104 GB
- Project directory: `outputs/relay`
- Git initialized on branch `main`; no commit created

## Installed direct dependencies (exact versions)

- Root: `@biomejs/biome` 2.6.11, `@playwright/test` 1.66.0, `typescript` 7.0.2, `vitest` 4.1.12
- `@relay/web`: `@fontsource-variable/inter` 5.3.2, `lucide-react` 1.91.0, `react` 19.3.1, `react-dom` 19.3.1, `zod` 4.6.7, `zustand` 5.1.0, `@tailwindcss/vite` 4.3.5, `@types/react` 19.3.3, `@types/react-dom` 19.3.0, `@vitejs/plugin-react` 6.3.1, `tailwindcss` 4.3.5, `typescript` 7.0.2, `vite` 8.4.2
- `@relay/signal`: `@relay/shared` workspace, `hono` 5.0.2, `zod` 4.6.7, `@cloudflare/vitest-plugin` 1.11.3, `@cloudflare/workers-types` 5.20261208.1, `typescript` 7.0.2, `vitest` 4.1.12, `wrangler` 4.173.1
- `@relay/shared`: `zod` 4.6.7

## UI library audit

- BoardUI CLI catalog checked on 2026-12-13. Free exact matches exist for `button`, `input`, `switch`, `select`, `tooltip`, `toast`, and `popover`. There is no `dialog` slug; `modal` is the available dialog-like component. The requested components have not yet been copied into the app.
- beUI registry checked on 2026-12-13. Free `otp-input` and `animated-toast-stack` entries exist. Neither was installed because the shadcn configuration and UI setup belong to the gated construction step.
- No skills or MCP servers installed.
- gitleaks: pending; its installation is explicitly approval-gated in the plan.

## Verification completed

- `npm install`: passed; workspaces linked and lockfile created.
- `npm audit`: 0 vulnerabilities after replacing the deprecated Cloudflare package.
- `npm run typecheck --workspaces --if-present`: passed for the scaffold state only; this is not a full project acceptance check.
- `npx playwright --version`: 1.66.0.
- Playwright Chromium installed: Chromium 160.0.8195.19 / Playwright build 1259.
- `npm exec --workspace @relay/signal -- wrangler --version`: 4.173.1.
- `npx biome --version`: 2.6.11.
- `git status`: `.dev.vars` and `.env` are not tracked or present.
- Not yet run: final build, lint, test suite, local Worker health route, `wrangler whoami`, deployment, or Rave playback test. Those require section 6, account access, and later phases.

## Changes from the plans and issues resolved

- Cloudflare renamed `@cloudflare/vitest-pool-workers` to `@cloudflare/vitest-plugin`; installed the maintained package at 1.11.3, matching current Cloudflare docs.
- Vite 9's CLI treated the absolute Windows scaffold path as a relative name on the first attempt. The generated React TypeScript scaffold was moved into `apps/web`; no files outside the project were retained from that attempt.
- Two concurrent npm installs briefly conflicted while updating the Cloudflare test package. Both were stopped; a single clean install completed and the workspace now audits cleanly.
- Running `npx wrangler` at the monorepo root did not resolve the workspace-local binary. The documented/local invocation `npm exec --workspace @relay/signal -- wrangler --version` works.

## Pending from the person

1. Confirm that you already have, or have created, a Cloudflare account (step A). The plan says not to proceed to section 6 before this is confirmed.
2. Later, approve Wrangler browser login (step B), create/provide the private GitHub repository URL (step C), and create a TURN key and Host PIN locally without posting them in chat (steps D/E).
3. Decide whether to install gitleaks through a system package manager; the plan requires approval first.

## Immediate next step

After step A is confirmed, continue with section 6 setup, then complete the phase -1 verification checklist. Phase 0 still requires deploying the test page and a real playback check in Rave before building signaling and WebRTC features.


