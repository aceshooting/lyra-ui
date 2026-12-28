import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-segmented.js';
import type { LyraSegmented, LyraSegmentedItem } from '../../lr-segmented.js';

const items = (): LyraSegmentedItem[] => [
  { value: 'day', label: 'Day' },
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
];

const checkedValues = (el: LyraSegmented): string[] =>
  [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="segment"][aria-checked="true"]')].map(
    (segment) => segment.dataset['value']!,
  );

describe('lr-segmented items replacement', () => {
  it('keeps the selection on a re-created item with the same value', async () => {
    const el = await fixture<LyraSegmented>(html`<lr-segmented .items=${items()} value="week"></lr-segmented>`);
    expect(checkedValues(el)).to.deep.equal(['week']);
    el.items = items();
    await el.updateComplete;
    expect(el.value).to.equal('week');
    expect(checkedValues(el)).to.deep.equal(['week']);
  });

  it('drops the checked state when the replacement disables the selected value', async () => {
    const el = await fixture<LyraSegmented>(html`<lr-segmented .items=${items()} value="week"></lr-segmented>`);
    el.items = items().map((item) => (item.value === 'week' ? { ...item, disabled: true } : item));
    await el.updateComplete;
    const week = el.shadowRoot!.querySelector<HTMLElement>('[part="segment"][data-value="week"]')!;
    expect(week.getAttribute('aria-disabled')).to.equal('true');
    expect(week.getAttribute('aria-checked')).to.equal('false');
  });

  it('re-reads an item object that was changed in place', async () => {
    const list = items();
    const el = await fixture<LyraSegmented>(html`<lr-segmented .items=${list} value="week"></lr-segmented>`);
    (list[1] as { disabled?: boolean }).disabled = true;
    el.items = [...list];
    await el.updateComplete;
    expect(checkedValues(el)).to.deep.equal([]);
    Object.assign(list[1]!, { disabled: false });
    el.items = [...list];
    await el.updateComplete;
    expect(checkedValues(el)).to.deep.equal(['week']);
    el.items = list.map((item) => ({ ...item, value: `${item.value}-2` }));
    await el.updateComplete;
    expect(checkedValues(el)).to.deep.equal([]);
  });

  it('ignores scrollToValue for a value with no segment', async () => {
    const el = await fixture<LyraSegmented>(html`<lr-segmented .items=${items()} value="week"></lr-segmented>`);
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    const before = base.scrollLeft;
    el.scrollToValue('year');
    expect(base.scrollLeft).to.equal(before);
    expect(checkedValues(el)).to.deep.equal(['week']);
  });
});

describe('lr-segmented activation while new items wait for their render', () => {
  const pair: LyraSegmentedItem[] = [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }];
  const reversed = [pair[1]!, pair[0]!];

  it('click() keeps the item on screen after a reorder in the same task', async () => {
    const el = await fixture<LyraSegmented>(html`<lr-segmented .items=${pair} value="a"></lr-segmented>`);
    const activated: string[] = [];
    el.addEventListener('lr-activate', (event) => activated.push(event.detail.value));
    el.items = reversed;
    el.click();
    expect(el.value).to.equal('a');
    expect(activated).to.deep.equal(['a']);
    await el.updateComplete;
    expect(checkedValues(el)).to.deep.equal(['a']);
  });

  it('selects the clicked item when a capturing listener reorders the items', async () => {
    const el = await fixture<LyraSegmented>(html`<lr-segmented .items=${pair} value="a"></lr-segmented>`);
    el.addEventListener('click', () => { el.items = reversed; }, { capture: true, once: true });
    el.shadowRoot!.querySelector<HTMLElement>('[data-value="b"]')!.click();
    expect(el.value).to.equal('b');
    await el.updateComplete;
    expect(checkedValues(el)).to.deep.equal(['b']);
  });

  it('ignores a click on an item that the pending items no longer contain', async () => {
    const el = await fixture<LyraSegmented>(html`<lr-segmented .items=${pair} value="a"></lr-segmented>`);
    let requests = 0;
    el.addEventListener('lr-change-request', () => { requests += 1; });
    el.items = [pair[0]!, { value: 'c', label: 'C' }];
    el.shadowRoot!.querySelector<HTMLElement>('[data-value="b"]')!.click();
    expect(el.value).to.equal('a');
    expect(requests).to.equal(0);
  });

  it('moves from the focused item and focuses the selected one after a reorder', async () => {
    const three: LyraSegmentedItem[] = [...pair, { value: 'c', label: 'C' }];
    const el = await fixture<LyraSegmented>(html`<lr-segmented .items=${three} value="a"></lr-segmented>`);
    el.focus();
    const origin = el.shadowRoot!.activeElement as HTMLElement;
    expect(origin.dataset['value']).to.equal('a');
    el.items = [three[1]!, three[0]!, three[2]!];
    origin.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, composed: true, cancelable: true }));
    expect(el.value).to.equal('c');
    expect((el.shadowRoot!.activeElement as HTMLElement).dataset['value']).to.equal('c');
  });

  it('requests the item on screen when another value was written in the same task', async () => {
    const el = await fixture<LyraSegmented>(html`<lr-segmented .items=${pair} value="a"></lr-segmented>`);
    const events: string[] = [];
    el.addEventListener('lr-change-request', (event) => events.push(`${event.detail.previousValue}>${event.detail.value}`));
    for (const type of ['lr-change', 'lr-activate'] as const) el.addEventListener(type, () => events.push(type));
    el.value = 'b';
    el.click();
    expect(el.value).to.equal('a');
    expect(events).to.deep.equal(['b>a', 'lr-change', 'lr-activate']);
    await el.updateComplete;
    expect(checkedValues(el)).to.deep.equal(['a']);
  });

  it('does not scroll to a segment whose item was just removed', async () => {
    const many = Array.from({ length: 12 }, (_, index) => ({ value: `v${index}`, label: `Segment ${index}` }));
    const el = await fixture<LyraSegmented>(html`<lr-segmented style="inline-size:200px" .items=${many} value="v0"></lr-segmented>`);
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    let scrolls = 0;
    base.scrollBy = () => { scrolls += 1; };
    el.scrollToValue('v11');
    expect(scrolls, 'the last segment is off screen').to.equal(1);
    el.items = many.slice(0, -1);
    el.scrollToValue('v11');
    expect(scrolls).to.equal(1);
  });
});
