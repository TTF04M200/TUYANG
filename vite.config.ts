import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  root: resolve(__dirname, 'src/webview'),
  base: './',
  publicDir: resolve(__dirname, 'public'),
  define: {
    __TUYANG_E2E__: JSON.stringify(process.env.TUYANG_E2E === '1'),
  },
  plugins: [react()],
  resolve: {
    alias: {
      '@core': resolve(__dirname, 'src/core'),
      '@host': resolve(__dirname, 'src/host'),
      '@webview': resolve(__dirname, 'src/webview'),
    },
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    cors: true,
  },
  build: {
    outDir: resolve(__dirname, 'dist/webview'),
    emptyOutDir: true,
    target: 'es2020',
    assetsInlineLimit: 0,
    sourcemap: false,
  },
});
