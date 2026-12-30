import { expect, fixture, html } from '@open-wc/testing';
import { sinkTexts } from '../../../../test/announcements.js';
import '../../../translations/ar/data.js';
import '../../../translations/ar/forms.js';
import '../../../translations/ar/shared.js';
import '../../lr-pagination.js';
import type { LyraPagination } from '../../lr-pagination.js';

function pageInput(el: LyraPagination): HTMLInputElement {
  return el.shadowRoot!.querySelector<HTMLInputElement>('[part~="page-input"]')!;
}

function recordRequests(el: LyraPagination): string[] {
  const seen: string[] = [];
  for (const name of ['lr-before-page-change', 'lr-page-change', 'lr-activate']) el.addEventListener(name, () => seen.push(name));
  return seen;
}

describe('lr-pagination page-jump field', () => {
  it('commits only on Enter and leaves other keys to the native field', async () => {
    const el = await fixture<LyraPagination>(html`<lr-pagination format="compact" total="95" page-size="10"></lr-pagination>`);
    const requests = recordRequests(el);
    const input = pageInput(el);
    input.value = '4';
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, composed: true, cancelable: true });
    input.dispatchEvent(tab);
    await el.updateComplete;
    expect(tab.defaultPrevented).to.equal(false);
    expect(requests).to.deep.equal([]);
    const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true });
    input.dispatchEvent(enter);
    await el.updateComplete;
    expect(enter.defaultPrevented).to.equal(true);
    expect(requests).to.deep.equal(['lr-before-page-change', 'lr-page-change', 'lr-activate']);
  });

  it('marks an emptied draft invalid only once it is committed', async () => {
    const el = await fixture<LyraPagination>(html`<lr-pagination format="compact" total="95" page-size="10"></lr-pagination>`);
    const requests = recordRequests(el);
    const input = pageInput(el);
    input.value = '';
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await el.updateComplete;
    // Clearing the field mid-edit is not yet an error...
    expect(input.getAttribute('aria-invalid')).to.equal('false');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true }));
    await el.updateComplete;
    // ...but committing a blank page is.
    expect(requests).to.deep.equal([]);
    expect(input.getAttribute('aria-invalid')).to.equal('true');
    expect(el.page).to.equal(1);
  });

  it('re-announces the same invalid draft after total changes or reconnect resets invalidDraft', async () => {
    const el = await fixture<LyraPagination>(html`<lr-pagination format="compact" total="95" page-size="10"></lr-pagination>`);
    const input = pageInput(el);
    const beforeFirst = sinkTexts('polite').length;
    input.value = '99';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true }));
    await el.updateComplete;
    expect(sinkTexts('polite').slice(beforeFirst)).to.deep.equal(['Enter a page from 1 to 10.']);

    // Changing total clears invalidDraft and resets announcedInvalidDraft.
    el.total = 50;
    await el.updateComplete;
    const beforeSecond = sinkTexts('polite').length;
    input.value = '99';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true }));
    await el.updateComplete;
    expect(sinkTexts('polite').slice(beforeSecond)).to.deep.equal(['Enter a page from 1 to 5.']);

    // Disconnecting and reconnecting also clears announcedInvalidDraft.
    const parent = el.parentNode!;
    el.remove();
    parent.append(el);
    await el.updateComplete;
    const beforeThird = sinkTexts('polite').length;
    pageInput(el).value = '99';
    pageInput(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true }));
    await el.updateComplete;
    expect(sinkTexts('polite').slice(beforeThird)).to.deep.equal(['Enter a page from 1 to 5.']);
  });

  it('skips lazy number-input scans when compact format renders the native number input', async () => {
    const origQuerySelector = ShadowRoot.prototype.querySelector;
    let lazyScans = 0;
    let targetRoot: ShadowRoot | null = null;
    ShadowRoot.prototype.querySelector = function (this: ShadowRoot, selector: string) {
      if (this === targetRoot && selector.includes(':not(:defined)')) lazyScans += 1;
      return origQuerySelector.call(this, selector);
    };
    const el = document.createElement('lr-pagination') as LyraPagination;
    el.format = 'compact';
    el.total = 50;
    el.pageSize = 10;
    try {
      document.body.append(el);
      targetRoot = el.shadowRoot;
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('input[part="page-input"]')).to.not.equal(null);
      expect(lazyScans, 'mount in English uses native input').to.equal(0);

      el.page = 2;
      await el.updateComplete;
      expect(lazyScans, 'update in English uses native input').to.equal(0);
    } finally {
      ShadowRoot.prototype.querySelector = origQuerySelector;
    }

    try {
      el.locale = 'ar-EG';
      await el.updateComplete;
      const localizedInput = el.shadowRoot!.querySelector('lr-number-input[part="page-input"]');
      expect(localizedInput).to.not.equal(null);
      expect(localizedInput!.matches(':defined')).to.equal(true);
    } finally {
      el.remove();
    }
  });
});
