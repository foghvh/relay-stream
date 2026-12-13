// Relay product settings. Keep product-wide values in this module.
export const appConfig = {
  appName: 'Relay',
  signalUrl:
    import.meta.env.VITE_SIGNAL_URL ??
    (import.meta.env.PROD
      ? 'https://relay-signal.pepeignacio105.workers.dev'
      : 'http://127.0.0.1:8787'),
  qualityPresets: {
    smooth: { maxBitrate: 2_500_000, maxFramerate: 30 },
    balanced: { maxBitrate: 4_500_000, maxFramerate: 30 },
    sharp: { maxBitrate: 8_000_000, maxFramerate: 60 },
    text: { maxBitrate: 3_000_000, maxFramerate: 15 },
  },
} as const;
