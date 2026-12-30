import { expect, fixture, html, oneEvent } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-retrieval-search.js';
import type { LyraRetrievalSearch } from './retrieval-search.class.js';
import type { RetrievalQuery } from '../../../ai/types.js';

const queryInputOf = (el: LyraRetrievalSearch) => el.shadowRoot!.querySelector<HTMLElement>('[part="query"]')!;
const nativeInputOf = (el: LyraRetrievalSearch) => queryInputOf(el).shadowRoot!.querySelector<HTMLInputElement>('input')!;
const enter = () => new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });

describe('retrieval-search hardening', () => {
  it('ignores stale chip removals before controlled replacements render', async () => {
    const el = await fixture<LyraRetrievalSearch>(html`<lr-retrieval-search
      .filters=${{ kind: 'pdf' }} .scope=${['old']}></lr-retrieval-search>`);
    const remove = (value: string) => el.shadowRoot!.querySelector(`lr-chip[value="${value}"]`)!
      .shadowRoot!.querySelector<HTMLButtonElement>('[part="remove-button"]')!.click();
    let changes = 0;
    el.addEventListener('lr-filters-change', () => changes++);
    el.filters = { kind: 'audio' };
    el.scope = ['new'];
    remove('kind');
    remove('old');
    await el.updateComplete;
    expect(el.filters).to.deep.equal({ kind: 'audio' });
    expect(el.scope).to.deep.equal(['new']);
    expect(changes).to.equal(0);
    remove('kind');
    remove('new');
    await el.updateComplete;
    expect(changes).to.equal(2);
    expect(el.shadowRoot!.querySelectorAll('lr-chip').length).to.equal(0);
  });

  it('reads a removed query as empty text in lr-search', async () => {
    const el = await fixture<LyraRetrievalSearch>(html`<lr-retrieval-search query="inverter"></lr-retrieval-search>`);
    el.removeAttribute('query');
    await el.updateComplete;
    expect(el.query).to.equal('');
    const listener = oneEvent(el, 'lr-search');
    queryInputOf(el).dispatchEvent(enter());
    const event = await listener;
    expect((event.detail as RetrievalQuery).text).to.equal('');
  });

  it('reads a removed error-text as no error', async () => {
    const el = await fixture<LyraRetrievalSearch>(html`<lr-retrieval-search error-text="Broken"></lr-retrieval-search>`);
    el.removeAttribute('error-text');
    await el.updateComplete;
    expect(el.errorText).to.equal('');
    expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
  });

  it('keeps the field change request internal so an ancestor cannot veto typing', async () => {
    const el = await fixture<LyraRetrievalSearch>(html`<lr-retrieval-search></lr-retrieval-search>`);
    const leaked: string[] = [];
    const veto = (event: Event) => { leaked.push(event.type); event.preventDefault(); };
    for (const type of ['lr-change-request', 'lr-input-settled', 'lr-invalid']) el.addEventListener(type, veto);
    await focusByKeyboard(nativeInputOf(el));
    await sendKeys({ type: 'ab' });
    await el.updateComplete;
    const searched = oneEvent(el, 'lr-search');
    // Enter commits the field (its cancelable change request) and submits the query.
    await sendKeys({ press: 'Enter' });
    expect((await searched).detail.text).to.equal('ab');
    await el.updateComplete;
    expect(el.query).to.equal('ab');
    expect(nativeInputOf(el).value).to.equal('ab');
    expect(leaked).to.deep.equal([]);
  });

  it('names the filters group once, on the element that owns the role', async () => {
    const el = await fixture<LyraRetrievalSearch>(html`<lr-retrieval-search></lr-retrieval-search>`);
    el.scope = ['engineering-docs'];
    await el.updateComplete;
    const filters = el.shadowRoot!.querySelector<HTMLElement & { updateComplete: Promise<boolean> }>('[part="filters"]')!;
    await filters.updateComplete;
    expect(filters.getAttribute('role')).to.equal(null);
    expect(filters.getAttribute('aria-label')).to.equal(null);
    const groups = filters.shadowRoot!.querySelectorAll('[role="group"]');
    expect(groups.length).to.equal(1);
    expect(groups[0]!.getAttribute('aria-label')).to.equal('Active filters');
  });
});
