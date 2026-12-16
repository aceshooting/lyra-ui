import { expect, fixture, html, oneEvent } from '@open-wc/testing';
import { sinkTexts } from '../../../../test/announcements.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { twoFrames } from '../../../../test/frames.js';
import '../../lr-retrieval-search.js';
import type { LyraRetrievalMode, LyraRetrievalSearch } from '../../lr-retrieval-search.js';

function queryInputOf(el: LyraRetrievalSearch): HTMLElement {
  return el.shadowRoot!.querySelector<HTMLElement>('[part="query"]')!;
}

function modeOf(el: LyraRetrievalSearch): HTMLElement & { items: readonly { value: string; label: string }[] } {
  return el.shadowRoot!.querySelector('[part="mode"]') as HTMLElement & {
    items: readonly { value: string; label: string }[];
  };
}

function submitButtonOf(el: LyraRetrievalSearch): HTMLButtonElement {
  return el.shadowRoot!.querySelector<HTMLButtonElement>('[part="submit"]')!;
}

describe('lr-retrieval-search coverage backfill', () => {
  it('handles document adoption via adoptedCallback, retiring pending focus repair and rebinding announcements', async () => {
    const host = await fixture<HTMLDivElement>(html`
      <div>
        <lr-retrieval-search></lr-retrieval-search>
      </div>
    `);
    const el = host.querySelector<LyraRetrievalSearch>('lr-retrieval-search')!;
    el.scope = ['alpha', 'beta'];
    await el.updateComplete;

    const firstChip = el.shadowRoot!.querySelector<HTMLElement>('lr-chip[value="alpha"]')!;
    firstChip.focus();
    const removeBtn = firstChip.shadowRoot!.querySelector<HTMLButtonElement>('[part="remove-button"]')!;
    removeBtn.click();

    // Adopt into a secondary document before updateComplete finishes the deferred chip focus repair.
    const foreign = document.implementation.createHTMLDocument('foreign');
    foreign.adoptNode(el);
    expect(el.ownerDocument === foreign).to.equal(true);
    await el.updateComplete;

    // Re-adopt back into the main document and confirm subsequent live error announcements still work.
    document.adoptNode(el);
    host.append(el);
    await el.updateComplete;
    const before = sinkTexts('assertive').length;
    el.errorText = 'Post-adoption failure';
    await el.updateComplete;
    const after = sinkTexts('assertive');
    expect(after.length).to.be.greaterThan(before);
    expect(after.at(-1)).to.equal('Post-adoption failure');
  });

  it('ignores submit and Enter attempts while disconnected', async () => {
    const el = await fixture<LyraRetrievalSearch>(
      html`<lr-retrieval-search query="detached"></lr-retrieval-search>`
    );
    const events: string[] = [];
    el.addEventListener('lr-search', () => events.push('search'));
    el.addEventListener('lr-cancel', () => events.push('cancel'));

    el.remove();
    submitButtonOf(el).click();
    queryInputOf(el).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    );
    expect(events).to.deep.equal([]);
  });

  it('repairs focus across focused filter chip removals, clamps to the previous chip, and falls back to the query field', async () => {
    const el = await fixture<LyraRetrievalSearch>(html`<lr-retrieval-search></lr-retrieval-search>`);
    el.scope = ['docs'];
    el.filters = { kind: 'pdf', lang: 'en', year: 2026 };
    await el.updateComplete;

    // Removing the middle filter chip moves focus to the next surviving filter chip.
    const langChip = el.shadowRoot!.querySelector<HTMLElement>('lr-chip[value="lang"]')!;
    langChip.focus();
    langChip.shadowRoot!.querySelector<HTMLButtonElement>('[part="remove-button"]')!.click();
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.getAttribute('value')).to.equal('year');

    // Removing the final filter chip clamps focus to the preceding surviving chip ('kind').
    const yearChip = el.shadowRoot!.querySelector<HTMLElement>('lr-chip[value="year"]')!;
    yearChip.focus();
    yearChip.shadowRoot!.querySelector<HTMLButtonElement>('[part="remove-button"]')!.click();
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.getAttribute('value')).to.equal('kind');

    // Removing all remaining chips lands focus in the query field.
    const kindChip = el.shadowRoot!.querySelector<HTMLElement>('lr-chip[value="kind"]')!;
    kindChip.focus();
    kindChip.shadowRoot!.querySelector<HTMLButtonElement>('[part="remove-button"]')!.click();
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.getAttribute('value')).to.equal('docs');

    const docsChip = el.shadowRoot!.querySelector<HTMLElement>('lr-chip[value="docs"]')!;
    docsChip.focus();
    docsChip.shadowRoot!.querySelector<HTMLButtonElement>('[part="remove-button"]')!.click();
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('query');
  });

  it('does not steal focus after chip removal when a listener moves focus elsewhere, and honors the latest back-to-back removal', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <lr-retrieval-search></lr-retrieval-search>
        <button type="button" id="outside">Outside</button>
      </div>
    `);
    const el = wrapper.querySelector<LyraRetrievalSearch>('lr-retrieval-search')!;
    const outside = wrapper.querySelector<HTMLButtonElement>('#outside')!;
    el.filters = { a: '1', b: '2', c: '3' };
    await el.updateComplete;

    el.addEventListener('lr-filters-change', () => outside.focus(), { once: true });
    const chipA = el.shadowRoot!.querySelector<HTMLElement>('lr-chip[value="a"]')!;
    await focusByKeyboard(chipA);
    chipA.shadowRoot!.querySelector<HTMLButtonElement>('[part="remove-button"]')!.click();
    await el.updateComplete;
    expect(document.activeElement?.id).to.equal('outside');

    // Back-to-back removals before updateComplete invalidate the earlier focus-repair generation.
    const chipB = el.shadowRoot!.querySelector<HTMLElement>('lr-chip[value="b"]')!;
    const chipC = el.shadowRoot!.querySelector<HTMLElement>('lr-chip[value="c"]')!;
    chipB.focus();
    chipB.shadowRoot!.querySelector<HTMLButtonElement>('[part="remove-button"]')!.click();
    chipC.focus();
    chipC.shadowRoot!.querySelector<HTMLButtonElement>('[part="remove-button"]')!.click();
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('query');
  });

  it('normalizes invalid mode attributes and properties and skips no-op mode assignments', async () => {
    const el = await fixture<LyraRetrievalSearch>(
      html`<lr-retrieval-search mode="unsupported"></lr-retrieval-search>`
    );
    expect(el.mode).to.equal('hybrid');

    // Assigning the already-active mode is a no-op.
    el.mode = 'hybrid';
    expect(el.isUpdatePending).to.equal(false);

    el.mode = 'vector';
    await el.updateComplete;
    expect(el.mode).to.equal('vector');

    el.mode = 'not-a-mode' as LyraRetrievalMode;
    await el.updateComplete;
    expect(el.mode).to.equal('hybrid');
  });

  it('handles announce idle mount, pre-paint disconnect cancellation, pre-paint live retirement, and error-to-empty transition', async () => {
    // Idle announce search presents neither error nor empty and emits no announcement.
    const idle = await fixture<LyraRetrievalSearch>(
      html`<lr-retrieval-search announce></lr-retrieval-search>`
    );
    const assertiveBefore = sinkTexts('assertive').length;
    const politeBefore = sinkTexts('polite').length;
    await twoFrames();
    await idle.updateComplete;
    expect(sinkTexts('assertive').length).to.equal(assertiveBefore);
    expect(sinkTexts('polite').length).to.equal(politeBefore);

    // Disconnecting before the deferred first-paint announcement cancels it.
    const container = await fixture<HTMLDivElement>(html`<div></div>`);
    const canceled = document.createElement('lr-retrieval-search') as LyraRetrievalSearch;
    canceled.announce = true;
    canceled.errorText = 'Should never announce after disconnect';
    container.append(canceled);
    await canceled.updateComplete;
    canceled.remove();
    await twoFrames();
    expect(sinkTexts('assertive')).to.not.include('Should never announce after disconnect');

    // A live error landing before the first-paint frame retires the deferred mount announcement so it announces once.
    const retired = document.createElement('lr-retrieval-search') as LyraRetrievalSearch;
    retired.announce = true;
    retired.errorText = 'Initial mount error';
    container.append(retired);
    await retired.updateComplete;
    retired.errorText = 'Updated error before paint';
    await retired.updateComplete;
    await twoFrames();
    const assertiveAfter = sinkTexts('assertive');
    expect(assertiveAfter.filter((text) => text === 'Updated error before paint')).to.have.lengthOf(1);
    expect(assertiveAfter).to.not.include('Initial mount error');

    // Clearing errorText while empty is already true transitions emptyPresented to true and announces noMatches.
    retired.empty = true;
    await retired.updateComplete;
    const politeBeforeClear = sinkTexts('polite').length;
    retired.errorText = '';
    await retired.updateComplete;
    const politeAfterClear = sinkTexts('polite');
    expect(politeAfterClear.length).to.be.greaterThan(politeBeforeClear);
    expect(politeAfterClear.at(-1)).to.equal('No matches');
  });

  it('memoizes mode selector items across unrelated updates and rebuilds them when strings change', async () => {
    const el = await fixture<LyraRetrievalSearch>(html`<lr-retrieval-search></lr-retrieval-search>`);
    const firstItems = modeOf(el).items;

    el.query = 'battery thermal runaway';
    await el.updateComplete;
    expect(modeOf(el).items === firstItems).to.equal(true);

    el.strings = {
      retrievalModeVector: 'Semantic',
      retrievalModeKeyword: 'Exact',
      retrievalModeHybrid: 'Combined',
    };
    await el.updateComplete;
    const updatedItems = modeOf(el).items;
    expect(updatedItems === firstItems).to.equal(false);
    expect(updatedItems.map((item) => item.label)).to.deep.equal(['Semantic', 'Exact', 'Combined']);
  });

  it('ignores non-Enter keys in the query field and honors JS accessibleLabel overrides', async () => {
    const el = await fixture<LyraRetrievalSearch>(html`<lr-retrieval-search></lr-retrieval-search>`);
    let searches = 0;
    el.addEventListener('lr-search', () => searches++);

    const escapeEvent = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    queryInputOf(el).dispatchEvent(escapeEvent);
    expect(escapeEvent.defaultPrevented).to.equal(false);
    expect(searches).to.equal(0);

    el.accessibleLabel = 'JS search label';
    await el.updateComplete;
    // A JS-only label never reaches the host attribute, so it names the shadow landmark.
    expect(el.shadowRoot!.querySelector('[part="base"]')?.getAttribute('aria-label')).to.equal('JS search label');
    expect(el.shadowRoot!.querySelector('[part="base"]')?.getAttribute('role')).to.equal('search');

    el.accessibleLabel = '';
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="base"]')?.getAttribute('aria-label')).to.equal('');
    expect(el.shadowRoot!.querySelector('[part="base"]')?.getAttribute('role')).to.equal('search');

    // Submitting with Enter emits lr-search once.
    const pending = oneEvent(el, 'lr-search');
    queryInputOf(el).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    );
    await pending;
    expect(searches).to.equal(1);
  });
});
