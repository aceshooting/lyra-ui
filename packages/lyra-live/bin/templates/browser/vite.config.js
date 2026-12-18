import { defineConfig } from 'vite';

// The Content Security Policy meta in index.html suits the built page. The dev server injects inline
// styles and a hot-reload socket, so it serves the page without that tag.
const withoutCspInDev = {
  name: 'without-csp-in-dev',
  apply: 'serve',
  transformIndexHtml: html => html.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/u, ''),
};

// A static page: `npm run build` writes dist/, which any static host can serve. There is no server
// of your own; the page calls the provider the visitor picks, with the visitor's key.
export default defineConfig({
  plugins: [withoutCspInDev],
  server: { host: '127.0.0.1' },
});
