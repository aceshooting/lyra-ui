import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, settlePointer } from '../../../../test/wtr-mouse.js';
import type { LyraSequenceStrip, SequenceStripCategory, SequenceStripItem } from './sequence-strip.class.js';
import type { LyraSequenceSource } from './sequence-strip-source.js';
import '../../lr-sequence-strip.js';

const ITEMS: readonly SequenceStripItem[] = [
  { id: '1', categoryId: 'text' },
  { id: '2', categoryId: 'tool' },
  { id: '3', categoryId: 'text' },
];

const cells = (el: LyraSequenceStrip) => [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="cell"]')];
const tooltipShown = (el: LyraSequenceStrip) => {
  const tip = el.shadowRoot!.querySelector<HTMLElement>('[part="tooltip"]');
  return tip !== null && !tip.hidden;
};
const pointer = (target: Element, type: string, pointerType: string) =>
  target.dispatchEvent(new PointerEvent(type, { pointerType, pointerId: 3, isPrimary: true }));

const smallSource = (): LyraSequenceSource<SequenceStripItem> => ({ revision: 1, length: 3,
  getItem: index => ({ id: `id-${index}`, categoryId: 'a', label: `Exact ${index}`, disabled: index === 1 }),
  findIndex: id => Number(id.slice(3)),
  summarize: () => [{ startIndex: 0, endIndex: 3, categoryCounts: { a: 3 }, markerCount: 0, enabledCount: 2 }],
});
const ready = async (el: LyraSequenceStrip) => {
  await el.updateComplete;
  await waitUntil(() => !!el.shadowRoot!.querySelector('[data-range-start]'));
  await el.updateComplete;
};

describe('<lr-sequence-strip> record snapshots', () => {
  it('reads each record field once, so a getter cannot change its type between checks', async () => {
    const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip></lr-sequence-strip>`);
    let idReads = 0;
    let labelReads = 0;
    let colorReads = 0;
    const record = {
      get id() { idReads += 1; return idReads > 1 ? 7 : 'flip'; },
      categoryId: 'text',
      get label() { labelReads += 1; return labelReads > 1 ? 7 : 'Flipped'; },
    };
    const category = {
      id: 'text',
      get color() { colorReads += 1; return colorReads > 1 ? 7 : 'rgb(1, 2, 3)'; },
    };
    el.items = [record as unknown as SequenceStripItem];
    el.categories = [category as unknown as SequenceStripCategory];
    await el.updateComplete;
    expect(el.items.map(item => [item.id, item.label])).to.deep.equal([['flip', 'Flipped']]);
    expect(el.categories.map(entry => entry.color)).to.deep.equal(['rgb(1, 2, 3)']);
    expect(cells(el)[0]!.getAttribute('aria-label')).to.include('Flipped');
  });

  it('keeps a collection assigned while an earlier assignment was still being read', async () => {
    const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip></lr-sequence-strip>`);
    const innerItems: SequenceStripItem[] = [{ id: 'inner', categoryId: 'text' }];
    const innerCategories: SequenceStripCategory[] = [{ id: 'inner', color: 'rgb(4, 5, 6)' }];
    let reenteredItems = false;
    let reenteredCategories = false;
    const outerItem = { get id() { if (!reenteredItems) { reenteredItems = true; el.items = innerItems; } return 'outer'; }, categoryId: 'text' };
    const outerCategory = { get id() { if (!reenteredCategories) { reenteredCategories = true; el.categories = innerCategories; } return 'outer'; }, color: 'red' };
    el.items = [outerItem as unknown as SequenceStripItem];
    el.categories = [outerCategory as unknown as SequenceStripCategory];
    await el.updateComplete;
    expect(el.items.map(item => item.id)).to.deep.equal(['inner']);
    expect(el.categories.map(entry => entry.id)).to.deep.equal(['inner']);
    expect(cells(el).map(cell => cell.dataset['itemId'])).to.deep.equal(['inner']);
  });

  it('keeps a current-value write made while another assignment was being read, then accepts that one again', async () => {
    const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip .items=${[{ id: 'first', categoryId: 'text' }]}
      .categories=${[{ id: 'text', color: 'rgb(1, 2, 3)' }]}></lr-sequence-strip>`);
    let rebind = true;
    const items = [{ get id() { if (rebind) el.items = el.items; return 'outer'; }, categoryId: 'text' }] as SequenceStripItem[];
    const categories = [{ get id() { if (rebind) el.categories = el.categories; return 'outer'; }, color: 'red' }] as SequenceStripCategory[];
    el.items = items;
    el.categories = categories;
    expect([el.items[0]?.id, el.categories[0]?.id]).to.deep.equal(['first', 'text']);
    rebind = false;
    el.items = items;
    el.categories = categories;
    expect([el.items[0]?.id, el.categories[0]?.id]).to.deep.equal(['outer', 'outer']);
  });
});

describe('<lr-sequence-strip> tooltip ownership', () => {
  it('closes the keyboard tooltip when focus moves to an outside element named part="cell"', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div><lr-sequence-strip .items=${ITEMS}></lr-sequence-strip>
      <button part="cell">Outside</button></div>`);
    const el = wrapper.querySelector<LyraSequenceStrip>('lr-sequence-strip')!;
    await el.updateComplete;
    await focusByKeyboard(cells(el)[0]!);
    await el.updateComplete;
    expect(tooltipShown(el)).to.equal(true);
    // Focus moves straight from the cell to the outside element, which is then the relatedTarget.
    wrapper.querySelector('button')!.focus();
    await el.updateComplete;
    expect(tooltipShown(el)).to.equal(false);
  });

  it('opens no hover tooltip for a touch contact', async () => {
    const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip .items=${ITEMS}></lr-sequence-strip>`);
    pointer(cells(el)[1]!, 'pointerenter', 'touch');
    await el.updateComplete;
    expect(tooltipShown(el)).to.equal(false);
    pointer(cells(el)[1]!, 'pointerenter', 'mouse');
    await el.updateComplete;
    expect(tooltipShown(el)).to.equal(true);
  });

  it('keeps the entered cell\'s tooltip when a previous cell reports its leave late', async () => {
    const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip .items=${ITEMS}></lr-sequence-strip>`);
    pointer(cells(el)[0]!, 'pointerenter', 'mouse');
    pointer(cells(el)[1]!, 'pointerenter', 'mouse');
    pointer(cells(el)[0]!, 'pointerleave', 'mouse');
    await el.updateComplete;
    const tip = el.shadowRoot!.querySelector<HTMLElement>('[part="tooltip"]')!;
    expect([tooltipShown(el), tip.dataset['anchorIndex']]).to.deep.equal([true, '1']);
  });
});

describe('<lr-sequence-strip> source controls', () => {
  it('paints no hover fill or pointer cursor on an unavailable exact-item button', async () => {
    const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip .source=${smallSource()}></lr-sequence-strip>`);
    await ready(el);
    expect(await el.revealSourceItem(1)).to.equal(true);
    const exact = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="source-exact"]')!;
    expect(exact.getAttribute('aria-disabled')).to.equal('true');
    const resting = getComputedStyle(exact).backgroundColor;
    try {
      await hoverUntilMatched(exact, 'the exact-item button never matched :hover');
      await settlePointer();
      expect([getComputedStyle(exact).backgroundColor, getComputedStyle(exact).cursor]).to.deep.equal([resting, 'default']);
    } finally {
      await resetMouse();
    }
  });

  it('keeps a hover indicator on the retry and exact-item buttons under forced colors', async () => {
    const failing = smallSource();
    failing.summarize = () => { throw new Error('offline'); };
    const wrapper = await fixture<HTMLDivElement>(html`<div><lr-sequence-strip .source=${failing}></lr-sequence-strip>
      <lr-sequence-strip .source=${smallSource()}></lr-sequence-strip></div>`);
    const [broken, working] = [...wrapper.querySelectorAll<LyraSequenceStrip>('lr-sequence-strip')] as [LyraSequenceStrip, LyraSequenceStrip];
    await waitUntil(() => broken.shadowRoot!.querySelector('[part="source-retry"]') !== null);
    await ready(working);
    expect(await working.revealSourceItem(0)).to.equal(true);
    try {
      await setForcedColors('active');
    } catch {
      return;
    }
    try {
      if (!matchMedia('(forced-colors: active)').matches) return;
      for (const target of [
        broken.shadowRoot!.querySelector<HTMLElement>('[part="source-retry"]')!,
        working.shadowRoot!.querySelector<HTMLElement>('[part="source-exact"]')!,
      ]) {
        // The reveal above left keyboard focus on the exact-item button; its ring is not hover.
        target.blur();
        expect(getComputedStyle(target).outlineStyle).to.equal('none');
        await hoverUntilMatched(target, `${target.getAttribute('part')} never matched :hover`);
        expect(getComputedStyle(target).outlineStyle).to.not.equal('none');
        await resetMouse();
      }
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });

  it('does not re-fetch or flash loading when the activation listener selects the inspected item', async () => {
    const input = smallSource();
    const reads: number[] = [];
    const getItem = input.getItem;
    input.getItem = (index, options) => { reads.push(index); return getItem.call(input, index, options); };
    const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip .source=${input}></lr-sequence-strip>`);
    await ready(el);
    el.addEventListener('lr-item-activate', event => { el.selectedIndex = (event as CustomEvent<{ index: number }>).detail.index; });
    const exact = () => el.shadowRoot!.querySelector<HTMLElement>('[part="source-exact"]')!;
    let busyStarts = 0;
    const count = (records: MutationRecord[]) => { busyStarts += records.filter(record => record.oldValue === 'false').length; };
    const observer = new MutationObserver(count);
    observer.observe(exact(), { attributes: true, attributeFilter: ['aria-busy'], attributeOldValue: true });
    cells(el)[0]!.click();
    await waitUntil(() => el.selectedIndex === 0 && exact().textContent!.includes('Exact 0'));
    await settlePointer();
    await el.updateComplete;
    count(observer.takeRecords());
    observer.disconnect();
    expect([reads, busyStarts <= 1, exact().getAttribute('aria-busy')]).to.deep.equal([[0], true, 'false']);
  });
});
