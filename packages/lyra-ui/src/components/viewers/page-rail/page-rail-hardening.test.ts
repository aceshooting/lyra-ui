import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-page-rail.js';
import type { LyraPageRail } from '../../lr-page-rail.js';
import type { LyraVirtualList } from '../../lr-virtual-list.js';
import type { LyraHighlight } from '../../../internal/document-anchors.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

function key(el: LyraPageRail, init: KeyboardEventInit): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { bubbles: true, composed: true, cancelable: true, ...init });
  el.shadowRoot!.querySelector('[part="base"]')!.dispatchEvent(event);
  return event;
}

function rows(el: LyraPageRail): HTMLElement[] {
  const list = el.shadowRoot!.querySelector<LyraVirtualList>('lr-virtual-list');
  return [...(list?.shadowRoot?.querySelectorAll<HTMLElement>('[part~="page"]') ?? [])];
}

function focusedRowIndex(el: LyraPageRail): number {
  const list = el.shadowRoot!.querySelector<LyraVirtualList>('lr-virtual-list')!;
  const active = list.shadowRoot!.activeElement;
  return Number(active?.closest('[data-row-index]')?.getAttribute('data-row-index') ?? -1);
}

function heatPages(el: LyraPageRail): number[] {
  return rows(el)
    .filter((row) => row.querySelector('[part~="heat-dot"]') !== null)
    .map((row) => Number(row.closest('[data-row-index]')?.getAttribute('data-row-index')) + 1);
}

describe('lr-page-rail hardening', () => {
  it('reads highlight pages only from own valid data fields', async () => {
    const throwing = { kind: 'page', get page(): number { throw new Error('hostile page'); } };
    const inherited = Object.create({ page: 2 }, { kind: { value: 'page', enumerable: true } }) as { kind: 'page'; page: number };
    const highlights = [
      { id: 'throwing', anchor: throwing },
      { id: 'inherited', anchor: inherited },
      { id: 'fractional', anchor: { kind: 'page', page: 1.5 } },
      { id: 'valid', anchor: { kind: 'page', page: 3 } },
    ] as unknown as LyraHighlight[];
    const el = await fixture<LyraPageRail>(html`<lr-page-rail page-count="4"></lr-page-rail>`);
    el.highlights = highlights;
    await el.updateComplete;
    await waitUntil(() => rows(el).length === 4);
    expect(heatPages(el)).to.deep.equal([3]);
  });

  it('moves by a viewport of rows with PageDown and PageUp', async () => {
    const el = await fixture<LyraPageRail>(html`<lr-page-rail page-count="60" style="--lr-page-rail-height: 20rem"></lr-page-rail>`);
    await waitUntil(() => rows(el).length > 2);
    await focusByKeyboard(rows(el)[0]!);
    const down = key(el, { key: 'PageDown' });
    expect(down.defaultPrevented).to.equal(true);
    await waitUntil(() => focusedRowIndex(el) > 1, 'PageDown did not move more than one row');
    const stepped = focusedRowIndex(el);
    const up = key(el, { key: 'PageUp' });
    expect(up.defaultPrevented).to.equal(true);
    await waitUntil(() => focusedRowIndex(el) === 0, 'PageUp did not return to the first row');
    key(el, { key: 'End' });
    await waitUntil(() => focusedRowIndex(el) === 59);
    key(el, { key: 'PageDown' });
    await el.updateComplete;
    expect(focusedRowIndex(el)).to.equal(59);
    expect(stepped).to.be.below(60);
    const modified = key(el, { key: 'PageUp', shiftKey: true });
    expect(modified.defaultPrevented).to.equal(false);
  });

  it('ignores keys while an ancestor across a shadow boundary is inert', async () => {
    const outer = await fixture<HTMLDivElement>(html`<div></div>`);
    const root = outer.attachShadow({ mode: 'open' });
    const el = document.createElement('lr-page-rail') as LyraPageRail;
    el.pageCount = 9;
    el.page = 4;
    root.append(el);
    await el.updateComplete;
    await waitUntil(() => rows(el).length === 9);
    let selections = 0;
    el.addEventListener('lr-page-select', () => selections++);
    outer.setAttribute('inert', '');
    key(el, { key: '7' });
    expect(el.page).to.equal(4);
    expect(selections).to.equal(0);
    outer.removeAttribute('inert');
    key(el, { key: '7' });
    expect(el.page).to.equal(7);
  });
});
