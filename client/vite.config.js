import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// During development, Vite sends API and file requests to the Express server.
const api = 'http://localhost:4000';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // Check files on a timer. On this Windows machine (project on the F: drive) Vite sometimes missed
    // file changes and kept serving an old copy, which showed up as a white screen.
    watch: { usePolling: true, interval: 300 },
    proxy: {
      // xfwd: pass the visitor's IP on to the API (used by the login and reset limits)
      '/api': { target: api, xfwd: true },
      '/uploads': api,
      '/seed-assets': api,
    },
  },
});
