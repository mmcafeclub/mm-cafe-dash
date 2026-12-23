import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    assetsInlineLimit: 4096,
    target: 'es2022',
  },
  server: {
    port: 5173,
    host: '127.0.0.1',
  },
  preview: {
    port: 4179,
    host: '127.0.0.1',
    cors: true,
  },
});
