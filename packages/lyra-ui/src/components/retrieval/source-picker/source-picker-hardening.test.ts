import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { sinkTexts } from '../../../../test/announcements.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { collectionTruncationWarningKey } from '../../../internal/collection-snapshot.js';
import '../../lr-source-picker.js';
import type { LyraSourceEntry, LyraSourcePicker } from '../../lr-source-picker.js';

const sources: LyraSourceEntry[] = [
  { id: 'a', label: 'Alpha' },
  { id: 'b', label: 'Beta' },
];

const LIMIT = 'Some sources are not shown because the list is too large or contains invalid entries.';

/** One root folder whose child array exceeds the 10,000-entry public collection snapshot ceiling. */
const oversizedFolder = (): LyraSourceEntry[] => [{
  id: 'big',
  label: 'Big folder',
  children: Array.from({ length: 10_001 }, (_, index) => ({ id: `s${index}`, label: `Source ${index}` })),
}];

expectDevWarning(collectionTruncationWarningKey('lr-source-picker', 'sources'));

describe('lr-source-picker hardening', () => {
  it('keeps the composed search and select-all control events inside the picker', async () => {
    const el = await fixture<LyraSourcePicker>(html`<lr-source-picker .sources=${sources}></lr-source-picker>`);
    const leaked: string[] = [];
    for (const type of ['lr-change-request', 'focus', 'blur', 'lr-invalid']) {
      el.addEventListener(type, (event) => { if (event.bubbles) leaked.push(type); });
    }
    let vetoes = 0;
    const veto = (event: Event): void => { vetoes++; event.preventDefault(); };
    document.addEventListener('lr-change-request', veto);
    try {
      const search = el.shadowRoot!.querySelector<HTMLElement & { updateComplete: Promise<unknown> }>('[part="search"]')!;
      await search.updateComplete;
      await focusByKeyboard(search.shadowRoot!.querySelector('input')!);
      await sendKeys({ type: 'Al' });
      await sendKeys({ press: 'Enter' });
      const selectAll = el.shadowRoot!.querySelector<HTMLElement & { updateComplete: Promise<unknown> }>('[part="select-all-control"]')!;
      await selectAll.updateComplete;
      await focusByKeyboard(selectAll.shadowRoot!.querySelector<HTMLElement>('[role="checkbox"]')!);
      await el.updateComplete;
      expect(leaked).to.deep.equal([]);
      expect(vetoes).to.equal(0);
      expect(el.shadowRoot!.querySelectorAll('[part~="item"]').length).to.equal(1);
    } finally {
      document.removeEventListener('lr-change-request', veto);
    }
  });

  it('reports an over-limit nested folder dropped by the snapshot as a limit, not as no data', async () => {
    const el = await fixture<LyraSourcePicker>(html`<lr-source-picker .sources=${oversizedFolder()}></lr-source-picker>`);
    expect(el.shadowRoot!.querySelector('[part="limit"]')?.textContent).to.equal(LIMIT);
    expect(el.shadowRoot!.querySelectorAll('[part="empty"]').length).to.equal(0);
    expect(el.shadowRoot!.querySelectorAll('[part="error"]').length).to.equal(0);
  });

  it('announces a snapshot limit reached after mount and clears it for a fitting list', async () => {
    const el = await fixture<LyraSourcePicker>(html`<lr-source-picker .sources=${sources}></lr-source-picker>`);
    el.sources = oversizedFolder();
    await el.updateComplete;
    await waitUntil(() => sinkTexts().includes(LIMIT), 'limit announced');
    el.sources = sources;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="limit"]').length).to.equal(0);
    expect(el.shadowRoot!.querySelectorAll('[part~="item"]').length).to.equal(2);
  });
});
