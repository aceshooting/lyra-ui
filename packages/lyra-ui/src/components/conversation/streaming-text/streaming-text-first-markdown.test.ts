import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { oncePerPage } from '../../../../test/once-per-page.js';
import { defineLazyChildren } from '../../../internal/lazy-children.js';
import '../../lr-streaming-text.js';
import '../../lr-streaming-text-core.js';

const plain = (el: Element): number => el.shadowRoot!.querySelectorAll('.plain').length;

/** Enough for one Lit update, and too short for a module request. */
const microtasks = async (): Promise<void> => {
  for (let turn = 0; turn < 20; turn += 1) await Promise.resolve();
};

// Nothing in this file registers a Markdown element before its test does.
it('shows the first streamed answer once from the moment the Markdown element is defined', async function () {
  oncePerPage(this);
  let load!: () => void;
  const requested = new Promise<void>((resolve) => { load = resolve; });
  defineLazyChildren('streaming-text', { markdown: () => requested.then(() => import('../../lr-markdown.js')) });
  const el = document.createElement('lr-streaming-text');
  Object.assign(el, { contentMode: 'markdown', streaming: true, content: 'A **bold** answer' });
  (await fixture<HTMLDivElement>(html`<div></div>`)).append(el);
  await waitUntil(() => plain(el) === 1, 'the source text shows while the element loads');
  expect(customElements.get('lr-markdown') === undefined).to.equal(true);

  const defined = customElements.whenDefined('lr-markdown');
  load();
  await defined;
  await microtasks();
  expect(plain(el)).to.equal(0);
  expect(el.shadowRoot!.querySelector('lr-markdown')!.shadowRoot!.textContent).to.include('bold');
});

it('drops the source text when the page itself registers the Markdown element later', async function () {
  oncePerPage(this);
  defineLazyChildren('streaming-text-core', {});
  const el = document.createElement('lr-streaming-text-core');
  Object.assign(el, { contentMode: 'markdown', content: 'A **bold** answer' });
  (await fixture<HTMLDivElement>(html`<div></div>`)).append(el);
  await waitUntil(() => plain(el) === 1, 'the source text shows without the element');
  await import('../../lr-markdown-core.js');
  await microtasks();
  expect(plain(el)).to.equal(0);
  await waitUntil(() => el.shadowRoot!.querySelector('lr-markdown-core')?.shadowRoot?.querySelector('strong'), 'Markdown renders');
});
