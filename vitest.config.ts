import { cloudflareTest } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [
    cloudflareTest({
      remoteBindings: false,
      wrangler: { configPath: './apps/signal/wrangler.jsonc' },
    }),
  ],
  test: {
    include: ['**/*.{test,spec}.?(c|m)[jt]s?(x)'],
    exclude: [
      'e2e/**',
      '**/node_modules/**',
      '**/.git/**',
      '**/dist/**',
      '**/test-results/**',
      '**/playwright-report/**',
    ],
  },
});
