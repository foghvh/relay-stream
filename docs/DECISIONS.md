# Relay implementation decisions

- Cloudflare Workers Vitest integration: use `@cloudflare/vitest-plugin` 1.11.3; Cloudflare renamed the former `@cloudflare/vitest-pool-workers` package.
- BoardUI: use the available `modal` component if a dialog is needed; the requested `dialog` slug is absent. No copied components until the UI phase.
- beUI: `otp-input` and `animated-toast-stack` are available; defer copying until the UI phase and shadcn configuration.
- Wrangler: the current Cloudflare docs list Windows 11 as supported; this machine is Windows 10 LTSC 2021, so local Worker runtime support remains unverified.
- Rave video detection: user confirmed on 2026-12-13 that the deployed Relay page is detected and offered as eligible media. Keep the single, URL-backed `<video id="stage">`; do not implement the MSE Plan B. Playback controls and a second viewer still need manual confirmation before the media path is considered fully validated.
- Worker rate limiting: use Cloudflare Rate Limiting bindings for PIN attempts, creates, and joins. Their counters are approximate and per location, and support 10- or 60-second periods; the current 60-second PIN binding does not provide the plan's exact 10-minute cooldown. Revisit before describing brute-force protection as a strict lockout.
- Cloudflare account secrets remain local/manual. Never commit `.dev.vars`, a Host PIN, TURN key ID/token, or deployment credentials.
- Cloudflare TURN price prompt: keep Private mode opt-in per room and allow Direct mode with Cloudflare STUN when TURN credentials are not configured. Direct mode exposes peer IP addresses and cannot relay around restrictive NAT/firewalls. The current Cloudflare Realtime docs list 1,000 GB/month free for TURN, then $0.05/GB, while STUN is free and unlimited; account billing activation requirements can still vary.
