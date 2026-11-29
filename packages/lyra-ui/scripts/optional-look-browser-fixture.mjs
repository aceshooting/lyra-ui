import { readFileSync } from 'node:fs';

export function optionalLookBrowserFixturePlugin() {
  const pending = new Map();
  return {
    name: 'lyra-optional-look-browser-fixture',
    async serve(context) {
      const match = /^\/__lyra-look\/([a-f0-9-]{36})\/(page|bootstrap\.js|looks\/terminal\.css|release|fail)$/.exec(context.path);
      if (!match) return;
      const [, token, path] = match;
      if (path === 'page') {
        context.set('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'");
        const base = `/__lyra-look/${token}/`;
        return { type: 'html', body: `<!doctype html><html><head><meta charset="utf-8">
          <script src="${base}bootstrap.js" data-lr-look-styles-base="${base}looks/"></script>
          <link rel="stylesheet" href="/src/theme.css">
          </head><body><main>Application content</main></body></html>` };
      }
      if (path === 'bootstrap.js') {
        const loader = readFileSync(new URL('../src/theme/optional-look-bootstrap.mjs', import.meta.url), 'utf8');
        return { type: 'js', body: "document.documentElement.setAttribute('data-lr-look', 'terminal');\n" + loader };
      }
      if (path === 'release' || path === 'fail') {
        const request = pending.get(token);
        if (!request) return { type: 'text', body: 'pending' };
        request.resolve(path === 'release');
        return { type: 'text', body: 'released' };
      }
      const request = Promise.withResolvers();
      pending.set(token, request);
      const timeout = setTimeout(() => request.resolve(false), 5000);
      const loaded = await request.promise;
      clearTimeout(timeout);
      pending.delete(token);
      if (!loaded) {
        context.status = 404;
        context.type = 'text/css';
        context.body = '';
        return;
      }
      return { type: 'css', body: readFileSync(new URL('../src/looks/terminal.css', import.meta.url), 'utf8') };
    },
  };
}
