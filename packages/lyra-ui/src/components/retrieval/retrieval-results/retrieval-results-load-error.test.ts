import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sinkTexts } from '../../../../test/announcements.js';
import { captureDevWarnings } from '../../../../test/expected-dev-warnings.js';
import '../../lr-retrieval-results.js';
import '../../lr-virtual-list.js';
import { defineLazyChildren } from '../../../internal/lazy-children.js';
import { createScopedRegistry, supportsScopedRegistries, type LyraScopedElementConstructor } from '../../../utilities/scoped-registry.js';
import type { LyraRetrievalResults } from './retrieval-results.class.js';

const chunks = ['a', 'b'].map(id => ({ id, text: `Text ${id}`, score: 0.5, source: { id: 's', name: 'Source' } }));
const notice = (el: Element) => el.shadowRoot!.querySelector('[part="load-error"]')?.textContent;

// Its own file: the checkbox registers once per page and must be missing at first.
it('says that the row checkboxes of the virtual list could not be loaded, until they are', async () => {
  let online = false;
  defineLazyChildren('retrieval-results', {
    checkbox: () => online ? import('../../lr-checkbox.js') : Promise.reject(new Error('offline')),
  });
  await captureDevWarnings(async () => {
    const el = await fixture<LyraRetrievalResults>(html`<lr-retrieval-results virtualize-at="1" .chunks=${chunks}></lr-retrieval-results>`);
    await waitUntil(() => notice(el) !== undefined, 'the notice');
    await waitUntil(() => sinkTexts('assertive').includes(notice(el)!), 'the announcement');
    online = true;
    el.requestUpdate();
    // The first settles the load, the second the update that takes the notice away.
    await el.updateComplete;
    await el.updateComplete;
    expect(notice(el)).to.equal(undefined);
    expect(el.shadowRoot!.querySelector('lr-virtual-list')!.shadowRoot!.querySelector('lr-checkbox')!.matches(':defined')).to.equal(true);
  });
});

it('says so in a scoped registry without the checkbox, although the page has it', async function () {
  if (!supportsScopedRegistries()) this.skip();
  await import('../../lr-checkbox.js');
  const names = ['lr-retrieval-results', 'lr-chunk-inspector', 'lr-virtual-list'];
  const scope = createScopedRegistry(Object.fromEntries(names.map(name => [name, customElements.get(name) as LyraScopedElementConstructor])));
  const host = await fixture<HTMLElement>(html`<div></div>`);
  // The scope reports the missing class on its own, as an error.
  const report = console.error;
  console.error = () => {};
  try {
    const el = scope.createElement('lr-retrieval-results') as unknown as LyraRetrievalResults;
    el.virtualizeAt = 1;
    el.chunks = chunks;
    scope.attachShadow(host).append(el);
    await waitUntil(() => notice(el) !== undefined, 'the notice');
    await new Promise(resolve => setTimeout(resolve));
  } finally {
    host.remove();
    console.error = report;
  }
});
