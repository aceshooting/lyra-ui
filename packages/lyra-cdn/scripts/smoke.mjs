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
  '/no.html': '<!doctype html><html lang="no-NO"><lr-copy-button id="copy" value="x"></lr-copy-button><script type="module" src="/lyra-ui.loader.js"></script></html>',
  '/manual-start-fr.html': '<!doctype html><html lang="fr-FR"><lr-copy-button id="copy" value="x"></lr-copy-button><script type="module" src="/lyra-ui.loader.js" data-lyra-autoload="false"></script><script type="module">import { start, stop } from "/lyra-ui.loader.js"; window.loaderApi = { start, stop }; await start(document);</script></html>',
  '/csp.html': '<!doctype html><link rel="stylesheet" href="/theme.css"><script src="/csp-probe.js"></script><lr-button id="b">Go</lr-button><lr-markdown id="md" content="**bold**"></lr-markdown><lr-flag id="flag" country="fr"></lr-flag><script type="module" src="/lyra-ui.loader.js"></script>',
  '/companions.html': '<!doctype html><lr-gen-devtools id="gen"></lr-gen-devtools><lr-docx-editor id="docx"></lr-docx-editor><lr-xlsx-editor id="xlsx"></lr-xlsx-editor><lr-live-chat id="live"></lr-live-chat><script type="module" src="/lyra-ui.loader.js"></script>',
  '/lyra-docs-xlsx-entry.html': '<!doctype html><script type="module">import { LyraXlsxEditor, createXlsxSession } from "/lyra-docs-xlsx.js"; window.xlsxEntry = { defined: customElements.get("lr-xlsx-editor") === LyraXlsxEditor, session: typeof createXlsxSession };</script>',
  '/lyra-live-entry.html': '<!doctype html><script type="module">import { LyraLiveChatElement, scriptedTransport } from "/lyra-live.js"; window.liveEntry = { defined: customElements.get("lr-live-chat") === LyraLiveChatElement, transport: typeof scriptedTransport };</script>',
  '/shadow-companions.html': '<!doctype html><div id="host"><template shadowrootmode="open"><lr-gen-devtools id="initial"></lr-gen-devtools></template></div><script type="module" src="/lyra-ui.loader.js"></script>',
  '/failing-companions.html': '<!doctype html><div id="host"><template shadowrootmode="open"><lr-gen-devtools></lr-gen-devtools><lr-docx-editor></lr-docx-editor><lr-button>Ready</lr-button></template></div><script type="module" src="/lyra-ui.loader.js"></script>',
  '/text-locales.html': '<!doctype html><lr-locale-picker id="picker" value="fr" without-flags></lr-locale-picker><script type="module" src="/lyra-ui.loader.js"></script>',
  '/manual-start.html': '<!doctype html><lr-gen-devtools id="gen"></lr-gen-devtools><lr-markdown id="md" content="**bold**"></lr-markdown><script type="module" src="/lyra-ui.loader.js" data-lyra-autoload="false"></script><script type="module">import { start } from "/lyra-ui.loader.js"; await start(document);</script>',
  '/manual-discover-peers.html': '<!doctype html><lr-markdown id="md" content="**bold**"></lr-markdown><lr-docx-editor id="docx"></lr-docx-editor><script type="module" src="/lyra-ui.loader.js" data-lyra-autoload="false" data-lyra-optional-peers="dompurify,marked"></script><script type="module">import { discover } from "/lyra-ui.loader.js"; window.discoverManual = discover;</script>',
  '/stop-before-dcl.html': '<!doctype html><lr-button id="b" lr-cloak>Go</lr-button><script type="module" async>import { stop } from "/lyra-ui.loader.js"; window.early = document.readyState; stop();</script><script src="/slow.js"></script>',
  '/start-subtree-before-dcl.html': '<!doctype html><div id="scoped"><lr-button id="inside">In</lr-button></div><lr-badge id="outside" lr-cloak>Out</lr-badge><script type="module" async>import { start } from "/lyra-ui.loader.js"; window.early = document.readyState; await start(document.getElementById("scoped")); window.scopedDone = true;</script><script src="/slow.js"></script>',
  '/stop-cancels-cloak.html': '<!doctype html><lr-gen-devtools id="b" lr-cloak></lr-gen-devtools><script type="module" src="/lyra-ui.loader.js" data-lyra-cloak-timeout="250"></script><script type="module">import { stop } from "/lyra-ui.loader.js"; window.stopLoader = stop;</script>',
  '/redirected.html': '<!doctype html><lr-button id="b">Go</lr-button><script type="module" src="/latest/lyra-ui.loader.js" data-lyra-autoload="false"></script>',
  '/cloak-blank.html': '<!doctype html><lr-gen-devtools id="b" lr-cloak></lr-gen-devtools><script type="module" src="/lyra-ui.loader.js" data-lyra-cloak-timeout=""></script>',
  '/sr-latn.html': '<!doctype html><html lang="sr-Latn-RS"><lr-copy-button id="copy" value="x"></lr-copy-button><script type="module" src="/lyra-ui.loader.js"></script></html>',
  '/zh-hant.html': '<!doctype html><html lang="zh-Hant-TW"><lr-copy-button id="copy" value="x"></lr-copy-button><script type="module" src="/lyra-ui.loader.js"></script></html>',
  '/preset-flag.html': `<!doctype html>${PRESET_FLAG_RESOLVER}<lr-flag id="flag" country="fr"></lr-flag><script type="module" src="/lyra-ui.loader.js"></script>`,
  // A bare earlier tag and a classic one never shadow the tag that configures the loader.
  '/shadowed.html': '<!doctype html><lr-button id="b">Go</lr-button><script src="/lyra-ui.loader.js?classic" data-lyra-autoload="true"></script><script type="module" src="/lyra-ui.loader.js"></script><script type="module" src="/lyra-ui.loader.js" data-lyra-loader data-lyra-autoload="false"></script>',
  '/shadowed-unmarked.html': '<!doctype html><lr-button id="b">Go</lr-button><script type="module" src="/lyra-ui.loader.js"></script><script type="MODULE" src="/lyra-ui.loader.js" data-lyra-no-autoload></script>',
  '/uppercase.html': '<!doctype html><lr-button id="b">Go</lr-button><script type="MODULE" src="/latest/lyra-ui.loader.js" data-lyra-autoload="false"></script>',
  // Inline imports have no tag of their own; an unrelated module script is not the loader's.
  '/inline-import.html': '<!doctype html><lr-button id="b">Go</lr-button><script type="module" src="/app.js"></script><script type="module">import "/lyra-ui.loader.js";</script>',
  '/unrelated-module.html': '<!doctype html><lr-button id="b">Go</lr-button><script type="module" src="/app.js"></script><script type="module" src="/latest/lyra-ui.loader.js" data-lyra-autoload="false"></script>',
  '/narrow-discover.html': '<!doctype html><lr-button id="b">Go</lr-button><script type="module" src="/lyra-ui.loader.js"></script><script type="module">import { discover } from "/lyra-ui.loader.js"; window.discoverOnce = discover;</script>',
  '/no-peers.html': '<!doctype html><lr-button id="b">Go</lr-button><lr-flag id="flag" country="fr"></lr-flag><lr-docx-editor></lr-docx-editor><lr-xlsx-editor></lr-xlsx-editor><lr-live-chat></lr-live-chat><script type="module" src="/lyra-ui.loader.js" data-lyra-optional-peers="NONE"></script>',
  '/one-peer.html': '<!doctype html><lr-flag id="flag" country="fr"></lr-flag><lr-docx-editor></lr-docx-editor><lr-xlsx-editor></lr-xlsx-editor><script type="module" src="/lyra-ui.loader.js" data-lyra-optional-peers="@aceshooting/lyra-flags"></script>',
  '/blank-peers.html': '<!doctype html><lr-docx-editor id="docx"></lr-docx-editor><script type="module" src="/lyra-ui.loader.js" data-lyra-optional-peers=" , "></script>',
  '/early-discover.html': '<!doctype html><lr-gen-devtools id="gen"></lr-gen-devtools><script type="module" async>import { discover } from "/lyra-ui.loader.js"; window.early = document.readyState; await discover(document); window.defined = customElements.get("lr-gen-devtools") !== undefined;</script><script src="/slow.js"></script>',
  '/locale-switch.html': '<!doctype html><html lang="en"><script type="module">import { stop } from "/lyra-ui.loader.js"; window.stopLoader = stop;</script></html>',
  '/phone-numbers.html': '<!doctype html><script type="module">import { loadPhoneNumberAdapter } from "/phone-numbers.js"; const adapter = await loadPhoneNumberAdapter(); window.phoneAdapter = Object.keys(adapter).sort().join(",");</script>',
  '/autoload-events.html': '<!doctype html><script>window.autoloadEvents = []; document.addEventListener("lr-autoload-loaded", (event) => window.autoloadEvents.push(event.type));</script><lr-button id="b">Go</lr-button><script type="module" src="/lyra-ui.loader.js" data-lyra-autoload-events></script>',
  '/no-autoload-events.html': '<!doctype html><script>window.autoloadEvents = []; document.addEventListener("lr-autoload-loaded", (event) => window.autoloadEvents.push(event.type));</script><lr-button id="b">Go</lr-button><script type="module" src="/lyra-ui.loader.js"></script>',
  '/late.html': '<!doctype html><script type="module" src="/lyra-ui.loader.js"></script><script>document.addEventListener("DOMContentLoaded",()=>document.body.append(document.createElement("lr-badge")))</script>',
};
const requested = [];
const server = createServer((request, response) => {
  const path = new URL(request.url, 'http://localhost').pathname;
  requested.push(path);
  if (pages[path]) {
    const headers = { 'content-type': types['.html'] };
    if (path === '/csp.html') {
      headers['content-security-policy'] = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'";
    }
    response.writeHead(200, headers).end(pages[path]);
    return;
  }
  if (path === '/csp-probe.js') {
    response.writeHead(200, { 'content-type': types['.js'] }).end(
      'window.cspViolations = []; document.addEventListener("securitypolicyviolation", (event) => window.cspViolations.push(event.violatedDirective + ":" + event.blockedURI));',
    );
    return;
  }
  if (path === '/custom-flag.svg') {
    response.writeHead(200, { 'content-type': types['.svg'] }).end(CUSTOM_FLAG);
    return;
  }
  if (path === '/app.js') {
    response.writeHead(200, { 'content-type': types['.js'] }).end('export {};');
    return;
  }
  // Holds the parser, and so DOMContentLoaded, while an async module already runs.
  if (path === '/slow.js') {
    setTimeout(() => response.writeHead(200, { 'content-type': types['.js'] }).end(''), 2000);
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
  assert.ok(loaded <= 15, `only the used component's chunks may load (loaded ${loaded})`);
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
  await manual.page.waitForFunction(() => (
    customElements.get('lr-gen-devtools') !== undefined
    && document.getElementById('gen').shadowRoot?.childElementCount > 0
    && document.getElementById('md').shadowRoot?.querySelector('strong') !== null
  ), undefined, { timeout: 20000 });
  assert.deepEqual(manual.failures, [], 'a manual start() after data-lyra-autoload="false" still loads companions and core peer components');

  const manualDiscover = await open('/manual-discover-peers.html');
  await manualDiscover.page.waitForFunction(() => window.discoverManual !== undefined, undefined, { timeout: 15000 });
  const manualPeersResult = await manualDiscover.page.evaluate(async () => {
    const skippedBox = document.createElement('div');
    skippedBox.append(document.createElement('lr-markdown'));
    await window.discoverManual(skippedBox, { optionalPeers: [] });
    const overrideSkipped = customElements.get('lr-markdown') === undefined;
    const refused = await window.discoverManual(skippedBox, { optionalPeers: [''] }).then(() => 'accepted', (error) => error.name);
    await window.discoverManual(document);
    return {
      overrideSkipped,
      refused,
      markdownDefined: customElements.get('lr-markdown') !== undefined,
      docxUndefined: customElements.get('lr-docx-editor') === undefined,
    };
  });
  assert.deepEqual(manualPeersResult, {
    overrideSkipped: true,
    refused: 'TypeError',
    markdownDefined: true,
    docxUndefined: true,
  }, 'manual discover() applies data-lyra-optional-peers while preserving caller overrides and validation');
  await manualDiscover.page.waitForFunction(() => document.getElementById('md').shadowRoot?.querySelector('strong') !== null, undefined, { timeout: 15000 });
  assert.deepEqual(manualDiscover.failures, []);

  const stopBeforeDcl = await open('/stop-before-dcl.html');
  await stopBeforeDcl.page.waitForFunction(() => document.readyState === 'complete', undefined, { timeout: 15000 });
  // wait-reason: an uncanceled DOMContentLoaded handler would define lr-button and clear lr-cloak within this window.
  await stopBeforeDcl.page.waitForTimeout(500);
  assert.deepEqual(await stopBeforeDcl.page.evaluate(() => ({
    early: window.early,
    defined: customElements.get('lr-button') !== undefined,
    cloaked: document.getElementById('b').hasAttribute('lr-cloak'),
  })), { early: 'loading', defined: false, cloaked: true }, 'stop() before DOMContentLoaded cancels deferred auto-start');
  assert.deepEqual(stopBeforeDcl.failures, []);

  const startBeforeDcl = await open('/start-subtree-before-dcl.html');
  await startBeforeDcl.page.waitForFunction(() => document.readyState === 'complete' && window.scopedDone === true, undefined, { timeout: 15000 });
  // wait-reason: an uncanceled DOMContentLoaded handler would define lr-badge and clear lr-cloak within this window.
  await startBeforeDcl.page.waitForTimeout(500);
  assert.deepEqual(await startBeforeDcl.page.evaluate(() => ({
    early: window.early,
    insideDefined: customElements.get('lr-button') !== undefined,
    outsideDefined: customElements.get('lr-badge') !== undefined,
    outsideCloaked: document.getElementById('outside').hasAttribute('lr-cloak'),
  })), { early: 'loading', insideDefined: true, outsideDefined: false, outsideCloaked: true }, 'start(subtree) before DOMContentLoaded cancels deferred document auto-start');
  assert.deepEqual(startBeforeDcl.failures, []);

  const stopCloak = await open('/stop-cancels-cloak.html', (page) => page.route(/\/chunks\/devtools-[^/]+\.js$/, () => {}));
  await stopCloak.page.waitForFunction(() => window.stopLoader !== undefined, undefined, { timeout: 15000 });
  await stopCloak.page.evaluate(() => { window.stopLoader(); });
  // wait-reason: an uncanceled cloak timer (250 ms) would reveal lr-cloak within this window.
  await stopCloak.page.waitForTimeout(450);
  assert.equal(await stopCloak.page.evaluate(() => document.getElementById('b').hasAttribute('lr-cloak')), true, 'stop() cancels an active cloak timer');
  await stopCloak.page.close();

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

  const phone = await open('/phone-numbers.html');
  await phone.page.waitForFunction(() => typeof window.phoneAdapter === 'string', undefined, { timeout: 15000 });
  assert.notEqual(await phone.page.evaluate(() => window.phoneAdapter), '', 'loadPhoneNumberAdapter() resolves an adapter object');
  assert.deepEqual(phone.failures, [], 'the bundled phone-number entry and its metadata chunk load standalone');

  const withEvents = await open('/autoload-events.html');
  await withEvents.page.waitForFunction(() => window.autoloadEvents.length > 0, undefined, { timeout: 15000 });
  assert.deepEqual(withEvents.failures, []);
  const withoutEvents = await open('/no-autoload-events.html');
  await withoutEvents.page.waitForFunction(() => customElements.get('lr-button') !== undefined, undefined, { timeout: 15000 });
  await withoutEvents.page.waitForLoadState('networkidle');
  assert.equal(await withoutEvents.page.evaluate(() => window.autoloadEvents.length), 0, 'lifecycle events fire only with data-lyra-autoload-events');

  const late = await open('/late.html');
  await late.page.waitForFunction(() => customElements.get('lr-badge') !== undefined, undefined, { timeout: 15000 });
  assert.deepEqual(late.failures, []);
  for (const asset of ['chunks/pdf.worker.min.mjs', 'chunks/maplibre-gl-worker.mjs', 'chunks/lyra-map.worker.js', 'chunks/layout.worker.js', 'chunks/model.worker.js', 'chunks/harfbuzz.wasm', 'vendor/lyra-flags/index.js', 'lyra-gen.js', 'lyra-docs.js', 'lyra-docs-xlsx.js', 'lyra-live.js', 'phone-numbers.js', 'looks/material.css', 'surfaces/glass.css', 'preferences.css', 'reservations.css', 'palette.css', 'tokens-root.css']) {
    assert.ok(existsSync(join(root, asset)), `dist/${asset} must ship beside the chunks that locate it`);
  }
  const wasmResponse = await fetch(`${origin}/chunks/harfbuzz.wasm`);
  assert.equal(wasmResponse.status, 200, 'chunks/harfbuzz.wasm must be served with HTTP 200');
  assert.equal(wasmResponse.headers.get('content-type'), 'application/wasm');
  const wasmBytes = new Uint8Array(await wasmResponse.arrayBuffer());
  assert.ok(wasmBytes.length > 4, 'chunks/harfbuzz.wasm must be non-empty');
  assert.deepEqual([...wasmBytes.slice(0, 4)], [0x00, 0x61, 0x73, 0x6d], 'chunks/harfbuzz.wasm must start with the WebAssembly magic header');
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

  const norwegian = await open('/no.html');
  await norwegian.page.waitForFunction(() => /kopier/i.test(document.getElementById('copy').shadowRoot?.querySelector('lr-icon-button')?.getAttribute('aria-label') ?? ''), undefined, { timeout: 15000 });
  assert.deepEqual(norwegian.failures, [], 'Norwegian macro-language no-NO loads the nb catalog');

  const manualFrench = await open('/manual-start-fr.html');
  await manualFrench.page.waitForFunction(() => /copier/i.test(document.getElementById('copy').shadowRoot?.querySelector('lr-icon-button')?.getAttribute('aria-label') ?? ''), undefined, { timeout: 15000 });
  await manualFrench.page.evaluate(async () => {
    window.loaderApi.stop();
    document.documentElement.lang = 'de-DE';
    await window.loaderApi.start(document);
  });
  await manualFrench.page.waitForFunction(() => /kopieren/i.test(document.getElementById('copy').shadowRoot?.querySelector('lr-icon-button')?.getAttribute('aria-label') ?? ''), undefined, { timeout: 15000 });
  await manualFrench.page.evaluate(() => { document.documentElement.lang = 'es'; });
  await manualFrench.page.waitForFunction(() => /copiar/i.test(document.getElementById('copy').shadowRoot?.querySelector('lr-icon-button')?.getAttribute('aria-label') ?? ''), undefined, { timeout: 15000 });
  assert.deepEqual(manualFrench.failures, [], 'manual start() loads and observes the document language across stop()/start() cycles');

  const strictCsp = await open('/csp.html');
  await strictCsp.page.waitForFunction(() => (
    document.getElementById('b').shadowRoot?.childElementCount > 0
    && document.getElementById('md').shadowRoot?.querySelector('strong') !== null
    && document.getElementById('flag').shadowRoot?.querySelector('img')?.naturalWidth > 0
  ), undefined, { timeout: 15000 });
  assert.deepEqual(await strictCsp.page.evaluate(() => window.cspViolations), [], 'strict CSP without unsafe-inline reports zero violations');
  assert.deepEqual(strictCsp.failures, [], 'strict CSP page loads cleanly');

  const companions = await open('/companions.html');
  await companions.page.waitForFunction(() => (
    customElements.get('lr-gen-devtools')
    && customElements.get('lr-docx-editor')
    && customElements.get('lr-xlsx-editor')
    && customElements.get('lr-live-chat')
    && document.getElementById('docx').shadowRoot?.childElementCount > 0
    && document.getElementById('xlsx').shadowRoot?.childElementCount > 0
    && document.getElementById('live').shadowRoot?.childElementCount > 0
  ), undefined, { timeout: 20000 });
  assert.deepEqual(companions.failures, [], 'companion elements autoload from markup');

  const xlsxEntry = await open('/lyra-docs-xlsx-entry.html');
  await xlsxEntry.page.waitForFunction(() => window.xlsxEntry !== undefined, undefined, { timeout: 15000 });
  assert.deepEqual(await xlsxEntry.page.evaluate(() => window.xlsxEntry), { defined: true, session: 'function' }, 'dist/lyra-docs-xlsx.js registers lr-xlsx-editor and exports XLSX session helpers');
  assert.deepEqual(xlsxEntry.failures, []);

  const liveEntry = await open('/lyra-live-entry.html');
  await liveEntry.page.waitForFunction(() => window.liveEntry !== undefined, undefined, { timeout: 15000 });
  assert.deepEqual(await liveEntry.page.evaluate(() => window.liveEntry), { defined: true, transport: 'function' }, 'dist/lyra-live.js registers lr-live-chat and exports live-chat helpers');
  assert.deepEqual(liveEntry.failures, []);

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

  for (const path of ['/shadowed.html', '/shadowed-unmarked.html', '/uppercase.html', '/unrelated-module.html']) {
    const shadowed = await open(path);
    await shadowed.page.waitForFunction(() => document.readyState === 'complete');
    // wait-reason: attributes read from the wrong tag would define lr-button within this window.
    await shadowed.page.waitForTimeout(500);
    assert.equal(await shadowed.page.evaluate(() => customElements.get('lr-button') === undefined), true, `${path}: the configuring tag is the loader's`);
    await shadowed.page.close();
  }
  const inline = await open('/inline-import.html');
  await inline.page.waitForFunction(() => customElements.get('lr-button') !== undefined, undefined, { timeout: 15000 });
  assert.deepEqual(inline.failures, []);

  requested.length = 0;
  const companionChunk = /\/(?:chunks\/(?:editor|devtools|gen-view|live-chat)-|vendor\/lyra-flags\/)/;
  const noPeers = await open('/no-peers.html');
  await noPeers.page.waitForFunction(() => customElements.get('lr-button') !== undefined && customElements.get('lr-flag') !== undefined, undefined, { timeout: 15000 });
  await noPeers.page.waitForLoadState('networkidle');
  assert.equal(await noPeers.page.evaluate(() => customElements.get('lr-docx-editor') === undefined && customElements.get('lr-xlsx-editor') === undefined && customElements.get('lr-live-chat') === undefined), true, 'no peers means no companion elements');
  assert.deepEqual(requested.filter((path) => companionChunk.test(path)), [], 'no peers means no companion or flag requests');
  const onePeer = await open('/one-peer.html');
  await onePeer.page.waitForFunction(() => document.getElementById('flag').shadowRoot?.querySelector('img')?.naturalWidth > 0, undefined, { timeout: 15000 });
  await onePeer.page.waitForLoadState('networkidle');
  assert.equal(await onePeer.page.evaluate(() => customElements.get('lr-docx-editor') === undefined && customElements.get('lr-xlsx-editor') === undefined), true, 'an unlisted companion stays unloaded');
  const blankPeers = await open('/blank-peers.html');
  await blankPeers.page.waitForFunction(() => customElements.get('lr-docx-editor') !== undefined, undefined, { timeout: 20000 });

  // One scan's peers are its own: the watcher the page started keeps every companion.
  const narrow = await open('/narrow-discover.html');
  await narrow.page.waitForFunction(() => window.discoverOnce !== undefined && customElements.get('lr-button') !== undefined, undefined, { timeout: 15000 });
  const narrowed = await narrow.page.evaluate(async () => {
    const container = document.createElement('div');
    container.append(document.createElement('lr-docx-editor'));
    await window.discoverOnce(container, { optionalPeers: [] });
    const skipped = customElements.get('lr-docx-editor') === undefined;
    const refused = await window.discoverOnce(container, { optionalPeers: [''] }).then(() => 'accepted', (error) => error.name);
    document.body.append(document.createElement('lr-gen-devtools'));
    return { skipped, refused };
  });
  assert.deepEqual(narrowed, { skipped: true, refused: 'TypeError' });
  await narrow.page.waitForFunction(() => customElements.get('lr-gen-devtools') !== undefined, undefined, { timeout: 20000 });

  // A scan of another document gets the companions too, and a document without `lang` does not end it.
  const other = await open('/narrow-discover.html');
  await other.page.waitForFunction(() => window.discoverOnce !== undefined, undefined, { timeout: 15000 });
  const otherDocuments = await other.page.evaluate(async () => {
    const { start, stop } = await import('/lyra-ui.loader.js');
    const frame = document.createElement('iframe');
    document.body.append(frame);
    frame.contentDocument.body.append(frame.contentDocument.createElement('lr-gen-devtools'));
    await window.discoverOnce(frame.contentDocument);
    const xml = await start(new DOMParser().parseFromString('<root/>', 'application/xml')).then(() => 'started', (error) => String(error));
    stop();
    const framed = frame.contentDocument.querySelector('lr-gen-devtools');
    return { framed: frame.contentWindow.customElements.get('lr-gen-devtools') !== undefined, rendered: Boolean(framed.shadowRoot), xml };
  });
  assert.deepEqual(otherDocuments, { framed: true, rendered: true, xml: 'started' }, 'the companion is defined in the window that was scanned');

  // The script tag of an XML page has no `dataset`; its options still apply.
  const xmlPage = await open('/narrow-discover.html');
  const xmlScript = await xmlPage.page.evaluate(async () => {
    const page = new DOMParser().parseFromString('<root><script data-lyra-loader="" data-lyra-autoload="false" data-lyra-optional-peers="none" data-lyra-cloak-timeout="5"/></root>', 'application/xml');
    const querySelector = document.querySelector;
    document.querySelector = (selector) => (selector === 'script[data-lyra-loader]' ? page.querySelector(selector) : querySelector.call(document, selector));
    try {
      return await import('/lyra-ui.loader.js?xml-script').then(() => 'loaded', (error) => String(error));
    } finally {
      delete document.querySelector;
    }
  });
  assert.equal(xmlScript, 'loaded');

  const early = await open('/early-discover.html');
  await early.page.waitForFunction(() => window.defined !== undefined, undefined, { timeout: 20000 });
  assert.deepEqual(await early.page.evaluate(() => [window.early, window.defined]), ['loading', true], 'a scan before DOMContentLoaded loads companions');

  const catalogPage = async () => {
    const opened = await open('/locale-switch.html');
    opened.errors = [];
    opened.page.on('console', (message) => { if (message.type() === 'error') opened.errors.push(message.text()); });
    await opened.page.waitForFunction(() => window.stopLoader !== undefined && document.readyState === 'complete');
    requested.length = 0;
    return opened;
  };
  const catalogRequests = () => requested.filter((path) => /\/chunks\//.test(path)).length;
  const stopped = await catalogPage();
  await stopped.page.evaluate(() => { document.documentElement.lang = 'de'; });
  for (let attempt = 0; attempt < 100 && catalogRequests() === 0; attempt++) await stopped.page.waitForTimeout(50);
  await stopped.page.waitForLoadState('networkidle');
  assert.ok(catalogRequests() > 0, 'a language change loads its catalog');
  requested.length = 0;
  await stopped.page.evaluate(() => { window.stopLoader(); document.documentElement.lang = 'fr'; });
  // wait-reason: a leaked observer would request the French catalog within this window.
  await stopped.page.waitForTimeout(500);
  assert.equal(catalogRequests(), 0, 'stop() also ends the language watch');
  assert.deepEqual(stopped.errors, []);

  // Every chunk is refused after a delay: each tried catalog is reported, best candidate first.
  const refuseChunks = (page) => page.route(/\/chunks\/[^/]+\.js$/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 200));
    await route.fulfill({ status: 503, body: 'Unavailable' });
  });
  const reported = ({ errors }) => errors.filter((text) => text.includes('[lr-loader]')).map((text) => /the "([^"]+)" catalog/.exec(text)?.[1]);
  const unavailable = await catalogPage();
  await refuseChunks(unavailable.page);
  await unavailable.page.evaluate(() => { document.documentElement.lang = 'de-CH'; });
  for (let attempt = 0; attempt < 100 && reported(unavailable).length < 2; attempt++) await unavailable.page.waitForTimeout(50);
  assert.deepEqual(reported(unavailable), ['de-CH', 'de'], 'failed catalog requests are reported');

  const raced = await catalogPage();
  await refuseChunks(raced.page);
  await raced.page.evaluate(async () => {
    document.documentElement.lang = 'de-CH';
    await new Promise((resolve) => setTimeout(resolve, 50));
    document.documentElement.lang = 'en';
  });
  // wait-reason: a superseded load would try its next candidate within this window.
  await raced.page.waitForTimeout(1000);
  assert.deepEqual(reported(raced), ['de-CH'], 'a newer language ends the older load');

  const unshipped = await catalogPage();
  await unshipped.page.evaluate(() => { document.documentElement.lang = 'tlh-Latn'; });
  await unshipped.page.waitForTimeout(300);
  assert.deepEqual(reported(unshipped), [], 'an unshipped language is not an error');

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
