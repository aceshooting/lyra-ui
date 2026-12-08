// Smoke test for this package's `dist/`: a page with ONE script tag, no import map and no build step must
// upgrade an `lr-button`, lazy-load only what the page uses, and honour the opt-out attribute. The bundled
// optional peers, flag assets, locale catalogs and companion elements must work with no further setup.
// Run after `pnpm run build`: `pnpm test`.
import assert from 'node:assert/strict';
import { createReadStream, existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = join(fileURLToPath(new URL('..', import.meta.url)), 'dist');
assert.ok(existsSync(join(root, 'lyra-ui.loader.js')), 'dist/lyra-ui.loader.js is missing; run the build first');

const types = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.wasm': 'application/wasm' };
const CUSTOM_FLAG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 3"><rect width="4" height="3" fill="#123"/></svg>';
// Another module copy of lyra-ui that registered its own flag resolver before the loader ran.
const PRESET_FLAG_RESOLVER = '<script>window[Symbol.for("@aceshooting/lyra-ui.flag-resolver.v1")]={resolver:Promise.resolve(()=>"/custom-flag.svg"),generation:1,subscribers:new Set(),warnedMissing:false};</script>';
const pages = {
  '/default.html': '<!doctype html><lr-button class="lr-cloak" id="b">Go</lr-button><script type="module" src="/lyra-ui.loader.js"></script>',
  '/optout.html': '<!doctype html><lr-button id="b">Go</lr-button><script type="module" src="/lyra-ui.loader.js" data-lyra-autoload="false"></script>',
  '/cloak-timeout.html': '<!doctype html><div id="c" lr-cloak></div><script type="module" src="/lyra-ui.loader.js" data-lyra-cloak-timeout="0"></script>',
  '/linked.html': '<!doctype html><link rel="stylesheet" href="/theme.css"><lr-button id="b">Go</lr-button><script type="module" src="/lyra-ui.loader.js"></script>',
  '/peers.html': '<!doctype html><lr-markdown id="md" math content="**bold** $x^2$"></lr-markdown><lr-flag id="flag" country="fr"></lr-flag><lr-copy-button id="copy" value="x"></lr-copy-button><script type="module" src="/lyra-ui.loader.js"></script>',
  '/fr.html': '<!doctype html><html lang="fr-FR"><lr-copy-button id="copy" value="x"></lr-copy-button><script type="module" src="/lyra-ui.loader.js"></script></html>',
  '/companions.html': '<!doctype html><lr-gen-devtools id="gen"></lr-gen-devtools><lr-docx-editor id="docx"></lr-docx-editor><script type="module" src="/lyra-ui.loader.js"></script>',
  '/shadow-companions.html': '<!doctype html><div id="host"><template shadowrootmode="open"><lr-gen-devtools id="initial"></lr-gen-devtools></template></div><script type="module" src="/lyra-ui.loader.js"></script>',
  '/failing-companions.html': '<!doctype html><div id="host"><template shadowrootmode="open"><lr-gen-devtools></lr-gen-devtools><lr-docx-editor></lr-docx-editor><lr-button>Ready</lr-button></template></div><script type="module" src="/lyra-ui.loader.js"></script>',
  '/text-locales.html': '<!doctype html><lr-locale-picker id="picker" value="fr" without-flags></lr-locale-picker><script type="module" src="/lyra-ui.loader.js"></script>',
  '/manual-start.html': '<!doctype html><lr-gen-devtools id="gen"></lr-gen-devtools><script type="module" src="/lyra-ui.loader.js" data-lyra-autoload="false"></script><script type="module">import { start } from "/lyra-ui.loader.js"; await start(document);</script>',
  '/redirected.html': '<!doctype html><lr-button id="b">Go</lr-button><script type="module" src="/latest/lyra-ui.loader.js" data-lyra-autoload="false"></script>',
  '/cloak-blank.html': '<!doctype html><lr-gen-devtools id="b" lr-cloak></lr-gen-devtools><script type="module" src="/lyra-ui.loader.js" data-lyra-cloak-timeout=""></script>',
  '/sr-latn.html': '<!doctype html><html lang="sr-Latn-RS"><lr-copy-button id="copy" value="x"></lr-copy-button><script type="module" src="/lyra-ui.loader.js"></script></html>',
  '/zh-hant.html': '<!doctype html><html lang="zh-Hant-TW"><lr-copy-button id="copy" value="x"></lr-copy-button><script type="module" src="/lyra-ui.loader.js"></script></html>',
  '/preset-flag.html': `<!doctype html>${PRESET_FLAG_RESOLVER}<lr-flag id="flag" country="fr"></lr-flag><script type="module" src="/lyra-ui.loader.js"></script>`,
  '/late.html': '<!doctype html><script type="module" src="/lyra-ui.loader.js"></script><script>document.addEventListener("DOMContentLoaded",()=>document.body.append(document.createElement("lr-badge")))</script>',
};
const requested = [];
const server = createServer((request, response) => {
  const path = new URL(request.url, 'http://localhost').pathname;
  requested.push(path);
  if (pages[path]) {
    response.writeHead(200, { 'content-type': types['.html'] }).end(pages[path]);
    return;
  }
  if (path === '/custom-flag.svg') {
    response.writeHead(200, { 'content-type': types['.svg'] }).end(CUSTOM_FLAG);
    return;
  }
  // An unpinned CDN URL that redirects to the versioned file.
  if (path === '/latest/lyra-ui.loader.js') {
    response.writeHead(302, { location: '/lyra-ui.loader.js' }).end();
    return;
  }
  const file = join(root, normalize(path));
  if (!file.startsWith(root + sep) || !existsSync(file) || !statSync(file).isFile()) {
    response.writeHead(404).end();
    return;
  }
  response.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(response);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
try {
  const open = async (path, configure) => {
    const page = await browser.newPage();
    const failures = [];
    page.on('pageerror', (error) => failures.push(String(error)));
    page.on('requestfailed', (request) => failures.push(`request failed: ${request.url()}`));
    await configure?.(page);
    await page.goto(`${origin}${path}`);
    return { page, failures };
  };

  requested.length = 0;
  const first = await open('/default.html');
  await first.page.waitForFunction(() => customElements.get('lr-button') !== undefined, undefined, { timeout: 15000 });
  assert.equal(await first.page.evaluate(() => document.getElementById('b').shadowRoot !== null), true, 'lr-button must render a shadow root');
  await first.page.waitForFunction(() => !document.getElementById('b').classList.contains('lr-cloak'), undefined, { timeout: 5000 });
  assert.deepEqual(first.failures, [], 'a bare-specifier or missing-chunk failure means the build is not self-contained');
  assert.equal(await first.page.evaluate(() => customElements.get('lr-table') === undefined), true, 'components the page does not use stay unloaded');
  const loaded = requested.filter((path) => path.endsWith('.js')).length;
  assert.ok(loaded < 100, `only the used component's chunks may load (loaded ${loaded})`);
  // Without a Lyra stylesheet the token layer arrives as its own chunk, before the first render.
  const tokenChunk = /\/document-token-css[^/]*\.js$/;
  assert.ok(requested.some((path) => tokenChunk.test(path)), 'a page without theme.css loads the token layer chunk');
  // The built stylesheets are minified (`.75rem`); the constructed copy keeps the source text.
  const space = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--lr-space-m'));
  assert.equal(await first.page.evaluate(space), 0.75, 'the fallback token layer applies');

  requested.length = 0;
  const linked = await open('/linked.html');
  await linked.page.waitForFunction(() => document.getElementById('b').shadowRoot?.childElementCount > 0, undefined, { timeout: 15000 });
  assert.deepEqual(linked.failures, []);
  assert.equal(await linked.page.evaluate(space), 0.75, 'the linked theme.css provides the token layer');
  assert.equal(requested.some((path) => tokenChunk.test(path)), false, 'a page that links theme.css never loads the token layer chunk');

  const out = await open('/optout.html');
  // wait-reason: an ignored opt-out would define lr-button within this window.
  await out.page.waitForTimeout(500);
  assert.equal(await out.page.evaluate(() => customElements.get('lr-button') === undefined), true, 'data-lyra-autoload="false" must leave the page unstarted');

  const quick = await open('/cloak-timeout.html');
  await quick.page.waitForFunction(() => !document.getElementById('c').hasAttribute('lr-cloak'), undefined, { timeout: 5000 });

  // A blank timeout keeps the default cap: the element stays cloaked while its chunk is pending.
  const blank = await open('/cloak-blank.html', (page) => page.route(/\/chunks\/devtools-[^/]+\.js$/, () => {}));
  // wait-reason: the blank attribute must not reveal the page before the 2000 ms default cap.
  await blank.page.waitForTimeout(800);
  assert.equal(await blank.page.evaluate(() => document.getElementById('b').hasAttribute('lr-cloak')), true, 'a blank data-lyra-cloak-timeout keeps the default cap');
  await blank.page.waitForFunction(() => !document.getElementById('b').hasAttribute('lr-cloak'), undefined, { timeout: 5000 });
  await blank.page.close();

  const manual = await open('/manual-start.html');
  await manual.page.waitForFunction(() => customElements.get('lr-gen-devtools') !== undefined && document.getElementById('gen').shadowRoot?.childElementCount > 0, undefined, { timeout: 20000 });
  assert.deepEqual(manual.failures, [], 'a manual start() after data-lyra-autoload="false" still loads companion elements');

  const redirected = await open('/redirected.html');
  await redirected.page.waitForFunction(() => document.readyState === 'complete');
  // wait-reason: an ignored opt-out would define lr-button within this window.
  await redirected.page.waitForTimeout(500);
  assert.equal(await redirected.page.evaluate(() => customElements.get('lr-button') === undefined), true, 'the script attributes apply when the CDN redirects to the versioned loader');

  for (const [path, label] of [['/sr-latn.html', 'Kopiraj'], ['/zh-hant.html', '複製']]) {
    const localized = await open(path);
    await localized.page.waitForFunction((label) => (document.getElementById('copy').shadowRoot?.querySelector('lr-icon-button')?.getAttribute('aria-label') ?? '').includes(label), label, { timeout: 15000 });
    assert.deepEqual(localized.failures, [], `${path} loads the catalog in the document's script`);
  }

  requested.length = 0;
  const preset = await open('/preset-flag.html');
  await preset.page.waitForFunction(() => document.getElementById('flag').shadowRoot?.querySelector('img')?.getAttribute('src')?.endsWith('/custom-flag.svg'), undefined, { timeout: 15000 });
  await preset.page.waitForLoadState('networkidle');
  assert.equal(requested.some((path) => path.startsWith('/vendor/lyra-flags/')), false, 'a flag resolver registered first is kept');
  assert.equal(await preset.page.evaluate(() => document.getElementById('flag').shadowRoot.querySelector('img').getAttribute('src').endsWith('/custom-flag.svg')), true);

  const late = await open('/late.html');
  await late.page.waitForFunction(() => customElements.get('lr-badge') !== undefined, undefined, { timeout: 15000 });
  assert.deepEqual(late.failures, []);
  for (const asset of ['chunks/pdf.worker.min.mjs', 'chunks/maplibre-gl-worker.mjs', 'chunks/lyra-map.worker.js', 'chunks/layout.worker.js', 'chunks/model.worker.js', 'vendor/lyra-flags/index.js', 'lyra-gen.js', 'lyra-docs.js', 'phone-numbers.js']) {
    assert.ok(existsSync(join(root, asset)), `dist/${asset} must ship beside the chunks that locate it`);
  }
  const vendored = join(root, 'vendor', 'lyra-flags');
  assert.match(JSON.parse(readFileSync(join(vendored, 'package.json'), 'utf8')).license, /README\.md/u);
  assert.ok(existsSync(join(vendored, 'README.md')), 'the vendored lyra-flags copy carries the README its license names');
  assert.deepEqual(readdirSync(vendored, { recursive: true }).filter((file) => String(file).endsWith('.d.ts')), [], 'type declarations stay out of dist');

  const peers = await open('/peers.html');
  const inShadow = (id, selector) => peers.page.evaluate(([id, selector]) => !!document.getElementById(id).shadowRoot?.querySelector(selector), [id, selector]);
  await peers.page.waitForFunction(() => document.getElementById('md').shadowRoot?.querySelector('strong') && document.getElementById('md').shadowRoot?.querySelector('math'), undefined, { timeout: 15000 });
  await peers.page.waitForFunction(() => { const img = document.getElementById('flag').shadowRoot?.querySelector('img'); return img?.complete && img.naturalWidth > 0; }, undefined, { timeout: 15000 });
  assert.equal(await inShadow('copy', 'lr-icon-button'), true, 'a composite renders its composed children');
  assert.deepEqual(peers.failures, [], 'bundled peers, flag assets and composed children load without errors');

  const french = await open('/fr.html');
  await french.page.waitForFunction(() => /copier/i.test(document.getElementById('copy').shadowRoot?.querySelector('lr-icon-button')?.getAttribute('aria-label') ?? ''), undefined, { timeout: 15000 });
  assert.deepEqual(french.failures, [], 'the document language loads its base catalog');

  const companions = await open('/companions.html');
  await companions.page.waitForFunction(() => customElements.get('lr-gen-devtools') && customElements.get('lr-docx-editor') && document.getElementById('docx').shadowRoot?.childElementCount > 0, undefined, { timeout: 20000 });
  assert.deepEqual(companions.failures, [], 'companion elements autoload from markup');

  const shadow = await open('/shadow-companions.html');
  await shadow.page.waitForFunction(() => document.getElementById('host').shadowRoot.querySelector('#initial').shadowRoot?.childElementCount > 0, undefined, { timeout: 5000 });
  await shadow.page.evaluate(() => {
    document.getElementById('host').shadowRoot.append(document.createElement('lr-docx-editor'));
  });
  await shadow.page.waitForFunction(() => document.getElementById('host').shadowRoot.querySelector('lr-docx-editor').shadowRoot?.childElementCount > 0, undefined, { timeout: 20000 });
  assert.deepEqual(shadow.failures, [], 'initial and late companions render inside an open shadow root');

  let failedCompanionRequests = 0;
  const unavailableDevtools = /\/chunks\/devtools-[^/]+\.js$/;
  const failing = await open('/failing-companions.html', (page) => page.route(unavailableDevtools, (route) => {
    failedCompanionRequests++;
    return route.fulfill({ status: 503, body: 'Unavailable' });
  }));
  await failing.page.waitForFunction(() => {
    const shadowRoot = document.getElementById('host').shadowRoot;
    return shadowRoot.querySelector('lr-docx-editor').shadowRoot?.childElementCount > 0 &&
      shadowRoot.querySelector('lr-button').shadowRoot?.childElementCount > 0;
  }, undefined, { timeout: 20000 });
  assert.equal(failedCompanionRequests, 1, 'the test must intercept the bundled devtools entry');
  assert.equal(await failing.page.evaluate(() => customElements.get('lr-gen-devtools') === undefined), true);
  assert.deepEqual(
    failing.failures.filter((failure) => !failure.startsWith('request failed:') || !unavailableDevtools.test(failure)),
    [],
    'an unavailable optional companion does not fail sibling requests or throw uncaught page errors',
  );

  requested.length = 0;
  const textLocales = await open('/text-locales.html');
  await textLocales.page.waitForFunction(() => document.getElementById('picker').shadowRoot?.querySelector('button'), undefined, { timeout: 5000 });
  await textLocales.page.waitForLoadState('networkidle');
  assert.equal(await textLocales.page.evaluate(() => customElements.get('lr-flag') !== undefined), true, 'the picker retains flag definition compatibility');
  assert.equal(requested.some((path) => path.startsWith('/vendor/lyra-flags/')), false, 'text-only pickers must not fetch the flag peer');
  await textLocales.page.evaluate(() => { document.getElementById('picker').withoutFlags = false; });
  await textLocales.page.waitForFunction(() => document.querySelector('#picker').shadowRoot.querySelector('lr-flag')?.shadowRoot?.querySelector('img')?.naturalWidth > 0, undefined, { timeout: 10000 });
  assert.deepEqual(textLocales.failures, [], 'switching back to flags loads their resolver');

  console.log(`CDN smoke test passed (${loaded} scripts fetched for lr-button, no import map).`);
} finally {
  await browser.close();
  server.close();
}
