import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  define: {
    __TUYANG_E2E__: 'false',
  },
  resolve: {
    alias: {
      '@core': resolve(__dirname, 'src/core'),
      '@host': resolve(__dirname, 'src/host'),
      '@webview': resolve(__dirname, 'src/webview'),
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
