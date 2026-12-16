import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { LYRA_DEFAULT_STRINGS, registerLyraLocale } from '../../../internal/localization.js';
import type { LyraSequenceStrip } from './sequence-strip.class.js';
import '../../lr-sequence-strip.js';

/** Every accessible name and text in the shadow tree, in order. */
const rendered = (el: Element): string => [...el.shadowRoot!.querySelectorAll('*')]
  .map(node => `${node.getAttribute('aria-label') ?? ''}|${node.childElementCount ? '' : node.textContent ?? ''}`).join('\n');

describe('<lr-sequence-strip> private-use locale', () => {
  it('follows a re-registered private-use catalog in its generated summary', async () => {
    registerLyraLocale('x-strip', { ...LYRA_DEFAULT_STRINGS });
    const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip locale="x-strip" with-legend
      .categories=${[{ id: 'text', color: '#4f46e5' }]} .items=${[{ id: '1', categoryId: 'text' }]}></lr-sequence-strip>`);
    await el.updateComplete;
    expect(rendered(el)).to.not.contain('ACME');
    registerLyraLocale('x-strip', { ...LYRA_DEFAULT_STRINGS, sequenceStripCategoryCount: 'ACME {label} {count}' });
    await waitUntil(() => rendered(el).includes('ACME'), 'the summary uses the new private catalog');
  });
});
