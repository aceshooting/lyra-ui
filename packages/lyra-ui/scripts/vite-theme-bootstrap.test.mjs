import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import vm from 'node:vm';
import { build, createServer } from 'vite';
import { lyraThemeBootstrapIntegrity, lyraThemeBootstrapPlugin } from '../src/vite/theme-bootstrap.mjs';

const scratch = mkdtempSync(join(tmpdir(), 'lyra-vite-theme-bootstrap-'));
const asset = join(scratch, 'theme-bootstrap.js');
writeFileSync(asset, '(function(){/* bootstrap */})();');
test.after(() => rmSync(scratch, { recursive: true, force: true }));

const isolated = (part) => `try{\n${part}\n}catch(error){typeof reportError==='function'?reportError(error):setTimeout(function(){throw error})}`;
const composed = isolated('(function(){/* bootstrap */})();');

/** Runs generateBundle with a Rollup-like context that names `name` assets `assets/<stem>-hash<ext>`. */
function bundle(plugin) {
  const files = [];
  plugin.generateBundle.call({
    emitFile(file) {
      files.push({ ...file, final: file.fileName ?? `assets/${file.name.replace(/(\.[^.]+)$/, '-hash$1')}` });
      return String(files.length - 1);
    },
    getFileName: (reference) => files[Number(reference)].final,
  });
  return files;
}

const page = '<!doctype html>\n<html>\n  <head>\n    <meta charset="UTF-8" />\n    <title>App</title>\n  </head>\n  <body></body>\n</html>\n';

function configured(options = {}, config = {}) {
  const plugin = lyraThemeBootstrapPlugin({ src: asset, ...options });
  plugin.configResolved({ base: '/', command: 'build', build: {}, ...config });
  return plugin;
}

function serve(plugin, url) {
  let handler;
  plugin.configureServer({ middlewares: { use: (middleware) => { handler = middleware; } } });
  const headers = {};
  let body;
  let passed = false;
  if (!handler) passed = true;
  else handler({ url }, { setHeader: (name, value) => { headers[name.toLowerCase()] = value; }, end: (value) => { body = value; } }, () => { passed = true; });
  return { headers, body, passed };
}

test('inserts the classic script immediately after the charset declaration', () => {
  const html = configured().transformIndexHtml(page);
  assert.match(html, /<meta charset="UTF-8" \/><script src="\/lyra-theme-bootstrap\.js"><\/script>\n    <title>/);
  assert.doesNotMatch(html, /type=|async|defer/, 'the bootstrap stays a synchronous classic script');
});

test('places profile defaults in an escaped classic script attribute', () => {
  const html = configured({ defaults: { look: 'shadcn', accent: null, surfaceOpacity: 0.72 } }).transformIndexHtml(page);
  assert.match(html, /data-lr-theme-defaults="\{&quot;look&quot;:&quot;shadcn&quot;,&quot;accent&quot;:null,&quot;surfaceOpacity&quot;:0.72\}"/);
});

test('opts into loading looks below the configured base', () => {
  const plugin = configured({ optionalLooks: true }, { base: '/app/' });
  const html = plugin.transformIndexHtml(page);
  assert.match(html, /src="\/app\/lyra-theme-bootstrap\.js" data-lr-look-styles-base="\/app\/lyra-optional-looks\/"/);
  assert.equal(serve(plugin, '/app/lyra-optional-looks/unknown.css').passed, true);
  assert.match(serve(plugin, '/app/lyra-theme-bootstrap.js').body, /optional-look-loader/);
  const files = bundle(plugin);
  const built = plugin.transformIndexHtml(page);
  assert.match(built, /src="\/app\/assets\/lyra-theme-bootstrap-hash\.js"/);
  assert.match(built, /data-lr-optional-sheet-files="\{&quot;material&quot;:&quot;\/app\/assets\/lyra-material-hash\.css&quot;,/);
  assert.deepEqual(files.map(file => file.final), ['assets/lyra-theme-bootstrap-hash.js', ...['material', 'data', 'terminal', 'high-contrast'].map(look => `assets/lyra-${look}-hash.css`)]);
});

test('serializes configuration as escaped data-lr-* attributes', () => {
  const html = configured({ storageKey: 'app"<&>', restore: ['mode', 'accent', 'bogus'], modeAttributes: ['data-app-mode'] })
    .transformIndexHtml(page);
  assert.match(html, /<script src="\/lyra-theme-bootstrap\.js" data-lr-theme-storage-key="app&quot;&lt;&amp;&gt;" data-lr-theme-restore="mode accent" data-lr-theme-attributes="data-app-mode"><\/script>/);
  const unset = configured({ restore: ['bogus'] }).transformIndexHtml(page);
  assert.doesNotMatch(unset, /data-lr-theme-restore/, 'a policy without a known axis keeps the bootstrap default');
  assert.match(configured({ restore: 'mode' }).transformIndexHtml(page), /data-lr-theme-restore="mode"/);
});

test('records a chrome color token as an attribute and drops a malformed one', () => {
  assert.match(configured({ themeColorMeta: { token: '--page-bg' } }).transformIndexHtml(page), /data-lr-theme-color-token="--page-bg"/);
  assert.doesNotMatch(configured({ themeColorMeta: { token: 'a;b' } }).transformIndexHtml(page), /data-lr-theme-color-token/);
  assert.doesNotMatch(configured({ themeColorMeta: true }).transformIndexHtml(page), /data-lr-theme-color-token/);
});

test('honours base and a custom file name', () => {
  assert.match(configured({ fileName: 'assets/boot.js' }, { base: '/app/' }).transformIndexHtml(page), /src="\/app\/assets\/boot\.js"/);
  assert.match(configured({}, { base: './' }).transformIndexHtml(page), /src="\.\/lyra-theme-bootstrap\.js"/);
});

test('places the bootstrap after charset and every document-head CSP policy in either order', () => {
  const charset = '<meta charset="utf-8">';
  const policy = '<META content="default-src &apos;self&apos;" HTTP-EQUIV = "Content-Security-Policy">';
  const another = "<meta http-equiv='content-security-policy' content='img-src https:'>";
  const bootstrap = '<script src="/lyra-theme-bootstrap.js"></script>';
  for (const metadata of [charset + policy, policy + charset, policy + charset + another, another]) {
    const tail = '<title>Page</title></head><body></body>';
    assert.equal(configured().transformIndexHtml('<head>' + metadata + tail), '<head>' + metadata + bootstrap + tail);
  }
});

test('anchors to active document metadata when templates, comments or raw text contain meta markup', () => {
  const head = '<head><meta charset=utf-8>';
  const inert = '<!-- <meta http-equiv="Content-Security-Policy"> -->' +
    '<template><meta http-equiv="Content-Security-Policy"></template>' +
    '<script type="application/json">"<meta charset=utf-8>"</script></head>';
  assert.equal(configured().transformIndexHtml(head + inert), head + '<script src="/lyra-theme-bootstrap.js"></script>' + inert);
});

test('preserves the head insertion point through quoted delimiters and incomplete markup', () => {
  const prefix = '<head data-title="A > B"><meta charset="utf-8">';
  const tag = '<script src="/lyra-theme-bootstrap.js"></script>';
  const policy = '<meta http-equiv="Content-Security-Policy" content="default-src \'self\'">';
  for (const partial of ['<!-- note ', '<STYLE>example ', '<script title="unfinished ']) {
    assert.equal(configured().transformIndexHtml(prefix + partial + policy), prefix + tag + partial + policy);
  }
  for (const inert of ['<!-- note --!>', '<!-->', '<title>😀 </style></TITLE >', '<template><template>' + policy + '</template></template>']) {
    assert.equal(configured().transformIndexHtml(prefix + inert + policy), prefix + inert + policy + tag);
  }
});

test('falls back to the start of head, then to a head-prepend tag, without a charset declaration', () => {
  assert.match(configured().transformIndexHtml('<html><head lang="en"><title>x</title></head></html>'),
    /<head lang="en"><script src="\/lyra-theme-bootstrap\.js"><\/script><title>/);
  const result = configured().transformIndexHtml('<body></body>');
  assert.deepEqual(result.tags, [{ tag: 'script', attrs: { src: '/lyra-theme-bootstrap.js' }, injectTo: 'head-prepend' }]);
});

test('serves the asset in development with a JavaScript content type', () => {
  const plugin = configured({}, { base: '/app/', command: 'serve' });
  const served = serve(plugin, '/app/lyra-theme-bootstrap.js?v=1');
  assert.equal(served.passed, false);
  assert.equal(served.headers['content-type'], 'text/javascript; charset=utf-8');
  assert.equal(served.body, composed);
  assert.equal(serve(plugin, '/app/other.js').passed, true);
  assert.equal(serve(configured({}, { base: './', command: 'serve' }), '/lyra-theme-bootstrap.js').body,
    composed, 'a relative base serves from the dev root');
});

test('emits a content-named asset once per client build, a fixed name only on request, and never for a server build', () => {
  const plugin = configured({}, { base: '/app/' });
  assert.deepEqual(bundle(plugin), [{ type: 'asset', name: 'lyra-theme-bootstrap.js', source: composed, final: 'assets/lyra-theme-bootstrap-hash.js' }]);
  assert.match(plugin.transformIndexHtml(page), /<script src="\/app\/assets\/lyra-theme-bootstrap-hash\.js"><\/script>/);
  // The dev route keeps the stable name.
  assert.equal(serve(configured({}, { base: '/app/' }), '/app/lyra-theme-bootstrap.js').body, composed);
  const fixed = configured({ fileName: 'boot.js' });
  assert.deepEqual(bundle(fixed).map(file => [file.fileName, file.name]), [['boot.js', undefined]]);
  assert.match(fixed.transformIndexHtml(page), /src="\/boot\.js"/);
  configured({}, { build: { ssr: true } }).generateBundle.call({ emitFile: () => { throw new Error('SSR builds emit nothing'); } });
});

test('exposes the composed script hash and an opt-in integrity attribute', () => {
  const expected = `sha256-${createHash('sha256').update(composed).digest('base64')}`;
  assert.equal(lyraThemeBootstrapIntegrity(composed), expected);
  assert.equal(configured().api.scriptIntegrity(), expected);
  assert.doesNotMatch(configured().transformIndexHtml(page), /integrity=/);
  assert.ok(configured({ integrity: true }).transformIndexHtml(page).includes(`<script src="/lyra-theme-bootstrap.js" integrity="${expected}" crossorigin="anonymous">`));
  assert.doesNotMatch(configured({ integrity: true, inline: true }).transformIndexHtml(page), /integrity=/);
});

test('inline mode embeds exactly the bytes the published CSP hash authorizes', () => {
  const plugin = configured({ inline: true, optionalLooks: true, before: asset });
  const html = plugin.transformIndexHtml(page);
  const text = html.match(/<script[^>]*>([\s\S]*?)<\/script>/)[1];
  const hash = `sha256-${createHash('sha256').update(text, 'utf8').digest('base64')}`;
  assert.equal(plugin.api.scriptIntegrity(), hash);
});

test('a throwing before hook or helper never skips the restore or later parts', () => {
  const before = join(scratch, 'throwing-before.js');
  const after = join(scratch, 'throwing-after.js');
  const bootstrap = join(scratch, 'recording-bootstrap.js');
  writeFileSync(before, 'globalThis.order.push("before"); throw new Error("before failed");');
  writeFileSync(bootstrap, 'globalThis.order.push("bootstrap"); throw new Error("bootstrap failed");');
  writeFileSync(after, 'globalThis.order.push("after");');
  const reported = [];
  const context = { order: [], reportError: (error) => reported.push(error.message) };
  const plugin = configured({ src: bootstrap, before, after });
  vm.runInNewContext(serve(plugin, '/lyra-theme-bootstrap.js').body, context);
  assert.deepEqual(context.order, ['before', 'bootstrap', 'after']);
  assert.deepEqual(reported, ['before failed', 'bootstrap failed']);
});

test('resolves the package\'s own published asset by default', () => {
  const plugin = lyraThemeBootstrapPlugin();
  assert.equal(plugin.name, 'lyra-theme-bootstrap');
  assert.equal(typeof plugin.configResolved, 'function');
  // The default source is resolved lazily, so constructing the plugin never needs a build.
  assert.doesNotThrow(() => lyraThemeBootstrapPlugin({ src: new URL('file:///missing/theme-bootstrap.js') }));
});

test('escapes inline configuration without changing the source text', () => {
  const marker = '\"</script><script data-unexpected>';
  const plugin = configured({
    inline: true, storageKey: marker, modeAttributes: [marker], defaults: { look: marker },
  }, { html: { cspNonce: marker } });
  const transformed = plugin.transformIndexHtml(page);
  assert.match(transformed, /<meta charset="UTF-8" \/><script nonce="&quot;&lt;\/script&gt;&lt;script data-unexpected&gt;"/);
  assert.match(transformed, /data-lr-theme-storage-key="&quot;&lt;\/script&gt;&lt;script data-unexpected&gt;"/);
  assert.match(transformed, /data-lr-theme-defaults="\{&quot;look&quot;:/);
  assert.match(transformed, /data-lr-theme-attributes="&quot;&lt;\/script&gt;&lt;script data-unexpected&gt;"/);
  assert.doesNotMatch(transformed, /<script data-unexpected|<script[^>]+ src=/);
  assert.ok(transformed.includes(`>${composed}</script>`));
  const fallback = plugin.transformIndexHtml('<body></body>');
  assert.equal(fallback.tags[0].children, composed);
  assert.equal(fallback.tags[0].injectTo, 'head-prepend');
  assert.equal(serve(plugin, '/lyra-theme-bootstrap.js').passed, true);
  plugin.generateBundle.call({ emitFile: () => assert.fail('Inline mode emitted a bootstrap file') });
});

test('rejects script overrides that could break out of raw HTML text', () => {
  const unsafe = join(scratch, 'unsafe.js');
  for (const markup of ['</ScRiPt >', '<!--', '<script/']) {
    const source = `console.log(${JSON.stringify(markup)});`;
    writeFileSync(unsafe, source);
    assert.throws(() => configured({ src: unsafe, inline: true }).transformIndexHtml(page), /unsafe to inline/);
    assert.equal(serve(configured({ src: unsafe }), '/lyra-theme-bootstrap.js').body, isolated(source));
  }
});

test('real Vite serves and builds two pages with a single inline classic bootstrap each', async () => {
  const root = mkdtempSync(join(scratch, 'vite-'));
  const policy = '<meta http-equiv="Content-Security-Policy" content="script-src \'nonce-test-csp\'">';
  const input = {
    main: join(root, 'index.html'),
    secondary: join(root, 'secondary.html'),
  };
  for (const [title, filename] of Object.entries(input)) {
    writeFileSync(filename, page.replace('<title>App</title>', `${policy}<title>${title}</title>`)
      .replace('</body>', '<script type="module" src="./entry.js"></script></body>'));
  }
  writeFileSync(join(root, 'entry.js'), 'document.documentElement.dataset.entry = "ready";');
  const config = () => ({
    root, configFile: false, base: '/app/', appType: 'mpa', logLevel: 'silent', publicDir: false,
    html: { cspNonce: 'test-csp' },
    plugins: [lyraThemeBootstrapPlugin({
      src: asset, inline: true, fileName: 'custom-bootstrap.js', storageKey: 'app"<&>',
      restore: ['mode', 'accent'], defaults: { mode: 'dark' }, modeAttributes: ['data-app-mode'],
    })],
  });
  function check(html, title) {
    const script = '<script nonce="test-csp" data-lr-theme-storage-key="app&quot;&lt;&amp;&gt;"'
      + ' data-lr-theme-defaults="{&quot;mode&quot;:&quot;dark&quot;}" data-lr-theme-restore="mode accent"'
      + ` data-lr-theme-attributes="data-app-mode">${composed}</script>`;
    assert.ok(html.includes(`${policy}${script}<title>${title}</title>`), html);
    assert.equal(html.split('/* bootstrap */').length, 2);
    assert.doesNotMatch(html, /custom-bootstrap\.js/);
  }
  const server = await createServer({ ...config(), server: { host: '127.0.0.1', port: 0, hmr: false } });
  try {
    await server.listen();
    const { port } = server.httpServer.address();
    const origin = `http://127.0.0.1:${port}/app/`;
    for (const [entry, title] of [['index.html', 'main'], ['secondary.html', 'secondary']]) {
      const response = await fetch(origin + entry);
      assert.equal(response.status, 200);
      check(await response.text(), title);
    }
    assert.equal((await fetch(origin + 'custom-bootstrap.js')).status, 404);
  } finally {
    await server.close();
  }
  const result = await build({ ...config(), build: { write: false, rolldownOptions: { input } } });
  const entries = result.output.filter(item => item.type === 'asset');
  for (const [entry, title] of [['index.html', 'main'], ['secondary.html', 'secondary']]) {
    check(entries.find(item => item.fileName === entry).source, title);
  }
  assert.ok(result.output.every(item => item.fileName !== 'custom-bootstrap.js'));
});

test('real Vite builds reference the content-named script and sheets it emitted', async () => {
  const root = mkdtempSync(join(scratch, 'vite-external-'));
  writeFileSync(join(root, 'index.html'), page.replace('</body>', '<script type="module" src="./entry.js"></script></body>'));
  writeFileSync(join(root, 'entry.js'), 'document.documentElement.dataset.entry = "ready";');
  const plugin = lyraThemeBootstrapPlugin({ src: asset, integrity: true, optionalSheets: ['density'] });
  const result = await build({
    root, configFile: false, base: '/app/', logLevel: 'silent', publicDir: false,
    plugins: [plugin], build: { write: false },
  });
  const assets = new Map(result.output.filter(item => item.type === 'asset')
    .map(item => [item.fileName, typeof item.source === 'string' ? item.source : Buffer.from(item.source).toString('utf8')]));
  const html = assets.get('index.html');
  const [, script] = html.match(/<script src="\/app\/(assets\/lyra-theme-bootstrap-[^"]+\.js)"/) ?? [];
  assert.ok(script, html);
  assert.equal(lyraThemeBootstrapIntegrity(assets.get(script)), plugin.api.scriptIntegrity());
  assert.ok(assets.get(script).includes(composed));
  assert.ok(assets.get(script).includes('optional-look-loader'));
  assert.ok(html.includes(`integrity="${plugin.api.scriptIntegrity()}"`));
  const files = JSON.parse(html.match(/data-lr-optional-sheet-files="([^"]*)"/)[1].replace(/&quot;/g, '"'));
  assert.deepEqual(Object.keys(files), ['density']);
  assert.match(files.density, /^\/app\/assets\/lyra-density-[^/]+\.css$/);
  assert.ok(assets.has(files.density.slice('/app/'.length)));
  assert.ok([...assets.keys()].every(name => !name.startsWith('lyra-optional-looks/') && name !== 'lyra-theme-bootstrap.js'));
});

test('composes local classic hooks in order with identical served, inline and emitted bytes', () => {
  const before = join(scratch, 'before.js');
  const after = pathToFileURL(join(scratch, 'after.js'));
  writeFileSync(before, 'globalThis.order = [1] // trailing comment');
  writeFileSync(after, 'globalThis.order.push(3)');
  const options = { before, after, storage: { type: 'cookie' } };
  const expected = [isolated('globalThis.order = [1] // trailing comment'), composed, isolated('globalThis.order.push(3)')].join('\n');
  const plugin = configured(options);
  assert.match(plugin.transformIndexHtml(page), /data-lr-theme-storage="cookie"/);
  assert.equal(serve(plugin, '/lyra-theme-bootstrap.js').body, expected);
  assert.equal(bundle(plugin)[0].source, expected);
  const context = {};
  vm.runInNewContext(expected, context);
  assert.deepEqual(Array.from(context.order), [1, 3]);
  assert.ok(configured({ ...options, inline: true }).transformIndexHtml(page).includes(expected));
  assert.throws(() => configured({ after: new URL('https://example.invalid/a.js'), inline: true }).transformIndexHtml(page));
});

test('serves exactly the requested granular sheets and emits matching production assets', () => {
  for (const [option, keys] of [
    [true, ['material', 'data', 'terminal', 'high-contrast', 'shadcn', 'glass', 'density', 'accents']],
    [['surface', 'density'], ['glass', 'density']],
    [[], []],
  ]) {
    const plugin = configured({ optionalSheets: option, inline: true }, { base: '/app/' });
    const files = bundle(plugin);
    assert.deepEqual(files.map(file => file.name), keys.map(key => `lyra-${key}.css`));
    for (const [index, file] of files.entries()) {
      const served = serve(plugin, `/app/lyra-optional-looks/${keys[index]}.css`);
      assert.match(served.headers['content-type'], /text\/css/);
      assert.equal(served.body, file.source);
    }
    const map = plugin.transformIndexHtml(page).match(/data-lr-optional-sheet-files="([^"]*)"/)?.[1];
    assert.deepEqual(map && JSON.parse(map.replace(/&quot;/g, '"')), keys.length ? Object.fromEntries(keys.map(key => [key, `/app/assets/lyra-${key}-hash.css`])) : undefined);
    assert.equal(serve(plugin, '/app/lyra-optional-looks/unknown.css').passed, true);
  }
  configured({ optionalSheets: true }, { build: { ssr: true } })
    .generateBundle.call({ emitFile: () => assert.fail('SSR emitted a browser asset') });
});

test('resolves built script and sheet URLs relative to nested HTML and preserves the inline CSP digest across line endings', () => {
  const before = join(scratch, 'windows-before.js');
  writeFileSync(before, 'globalThis.a = 1;\r\nglobalThis.b = 2;\r');
  const plugin = configured({ before, optionalSheets: ['density'], integrity: true }, { base: './' });
  const emitted = bundle(plugin);
  const output = plugin.transformIndexHtml(page, { path: '/examples/nested/index.html' });
  assert.ok(output.includes('src="../../assets/lyra-theme-bootstrap-hash.js"'));
  assert.ok(output.includes('&quot;density&quot;:&quot;../../assets/lyra-density-hash.css&quot;'));
  const inline = configured({ before, optionalSheets: ['density'], inline: true }).transformIndexHtml(page);
  const text = inline.match(/<script[^>]*>([\s\S]*?)<\/script>/)[1];
  assert.ok(!text.includes('\r'));
  assert.equal(lyraThemeBootstrapIntegrity(text), plugin.api.scriptIntegrity());
  assert.equal(text, emitted[0].source);
});
