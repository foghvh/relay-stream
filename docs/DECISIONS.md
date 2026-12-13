# Relay implementation decisions

- Cloudflare Workers Vitest integration: use `@cloudflare/vitest-plugin` 1.11.3; Cloudflare renamed the former `@cloudflare/vitest-pool-workers` package.
- BoardUI: use the available `modal` component if a dialog is needed; the requested `dialog` slug is absent. No copied components until the UI phase.
- beUI: `otp-input` and `animated-toast-stack` are available; defer copying until the UI phase and shadcn configuration.
- Wrangler: the current Cloudflare docs list Windows 11 as supported; this machine is Windows 10 LTSC 2021, so local Worker runtime support remains unverified.
- Rave video detection: not tested; Phase 0 must pass before implementing signaling or WebRTC.
