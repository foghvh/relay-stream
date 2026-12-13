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

## Local secrets

Copy `apps/signal/.dev.vars.example` to `apps/signal/.dev.vars` and fill it locally. Keep `.dev.vars` out of Git. Use a strong Host PIN and Cloudflare Realtime TURN key values; never paste them into chat or source files.

## Cloudflare Worker deployment

The user must first complete Wrangler's browser login on this computer and verify the selected account:

```powershell
npm exec --workspace @relay/signal -- wrangler login
npm exec --workspace @relay/signal -- wrangler whoami
```

Enter secrets using Wrangler's interactive prompt, without putting values in command arguments:

```powershell
npm exec --workspace @relay/signal -- wrangler secret put HOST_PIN
npm exec --workspace @relay/signal -- wrangler secret put TURN_KEY_ID
npm exec --workspace @relay/signal -- wrangler secret put TURN_KEY_API_TOKEN
```

Then deploy with:

```powershell
npm exec --workspace @relay/signal -- wrangler deploy
```

The Worker binds `ALLOWED_ORIGINS` to `https://relay-stream.pages.dev`. If the Pages hostname changes, update `apps/signal/wrangler.jsonc` and deploy again. Do not put Worker secrets into Pages build variables.

Production room creation remains disabled until `HOST_PIN` is configured. TURN relay candidates remain unavailable until both TURN secrets are configured. The current web screens are not yet connected to this Worker; that integration is part of the later interface/WebRTC phases.
