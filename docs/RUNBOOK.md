# Relay runbook

## Local checks

From the repository root in PowerShell:

```powershell
npm install
npm run typecheck
npm run lint
npm run test
npm run build
npm run dev:signal
```

The local Worker health endpoint is `http://127.0.0.1:8787/api/health`. It returns `{ "ok": true }` without secrets.

For a local browser flow, the production `ALLOWED_ORIGINS` value in `wrangler.jsonc` will reject the local Vite origin. Start Wrangler with local origins explicitly allowed:

```powershell
npm exec --workspace @relay/signal -- wrangler dev --var "ALLOWED_ORIGINS:http://localhost:5173,http://127.0.0.1:5173"
```

## Local secrets

Copy `apps/signal/.dev.vars.example` to `apps/signal/.dev.vars` and fill it locally. Keep `.dev.vars` out of Git. Set a Host PIN of at least 8 characters. TURN keys are optional: without them, use Direct mode with Cloudflare STUN; Private mode requires TURN. Never paste secrets into chat or source files.

## Cloudflare Worker deployment

The user must first complete Wrangler's browser login on this computer and verify the selected account:

```powershell
npm exec --workspace @relay/signal -- wrangler login
npm exec --workspace @relay/signal -- wrangler whoami
```

Enter the Host PIN using Wrangler's interactive prompt. The TURN commands are optional and only needed for Private mode. `YOUTUBE_API_KEY` is optional and unlocks the in-room YouTube home feed and keyword search (pasting YouTube URLs/IDs works without it via oEmbed). Do not put secret values in command arguments:

```powershell
npm exec --workspace @relay/signal -- wrangler secret put HOST_PIN
npm exec --workspace @relay/signal -- wrangler secret put TURN_KEY_ID
npm exec --workspace @relay/signal -- wrangler secret put TURN_KEY_API_TOKEN
npm exec --workspace @relay/signal -- wrangler secret put YOUTUBE_API_KEY
```

Then deploy with:

```powershell
npm exec --workspace @relay/signal -- wrangler deploy
```

The Worker binds `ALLOWED_ORIGINS` to `https://relay-stream.pages.dev`. If the Pages hostname changes, update `apps/signal/wrangler.jsonc` and deploy again. Do not put Worker secrets into Pages build variables.

The production build currently defaults to `https://relay-signal.pepeignacio105.workers.dev`; set the Cloudflare Pages build variable `VITE_SIGNAL_URL` only if you use a different Worker URL. Local Vite defaults to `http://127.0.0.1:8787` when the variable is absent.

Production room creation currently returns `service_not_configured` until `HOST_PIN` is set. TURN relay candidates remain unavailable until both TURN secrets are configured. The current web flow uses the Worker API and signaling protocol; full two-viewer media still needs a real browser/Rave test.
