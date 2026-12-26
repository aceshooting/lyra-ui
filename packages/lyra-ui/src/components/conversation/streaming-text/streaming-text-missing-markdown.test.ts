import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { captureDevWarnings } from '../../../../test/expected-dev-warnings.js';
import { oncePerPage } from '../../../../test/once-per-page.js';
import { defineLazyChildren } from '../../../internal/lazy-children.js';
import '../../lr-streaming-text.js';
import type { LyraStreamingText } from '../../lr-streaming-text.js';

const plain = (el: Element): string[] =>
  [...el.shadowRoot!.querySelectorAll('.plain')].map((node) => node.textContent!);

// Nothing in this file registers `lr-markdown` before the loader is allowed to.
it('shows the source text while the Markdown element cannot load, and replaces it once it can', async function () {
  oncePerPage(this);
  let attempts = 0;
  let online = false;
  defineLazyChildren('streaming-text', {
    markdown: () => {
      attempts += 1;
      return online ? import('../../lr-markdown.js') : Promise.reject(new Error('offline'));
    },
  });
  expect(customElements.get('lr-markdown') === undefined).to.equal(true);
  let el!: LyraStreamingText;
  let settled = 0;
  await captureDevWarnings(async () => {
    el = await fixture<LyraStreamingText>(html`<lr-streaming-text content-mode="markdown" content="A **bold** answer"></lr-streaming-text>`);
    await el.updateComplete;
    expect(plain(el)).to.deep.equal(['A **bold** answer']);
    expect(attempts, 'one failure is retried once without another update').to.be.at.most(2);
    el.addEventListener('lr-content-settled', () => { settled += 1; });
    el.content = 'A **bold** answer, finished';
    await waitUntil(() => plain(el)[0] === 'A **bold** answer, finished', 'the text follows the content');
    await el.updateComplete;
    expect(settled).to.equal(1);
  });

  online = true;
  el.content = 'A **bold** end';
  await waitUntil(() => el.shadowRoot!.querySelector('lr-markdown')?.shadowRoot?.querySelector('strong'), 'Markdown renders');
  await el.updateComplete;
  expect(plain(el)).to.deep.equal([]);
});
