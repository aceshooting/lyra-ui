#!/usr/bin/env node
// RFC 0002 server-rendering gate (run after a build, part of `test:ssr`):
//
// 1. No declarative shadow root, for any inventory component, carries a document-layer declaration
//    outside the host-local set and the preference arms (the same rule as
//    check-host-token-declarations.mjs, applied to the server's actual output).
// 2. A server-rendered `lr-button` stays small: the shared layer is no longer inlined per element.
// 3. A server-rendered page that links theme.css (which carries the layer since 28.0.0), or
//    tokens-root.css alone, paints with resolved tokens with JavaScript DISABLED (Chromium), and a
//    page that links neither does not resolve them: server-rendered pages must link one of the two
//    static copies for a correct first paint.

import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, readdir, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { render } from '@lit-labs/ssr';
import { collectResult } from '@lit-labs/ssr/lib/render-result.js';
import { html } from 'lit';
import { chromium } from 'playwright';
import { loadSsrFixtureContext, packageDir, renderSsrMatrix } from './ssr-fixture.mjs';
import { shadowSheetViolations } from './check-host-token-declarations.mjs';
import { projectDefaultTokenSource, readCanonicalTokens } from './generate-design-tokens.mjs';
import { DOCUMENT_LAYER_SENTINEL, layerDeclarations } from './document-token-layer.mjs';

const layerNames = new Set(layerDeclarations(projectDefaultTokenSource(readCanonicalTokens(packageDir), packageDir)).keys());
const styleBlocks = (markup) => [...markup.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((match) => match[1]);

const { entries } = await renderSsrMatrix();
const violations = entries.flatMap(({ tag, html: markup }) =>
  styleBlocks(markup).flatMap((css) => shadowSheetViolations(css, layerNames, `<${tag}> declarative shadow root`)));
assert.deepEqual(violations, [], `server-rendered shadow roots carry document-layer declarations:\n${violations.join('\n')}`);

const { elementRenderers } = await loadSsrFixtureContext();
const button = await collectResult(render(html`<lr-button variant="brand">Save</lr-button>`, { elementRenderers }));
// 26.0.0 wrote 52,767 bytes of HTML for one button, ~34 KB of it the shared layer.
assert.ok(button.length < 30_000, `one server-rendered lr-button is ${button.length} bytes of HTML; the shared layer must not be inlined`);

const markup = await collectResult(render(html`
  <lr-button id="brand" variant="brand" appearance="accent">Save</lr-button>
  <lr-card id="card">Card body</lr-card>
`, { elementRenderers }));

const dist = path.join(packageDir, 'dist');
async function builtSentinelStylesheets(dir, root = dir) {
  const found = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...await builtSentinelStylesheets(full, root));
    else if (entry.isFile() && entry.name.endsWith('.css')) {
      const text = await readFile(full, 'utf8');
      if (text.includes(DOCUMENT_LAYER_SENTINEL)) found.push(path.relative(root, full).split(path.sep).join('/'));
    }
  }
  return found.sort();
}
const sentinelStylesheets = await builtSentinelStylesheets(dist);
assert.deepEqual(
  sentinelStylesheets,
  ['styles/tokens-root.css', 'theme-core.css', 'theme.css'],
  'built dist/ stylesheets carrying the document-token sentinel',
);

const pages = {
  '/theme.html': `<!doctype html><html><head><link rel="stylesheet" href="/theme.css"></head><body>${markup}</body></html>`,
  '/theme-core.html': `<!doctype html><html><head><link rel="stylesheet" href="/theme-core.css"></head><body>${markup}</body></html>`,
  '/tokens-root.html': `<!doctype html><html><head><link rel="stylesheet" href="/styles/tokens-root.css"></head><body>${markup}</body></html>`,
  '/unlinked.html': `<!doctype html><html><head></head><body>${markup}</body></html>`,
  ...Object.fromEntries(sentinelStylesheets.map((rel) => [
    `/fast-path/${rel}.html`,
    `<!doctype html><html><head><link rel="stylesheet" href="/${rel}"><script type="importmap">{"imports":{"#lyra-dev-warning":"/internal/dev-warning.production.js","#lyra-dev-attributes":"/internal/dev-mode-attribute-warning.production.js"}}</script></head><body><script type="module">
      import { hasLyraTokens, lyraTokenLayerPending, primeLyraTokens } from '/internal/document-tokens.js';
      primeLyraTokens();
      window.__probe = {
        hasTokens: hasLyraTokens(document),
        pending: lyraTokenLayerPending() !== undefined,
        adoptedBeforeRootChange: document.adoptedStyleSheets.length,
      };
      document.documentElement.setAttribute('data-token-key-probe', '');
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      await new Promise((resolve) => setTimeout(resolve, 60));
      window.__probe.adoptedRules = document.adoptedStyleSheets.map((sheet) =>
        Array.from(sheet.cssRules, (rule) => rule.cssText).join('\\n'));
      window.__probe.done = true;
    </script></body></html>`,
  ])),
};
const requestedPaths = [];
const server = createServer(async (request, response) => {
  const url = new URL(request.url, 'http://localhost');
  requestedPaths.push(url.pathname);
  if (pages[url.pathname]) {
    response.writeHead(200, { 'content-type': 'text/html' }).end(pages[url.pathname]);
    return;
  }
  const file = path.normalize(path.join(dist, url.pathname));
  if (!file.startsWith(dist + path.sep)) {
    response.writeHead(403).end();
    return;
  }
  try {
    const contentType = file.endsWith('.css') ? 'text/css' : file.endsWith('.js') || file.endsWith('.mjs') ? 'text/javascript' : 'application/octet-stream';
    response.writeHead(200, { 'content-type': contentType }).end(await readFile(file));
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  const probe = () => page.evaluate(() => {
    const button = document.getElementById('brand');
    const base = button.shadowRoot?.querySelector('[part~="base"]');
    return {
      shadow: button.shadowRoot !== null,
      root: getComputedStyle(document.documentElement).getPropertyValue('--lr-color-brand').trim(),
      host: getComputedStyle(button).getPropertyValue('--lr-color-brand').trim(),
      space: getComputedStyle(button).getPropertyValue('--lr-space-m').trim(),
      background: base ? getComputedStyle(base).backgroundColor : '',
    };
  });

  // The probe reports '' when the button has no base part at all.
  const assertPaintedFill = (background) =>
    assert.ok(background && background !== 'rgba(0, 0, 0, 0)', `the brand button paints its resolved fill, not "${background}"`);
  for (const unpainted of ['', 'rgba(0, 0, 0, 0)']) assert.throws(() => assertPaintedFill(unpainted));

  const outputs = path.join(tmpdir(), 'lyra-ssr-token-paint');
  await mkdir(outputs, { recursive: true });
  const captures = [];
  for (const [file, label] of [['theme', 'theme.css'], ['theme-core', 'theme-core.css'], ['tokens-root', 'tokens-root.css']]) {
    await page.goto(`${origin}/${file}.html`);
    const linked = await probe();
    assert.equal(linked.shadow, true, 'the declarative shadow root must attach without JavaScript');
    assert.notEqual(linked.host, '', `with ${label} linked, a server-rendered host resolves the layer before hydration`);
    assert.equal(linked.host, linked.root, 'the host inherits the document layer');
    assert.notEqual(linked.space, '');
    assertPaintedFill(linked.background);
    const capture = path.join(outputs, `${file}.png`);
    await writeFile(capture, await page.screenshot({ fullPage: true }));
    captures.push(capture);
  }

  await page.goto(`${origin}/unlinked.html`);
  const unlinked = await probe();
  assert.equal(unlinked.host, '', 'without theme.css or tokens-root.css, and without JavaScript, the layer is absent (the documented requirement)');
  await context.close();

  // Every built stylesheet carrying the sentinel must satisfy the fast provider probe without
  // downloading the fallback runtime or the layer text chunk.
  const jsContext = await browser.newContext({ javaScriptEnabled: true });
  const jsPage = await jsContext.newPage();
  const pageErrors = [];
  jsPage.on('pageerror', (error) => pageErrors.push(error.message));
  for (const rel of sentinelStylesheets) {
    requestedPaths.length = 0;
    await jsPage.goto(`${origin}/fast-path/${rel}.html`);
    await jsPage.waitForFunction(() => window.__probe?.done === true);
    const result = await jsPage.evaluate(() => window.__probe);
    assert.deepEqual(pageErrors, [], `built ${rel}: unexpected page errors`);
    assert.equal(result.hasTokens, true, `built ${rel}: hasLyraTokens(document) must be true`);
    assert.equal(result.pending, false, `built ${rel}: lyraTokenLayerPending() must stay undefined`);
    assert.equal(result.adoptedBeforeRootChange, 0, `built ${rel}: must adopt no constructed layer sheet`);
    assert.equal(
      requestedPaths.some((p) => p.includes('document-tokens-fallback')),
      false,
      `built ${rel}: must not download document-tokens-fallback.js (requested: ${requestedPaths.join(', ')})`,
    );
    assert.equal(
      requestedPaths.some((p) => p.includes('document-token-css.generated')),
      false,
      `built ${rel}: must not download document-token-css.generated.js (requested: ${requestedPaths.join(', ')})`,
    );
    assert.ok(
      result.adoptedRules.some((css) => css.includes('--_lr-root-inputs') && css.includes('var(--lr-theme-')),
      `built ${rel}: root change must derive the Chromium root key directly from the linked sheet`,
    );
  }
  await jsContext.close();
  console.log(`SSR token gate passed: no layer in ${entries.length} declarative shadow roots; lr-button ${button.length} bytes; built fast-path verified for ${sentinelStylesheets.join(', ')}; JS-disabled paints captured at ${captures.join(', ')}.`);
} finally {
  await browser.close();
  server.close();
}
