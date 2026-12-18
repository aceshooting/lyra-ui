import { defineConfig } from 'vite';

// A static page: `npm run build` writes dist/, which any static host can serve. There is no server
// of your own; the page calls the provider the visitor picks, with the visitor's key.
export default defineConfig({
  server: { host: '127.0.0.1' },
});
