import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  publicDir: false,
  define: {
    __TUYANG_E2E__: JSON.stringify(process.env.TUYANG_E2E === '1'),
    // Fold out optional codec probes in dependencies such as fflate.
    TextDecoder: 'undefined',
    TextEncoder: 'undefined',
  },
  resolve: {
    alias: {
      '@core': resolve(__dirname, 'src/core'),
      '@host': resolve(__dirname, 'src/host'),
      '@webview': resolve(__dirname, 'src/webview'),
    },
  },
  build: {
    outDir: resolve(__dirname, 'dist'),
    emptyOutDir: false,
    target: 'es2020',
    sourcemap: false,
    lib: {
      entry: resolve(__dirname, 'src/host/index.ts'),
      formats: ['cjs'],
      fileName: () => 'host.js',
    },
    rollupOptions: {
      external: ['photoshop', 'uxp', 'os', 'fs'],
      output: {
        exports: 'named',
        interop: 'default',
      },
    },
  },
});
