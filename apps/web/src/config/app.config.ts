// Relay product settings. Keep product-wide values in this module.
export const appConfig = {
  appName: 'Relay',
  signalUrl:
    import.meta.env.VITE_SIGNAL_URL ??
    (import.meta.env.PROD
      ? 'https://relay-signal.pepeignacio105.workers.dev'
      : 'http://127.0.0.1:8787'),
} as const;
