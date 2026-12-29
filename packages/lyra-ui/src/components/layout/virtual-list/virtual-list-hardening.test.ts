import { twoFrames as nextFrame } from '../../../../test/frames.js';
import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import { deepActiveElementIn } from '../../../internal/active-element.js';
import '../../lr-virtual-list.js';
import type { LyraVirtualList, LyraVirtualListGroup, LyraVirtualListIndexedSource } from '../../lr-virtual-list.js';

const numberKey = (item: unknown): number => item as number;
const stringKey = (item: unknown): string => item as string;
const rowButton = (item: unknown) => html`<button type="button" data-item=${String(item)}>row ${item}</button>`;

async function mountList(items: readonly unknown[] = []): Promise<LyraVirtualList> {
  const el = await fixture<LyraVirtualList>(html`<lr-virtual-list style="--lr-virtual-list-height: 200px"
    row-height="40" .items=${items} .renderItem=${(item: unknown) => html`<span>${String(item)}</span>`}></lr-virtual-list>`);
  await el.updateComplete;
  return el;
}

const rowKeys = (el: LyraVirtualList): (string | null)[] =>
  [...el.shadowRoot!.querySelectorAll('[part="row"]')].map((row) => row.getAttribute('data-row-key'));

describe('virtual-list hardening: malformed collections', () => {
  it('treats null and non-array items as an empty list', async () => {
    const el = await mountList([1, 2, 3]);
    for (const value of [null, undefined, 'abc', 42]) {
      expect(() => { (el as unknown as { items: unknown }).items = value; }).not.to.throw();
      await el.updateComplete;
      expect(el.shadowRoot!.querySelectorAll('[part="row"]').length, String(value)).to.equal(0);
    }
    el.items = [7];
    await el.updateComplete;
    expect(rowKeys(el)).to.deep.equal(['number:0']);
  });

  it('treats a revoked proxy or a source without a callable itemAt as empty', async () => {
    const el = await mountList([1, 2, 3]);
    const { proxy, revoke } = Proxy.revocable({ count: 3, itemAt: (index: number) => index }, {});
    revoke();
    (el as unknown as { source: unknown }).source = proxy;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="row"]').length).to.equal(0);
    (el as unknown as { source: unknown }).source = { count: 3 };
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="row"]').length).to.equal(0);
    const hostile = {
      get count(): number { throw new Error('hostile count'); },
      itemAt: (index: number) => index,
    };
    (el as unknown as { source: unknown }).source = hostile;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="row"]').length).to.equal(0);
  });

  it('ignores non-callable keyAt and indexOfKey members of an indexed source', async () => {
    const el = await mountList();
    el.activeItemId = 'b';
    el.source = {
      count: 2,
      itemAt: (index: number) => `item-${index}`,
      keyAt: 'not a function',
      indexOfKey: 5,
    } as unknown as LyraVirtualListIndexedSource;
    await el.updateComplete;
    expect(rowKeys(el)).to.deep.equal(['number:0', 'number:1']);
  });

  it('compares groups safely when an entry is null or a hole', async () => {
    const el = await mountList([1, 2, 3]);
    el.groups = [{ key: 'a', startIndex: 0 }];
    await el.updateComplete;
    // eslint-disable-next-line no-sparse-arrays
    for (const next of [[null], [,], [{ key: 'a', startIndex: 0 }]] as unknown as LyraVirtualListGroup[][]) {
      expect(() => { el.groups = next; }).not.to.throw();
      await el.updateComplete;
    }
    expect(el.shadowRoot!.querySelectorAll('[part="group"]').length).to.equal(1);
  });
});

describe('virtual-list hardening: sparse sequences', () => {
  /** An accessor entry is never read; the owned snapshot records a hole in its place. */
  const withAccessorAt0 = (values: string[]): string[] => {
    const array = [...values];
    Object.defineProperty(array, 0, { get: () => 'accessor', enumerable: true, configurable: true });
    return array;
  };

  it('re-derives the key of a row that fills a hole in an otherwise equal sequence', async () => {
    const el = await fixture<LyraVirtualList>(html`<lr-virtual-list style="--lr-virtual-list-height: 200px"
      row-height="40" .keyFunction=${stringKey} .items=${withAccessorAt0(['x', 'b'])}
      .renderItem=${(item: unknown) => html`<span>${String(item)}</span>`}></lr-virtual-list>`);
    await el.updateComplete;
    expect(rowKeys(el)).to.deep.equal(['number:0', 'string:b']);
    el.items = ['a', 'b'];
    await el.updateComplete;
    expect(rowKeys(el)).to.deep.equal(['string:a', 'string:b']);
  });

  it('re-derives a filled hole when the sequence also grows', async () => {
    const el = await fixture<LyraVirtualList>(html`<lr-virtual-list style="--lr-virtual-list-height: 200px"
      row-height="40" .keyFunction=${stringKey} .items=${withAccessorAt0(['x', 'b'])}
      .renderItem=${(item: unknown) => html`<span>${String(item)}</span>`}></lr-virtual-list>`);
    await el.updateComplete;
    el.items = ['a', 'b', 'c'];
    await el.updateComplete;
    expect(rowKeys(el)).to.deep.equal(['string:a', 'string:b', 'string:c']);
  });
});

describe('virtual-list hardening: focused row across index shifts', () => {
  const items = Array.from({ length: 200 }, (_, index) => index);

  async function focusedList(): Promise<{ el: LyraVirtualList; button: HTMLButtonElement }> {
    const el = await fixture<LyraVirtualList>(html`<lr-virtual-list style="--lr-virtual-list-height: 200px"
      row-height="40" overscan="2" .items=${items} .keyFunction=${numberKey} .renderItem=${rowButton}></lr-virtual-list>`);
    await nextFrame();
    const button = el.shadowRoot!.querySelector<HTMLButtonElement>('button[data-item="1"]')!;
    await focusByKeyboard(button);
    return { el, button };
  }

  it('keeps a focused row inside the window focused when inserts push it out of the window', async () => {
    const { el, button } = await focusedList();
    el.items = [...Array.from({ length: 100 }, (_, index) => 1000 + index), ...items];
    await el.updateComplete;
    await nextFrame();
    expect([button.isConnected, deepActiveElementIn(document) === button]).to.deep.equal([true, true]);
    expect(button.closest('[part="row"]')!.getAttribute('data-row-index')).to.equal('101');
  });

  it('keeps a pinned focused row focused when a prepend shifts its index', async () => {
    const { el, button } = await focusedList();
    el.scrollToIndex(150, { align: 'start', behavior: 'instant' });
    await waitUntil(() => el.shadowRoot!.querySelector('button[data-item="150"]') !== null, 'row 150 renders');
    await el.updateComplete;
    expect(button.isConnected, 'the focused row is pinned').to.equal(true);
    el.items = [-3, -2, -1, ...items];
    await el.updateComplete;
    await nextFrame();
    expect([button.isConnected, deepActiveElementIn(document) === button]).to.deep.equal([true, true]);
    expect(button.closest('[part="row"]')!.getAttribute('data-row-index')).to.equal('4');
  });

  it('releases a focused row whose item was deleted', async () => {
    const { el, button } = await focusedList();
    el.items = items.filter((item) => item !== 1);
    await el.updateComplete;
    await nextFrame();
    expect(button.isConnected).to.equal(false);
  });
});

describe('virtual-list hardening: viewport metrics', () => {
  it('reports the scrollport client height, not its border box, after a resize observation', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <style>.bordered::part(base) { border: 10px solid black; }</style>
      <lr-virtual-list class="bordered" style="--lr-virtual-list-height: 200px" row-height="40"
        .items=${Array.from({ length: 200 }, (_, index) => index)}
        .renderItem=${(item: unknown) => html`<span>${String(item)}</span>`}></lr-virtual-list>
    </div>`);
    const el = wrapper.querySelector<LyraVirtualList>('lr-virtual-list')!;
    await nextFrame();
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    const scrolled = oneEvent(el, 'lr-virtual-scroll');
    base.scrollTop = 400;
    const event = await scrolled;
    expect(event.detail.viewportHeight).to.equal(base.clientHeight);
  });

  it('reads external scroll geometry once per coalesced frame', async () => {
    const scroller = await fixture<HTMLElement>(html`<div style="block-size: 200px; overflow: auto">
      <lr-virtual-list row-height="40" .items=${Array.from({ length: 200 }, (_, index) => index)}
        .renderItem=${(item: unknown) => html`<span>${String(item)}</span>`}></lr-virtual-list>
    </div>`);
    const el = scroller.querySelector<LyraVirtualList>('lr-virtual-list')!;
    el.scrollElement = scroller;
    await el.updateComplete;
    await nextFrame();
    const probe = (el as unknown as { scrollGeometry: { readScrollMetrics: () => unknown } }).scrollGeometry;
    const original = probe.readScrollMetrics;
    let reads = 0;
    probe.readScrollMetrics = function (this: unknown) {
      reads += 1;
      return original.call(this);
    };
    try {
      const scrolled = oneEvent(el, 'lr-virtual-scroll');
      scroller.scrollTop = 400;
      await scrolled;
      expect(reads).to.equal(1);
    } finally {
      delete (probe as { readScrollMetrics?: unknown }).readScrollMetrics;
    }
  });
});

describe('virtual-list hardening: property canonicalization', () => {
  it('reads back listitem after item-role is removed or set to an unsupported value', async () => {
    const el = await fixture<LyraVirtualList>(html`<lr-virtual-list item-role="row"></lr-virtual-list>`);
    el.removeAttribute('item-role');
    await el.updateComplete;
    expect(el.itemRole).to.equal('listitem');
    el.itemRole = 'cell' as LyraVirtualList['itemRole'];
    await el.updateComplete;
    expect(el.itemRole).to.equal('listitem');
    el.setAttribute('item-role', 'bogus');
    await el.updateComplete;
    expect(el.itemRole).to.equal('listitem');
    el.itemRole = 'row';
    await el.updateComplete;
    expect([el.itemRole, el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('role')]).to.deep.equal(['row', 'rowgroup']);
  });

  it('canonicalizes rowHeight property writes', async () => {
    const el = await fixture<LyraVirtualList>(html`<lr-virtual-list></lr-virtual-list>`);
    for (const value of [-5, 0, Number.NaN, Number.POSITIVE_INFINITY, 'bogus']) {
      (el as unknown as { rowHeight: unknown }).rowHeight = value;
      expect(el.rowHeight, String(value)).to.equal('auto');
    }
    (el as unknown as { rowHeight: unknown }).rowHeight = '30';
    expect(el.rowHeight).to.equal(30);
    el.rowHeight = 24;
    expect(el.rowHeight).to.equal(24);
  });
});

describe('virtual-list hardening: template whitespace', () => {
  it('renders no template whitespace under an inherited preserving white-space', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div style="white-space: pre-wrap"
      ><lr-virtual-list style="--lr-virtual-list-height: 200px" row-height="40"
        .items=${Array.from({ length: 20 }, (_, index) => index)}
        .groups=${[{ key: 'first', label: 'First', startIndex: 0 }, { key: 'second', label: 'Second', startIndex: 3 }]}
        .renderStickyGroup=${(group: LyraVirtualListGroup) => html`<span>${group.label}</span>`}
        .renderItem=${(item: unknown) => html`<span>${String(item)}</span>`}></lr-virtual-list
    ></div>`);
    const el = wrapper.querySelector<LyraVirtualList>('lr-virtual-list')!;
    await nextFrame();
    await el.updateComplete;
    expect(renderedTemplateWhitespace(wrapper)).to.deep.equal([]);
  });
});

describe('the active row of an indexed source', () => {
  const make = async (activeItemId: string, keyAt: (index: number) => string | number) => {
    const source = {
      count: 200, itemAt: (index: number) => index, keyAt, indexOfKey: (key: string | number) => (key === 'r120' ? 3 : -1),
    };
    const list = await fixture<LyraVirtualList>(html`<lr-virtual-list row-height="40" .source=${source} active-item-id=${activeItemId}
      style="--lr-virtual-list-height:200px" .renderItem=${(item: unknown) => html`${item}`}></lr-virtual-list>`);
    await list.updateComplete;
    return list.shadowRoot!.querySelector('[aria-current="true"]')?.getAttribute('data-row-index') ?? null;
  };

  it('is the one whose own key matches, or one that is still loading', async () => {
    expect(await make('r120', index => `r${index}`), 'another key').to.equal(null);
    expect(await make('r120', index => (index === 3 ? 'r120' : `r${index}`)), 'its key').to.equal('3');
    expect(await make('r120', index => index), 'not loaded').to.equal('3');
  });
});

describe('an array replaced by another one of the same length', () => {
  for (const keyed of [true, false]) {
    it(`shows, measures and marks the new rows (${keyed ? 'with' : 'without'} a key function)`, async () => {
      const rows = (name: string, height: number) => Array.from({ length: 60 }, (_, i) => ({ id: `${name}${i}`, height }));
      const list = await fixture<LyraVirtualList>(html`<lr-virtual-list row-height="auto" style="--lr-virtual-list-height:200px"
        .items=${rows('a', 20)} .keyFunction=${keyed ? (row: unknown) => (row as { id: string }).id : undefined}
        .renderItem=${(row: unknown) => html`<div style="height:${(row as { height: number }).height}px">${(row as { id: string }).id}</div>`}></lr-virtual-list>`);
      await waitUntil(() => list.offsetForIndex(3) === 60, 'the old rows are measured');
      const next = rows('b', 70);
      [next[0], next[1]] = [next[1]!, next[0]!];
      list.items = next;
      if (keyed) list.activeItemId = 'b1';
      await waitUntil(() => list.offsetForIndex(3) === 210, 'the new rows are measured');
      expect(list.renderedRows.slice(0, 3).map(row => row.textContent!.trim())).to.deep.equal(['b1', 'b0', 'b2']);
      expect(list.renderedRows.findIndex(row => row.getAttribute('aria-current') === 'true')).to.equal(keyed ? 0 : -1);
    });
  }
});
