import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // No source maps in the public build: they would show the source tree.
  build: { sourcemap: false },
  server: {
    host: '0.0.0.0',
    port: 3000,
    strictPort: true,
    // Only the host given in the environment, for a hosted preview.
    allowedHosts: process.env.PREVIEW_HOST ? [process.env.PREVIEW_HOST] : undefined,
    proxy: { '/api': { target: 'http://127.0.0.1:8080', changeOrigin: true } },
  },
  preview: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: process.env.PREVIEW_HOST ? [process.env.PREVIEW_HOST] : undefined,
  },
});
