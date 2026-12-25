/** Server-side Declarative Shadow DOM smoke test for `<lr-live-chat>` under `@lit-labs/ssr`. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { html } from 'lit';
import { lyraSsrElementRenderers } from '@aceshooting/lyra-ui/ssr.js';

const uiRequire = createRequire(new URL('../../lyra-ui/package.json', import.meta.url));

async function loadSsr() {
  const [{ render }, { collectResult }, { LitElementRenderer }] = await Promise.all([
    import(pathToFileURL(uiRequire.resolve('@lit-labs/ssr')).href),
    import(pathToFileURL(uiRequire.resolve('@lit-labs/ssr/lib/render-result.js')).href),
    import(pathToFileURL(uiRequire.resolve('@lit-labs/ssr/lib/lit-element-renderer.js')).href),
  ]);
  await import('../dist/live-chat.js');
  return {
    renderMarkup: async template => collectResult(render(template, {
      elementRenderers: lyraSsrElementRenderers(LitElementRenderer),
    })),
  };
}

test('SSR renders <lr-live-chat> Declarative Shadow DOM with parts, attributes, and slots', async () => {
  const { renderMarkup } = await loadSsr();
  const markup = await renderMarkup(html`
    <lr-live-chat mode="server" endpoint="/api/live" aria-label="Analytics chat" lang="fr" dir="ltr">
      <span slot="header-start">Title</span>
      <p slot="empty">Ask anything</p>
      <p slot="notice">Custom notice</p>
    </lr-live-chat>
  `);
  assert.match(markup, /<lr-live-chat\b[^>]*mode="server"/u);
  assert.match(markup, /<template shadowroot="open" shadowrootmode="open">/u);
  assert.match(markup, /<!--lit-part/u);
  assert.match(markup, /part="header"/u);
  assert.match(markup, /part="conversation"/u);
  assert.match(markup, /part="canvas"/u);
  assert.match(markup, /part="composer"/u);
  assert.match(markup, /aria-label="Analytics chat"/u);
  assert.match(markup, /slot="header-start"/u);
  assert.match(markup, /slot="empty"/u);
  assert.match(markup, /slot="notice"/u);
});

test('SSR renders <lr-live-chat> cleanly in default scripted mode and RTL direction', async () => {
  const { renderMarkup } = await loadSsr();
  const markup = await renderMarkup(html`<lr-live-chat dir="rtl" lang="ar"></lr-live-chat>`);
  assert.match(markup, /<lr-live-chat\b[^>]*dir="rtl"/u);
  assert.match(markup, /<template shadowroot="open" shadowrootmode="open">/u);
  assert.match(markup, /part="header"/u);
  assert.match(markup, /part="composer"/u);
});
