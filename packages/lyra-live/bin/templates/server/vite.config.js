import { defineConfig } from 'vite';

// The page calls /api/live on its own origin; Vite forwards those requests to server.mjs, so the
// browser never needs CORS and the provider keys never reach it. In production, serve the built
// page and the server under one origin the same way (a reverse proxy or one Node process).
export default defineConfig({
  server: {
    host: '127.0.0.1',
    proxy: {
      '/api/live': `http://127.0.0.1:${process.env.LYRA_LIVE_PORT || 8787}`,
    },
  },
});
