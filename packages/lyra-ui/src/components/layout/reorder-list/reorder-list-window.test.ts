import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-reorder-list.js';
import '../../lr-reorder-item.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraReorderDetail, LyraReorderList } from './reorder-list.class.js';
import type { LyraReorderItem } from './reorder-item.class.js';

const itemsOf = (el: LyraReorderList): LyraReorderItem[] => [...el.querySelectorAll<LyraReorderItem>('lr-reorder-item')];
const valuesOf = (el: LyraReorderList): string[] => itemsOf(el).map((item) => item.value);
const button = (item: LyraReorderItem, direction: 'up' | 'down'): HTMLElement & { disabled: boolean } =>
  item.shadowRoot!.querySelector(`[part='move-${direction}-button']`)!;
const busy = (el: LyraReorderList): string | null =>
  el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-busy');
const settle = async (el: LyraReorderList): Promise<void> => {
  await new Promise<void>((resolve) => queueMicrotask(resolve));
  await el.updateComplete;
  await Promise.all(itemsOf(el).map((item) => item.updateComplete));
};
const frames = (): Promise<void> =>
  new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
const announced = async (el: LyraReorderList): Promise<string> => {
  const region = el.shadowRoot!.querySelector('lr-live-region') as HTMLElement & { updateComplete: Promise<boolean> };
  await region.updateComplete;
  return region.shadowRoot!.textContent ?? '';
};
const focusedPart = (item: LyraReorderItem): string | null | undefined =>
  item.shadowRoot!.activeElement?.getAttribute('part');

function ctrlArrow(target: EventTarget, key: 'ArrowUp' | 'ArrowDown'): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, ctrlKey: true, bubbles: true, composed: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
}

/** A host's non-keyed re-render: fresh row elements for `values`, and the window offset, in one task. */
function renderWindow(el: LyraReorderList, values: readonly string[], windowStart: number): void {
  el.replaceChildren(
    ...values.map((value) => {
      const item = document.createElement('lr-reorder-item') as LyraReorderItem;
      item.value = value;
      item.textContent = `Row ${value}`;
      return item;
    }),
  );
  el.windowStart = windowStart;
}

/** Page two (rows 10-12) of a host sequence of 30, with neighbours on both sides. */
async function pageTwo(dir: 'ltr' | 'rtl' = 'ltr'): Promise<LyraReorderList> {
  const el = await fixture<LyraReorderList>(html`<lr-reorder-list
    dir=${dir}
    label="Sequence"
    controlled
    has-previous
    has-next
    window-start="10"
    total-count="30"
  >
    <lr-reorder-item value="k">Row k</lr-reorder-item>
    <lr-reorder-item value="l">Row l</lr-reorder-item>
    <lr-reorder-item value="m">Row m</lr-reorder-item>
  </lr-reorder-list>`);
  await settle(el);
  return el;
}

describe('lr-reorder-list cross-window moves', () => {
  it('leaves edge moves disabled and the detail unchanged while the window properties are unset (unset regression)', async () => {
    const el = await fixture<LyraReorderList>(html`<lr-reorder-list controlled>
      <lr-reorder-item value="a">Row A</lr-reorder-item>
      <lr-reorder-item value="b">Row B</lr-reorder-item>
    </lr-reorder-list>`);
    await settle(el);
    expect(el.hasPrevious).to.equal(false);
    expect(el.hasNext).to.equal(false);
    expect(el.windowStart).to.equal(0);
    expect(el.totalCount).to.equal(undefined);
    const [first, last] = itemsOf(el);
    expect(button(first!, 'up').disabled).to.equal(true);
    expect(button(last!, 'down').disabled).to.equal(true);
    expect(ctrlArrow(first!, 'ArrowUp').defaultPrevented).to.equal(false);

    setTimeout(() => button(last!, 'up').click());
    const request = await oneEvent(el, 'lr-reorder-request');
    expect(request.detail).to.deep.equal({ order: ['b', 'a'], fromIndex: 1, toIndex: 0 });
    el.insertBefore(last!, first!);
    await waitUntil(() => busy(el) === 'false');
    expect(await announced(el)).to.contain('Moved to position 1 of 2');
  });

  it('ignores the window properties unless controlled', async () => {
    const el = await fixture<LyraReorderList>(html`<lr-reorder-list has-previous has-next window-start="5" total-count="9">
      <lr-reorder-item value="a">Row A</lr-reorder-item>
      <lr-reorder-item value="b">Row B</lr-reorder-item>
    </lr-reorder-list>`);
    await settle(el);
    expect(button(itemsOf(el)[0]!, 'up').disabled).to.equal(true);
    expect(button(itemsOf(el)[1]!, 'down').disabled).to.equal(true);
    setTimeout(() => button(itemsOf(el)[1]!, 'up').click());
    const request = await oneEvent(el, 'lr-reorder-request');
    expect(request.detail).to.deep.equal({ order: ['b', 'a'], fromIndex: 1, toIndex: 0 });
    expect(await announced(el)).to.contain('Moved to position 1 of 2');
  });

  it('enables the edge controls toward each neighbour and emits a cross-window request', async () => {
    const el = await pageTwo();
    const [first, , last] = itemsOf(el);
    expect(first!.atStart, 'atStart stays positional').to.equal(true);
    expect(button(first!, 'up').disabled).to.equal(false);
    expect(button(last!, 'down').disabled).to.equal(false);

    setTimeout(() => button(first!, 'up').click());
    const request = await oneEvent(el, 'lr-reorder-request');
    expect(request.detail).to.deep.equal({
      order: ['l', 'm'],
      fromIndex: 10,
      toIndex: 9,
      value: 'k',
      crossWindow: 'previous',
    });
    expect(Object.isFrozen(request.detail)).to.equal(true);
    await settle(el);
    expect(first!.pending).to.equal(true);
    expect(busy(el)).to.equal('true');
    expect(valuesOf(el), 'a controlled list never moves rows itself').to.deep.equal(['k', 'l', 'm']);
  });

  it('offsets in-window indexes by window-start without adding cross-window fields', async () => {
    const el = await pageTwo();
    setTimeout(() => button(itemsOf(el)[1]!, 'down').click());
    const request = await oneEvent(el, 'lr-reorder-request');
    expect(request.detail).to.deep.equal({ order: ['k', 'm', 'l'], fromIndex: 11, toIndex: 12 });
  });

  it('keeps focus on the moved row across a window swap and announces its absolute position', async () => {
    const el = await pageTwo();
    el.addEventListener('lr-reorder-request', (event) => {
      const detail = (event as CustomEvent<LyraReorderDetail>).detail;
      if (detail.crossWindow !== 'previous') return;
      // The host swaps k with row 9 in its own data and, in its next render, shows the page the
      // row moved onto (rendering synchronously inside the listener would cancel the move).
      queueMicrotask(() => renderWindow(el, ['g', 'h', 'k'], 7));
    });
    await focusByKeyboard(button(itemsOf(el)[0]!, 'up'));
    button(itemsOf(el)[0]!, 'up').click();
    await waitUntil(() => busy(el) === 'false');
    await frames();
    const moved = itemsOf(el)[2]!;
    expect(moved.value).to.equal('k');
    await moved.updateComplete;
    expect(focusedPart(moved)).to.equal('move-up-button');
    expect(await announced(el)).to.contain('Moved to position 10 of 30');
  });

  it('crosses forward with Ctrl+ArrowDown and announces only the position when the total is unknown', async () => {
    const el = await pageTwo();
    el.totalCount = undefined;
    await settle(el);
    const last = itemsOf(el)[2]!;
    await focusByKeyboard(button(last, 'down'));
    const requested = oneEvent(el, 'lr-reorder-request');
    const keydown = ctrlArrow(button(last, 'down'), 'ArrowDown');
    expect(keydown.defaultPrevented).to.equal(true);
    const request = await requested;
    expect(request.detail).to.include({ fromIndex: 12, toIndex: 13, value: 'm', crossWindow: 'next' });

    renderWindow(el, ['m', 'n', 'o'], 13);
    await waitUntil(() => busy(el) === 'false');
    await frames();
    const moved = itemsOf(el)[0]!;
    await moved.updateComplete;
    expect(['move-up-button', 'move-down-button']).to.include(focusedPart(moved));
    const text = await announced(el);
    expect(text).to.contain('Moved to position 14');
    expect(text).to.not.contain(' of ');
  });

  it('completes on a re-numbered window holding the same rows', async () => {
    const el = await pageTwo();
    button(itemsOf(el)[0]!, 'up').click();
    await settle(el);
    expect(busy(el)).to.equal('true');
    // A sliding window: the host shifted by one, so the moved row is still first but now row 9.
    el.windowStart = 9;
    await waitUntil(() => busy(el) === 'false');
    expect(await announced(el)).to.contain('Moved to position 10 of 30');
  });

  it('completes silently when the settled window no longer holds the moved row', async () => {
    const el = await pageTwo();
    el.strings = { reorderItemMoved: 'MOVED', reorderMoveCancelled: 'CANCELLED' };
    await settle(el);
    button(itemsOf(el)[0]!, 'up').click();
    await settle(el);
    renderWindow(el, ['k2', 'l', 'm'], 10);
    await waitUntil(() => busy(el) === 'false');
    const text = await announced(el);
    expect(text).to.not.contain('MOVED');
    expect(text).to.not.contain('CANCELLED');
  });

  it('stays pending while the host re-renders the same window unchanged', async () => {
    const el = await pageTwo();
    button(itemsOf(el)[2]!, 'down').click();
    await settle(el);
    itemsOf(el)[0]!.disabled = true;
    await settle(el);
    expect(busy(el)).to.equal('true');
    expect(itemsOf(el)[2]!.pending).to.equal(true);
  });

  it('reverts a held cross-window move when the window changes under it', async () => {
    const el = await pageTwo();
    el.addEventListener('lr-reorder-request', (event) => event.preventDefault());
    button(itemsOf(el)[0]!, 'up').click();
    await settle(el);
    expect(itemsOf(el)[0]!.pending).to.equal(true);
    el.hasPrevious = false;
    await settle(el);
    expect(itemsOf(el)[0]!.pending).to.equal(false);
    expect(busy(el)).to.equal('false');
    expect(button(itemsOf(el)[0]!, 'up').disabled).to.equal(true);
    el.finalizePendingMove();
    await settle(el);
    expect(busy(el)).to.equal('false');
  });

  it('finalizes a held cross-window move into a reconciliation', async () => {
    const el = await pageTwo();
    el.addEventListener('lr-reorder-request', (event) => event.preventDefault());
    button(itemsOf(el)[2]!, 'down').click();
    await settle(el);
    el.finalizePendingMove();
    await settle(el);
    expect(busy(el)).to.equal('true');
    renderWindow(el, ['m', 'n', 'o'], 13);
    await waitUntil(() => busy(el) === 'false');
    expect(await announced(el)).to.contain('Moved to position 14 of 30');
  });

  it('crosses past locked edge rows: the first movable row moves out through them', async () => {
    const el = await fixture<LyraReorderList>(html`<lr-reorder-list controlled has-previous window-start="4">
      <lr-reorder-item value="header" locked>Header</lr-reorder-item>
      <lr-reorder-item value="b">Row B</lr-reorder-item>
      <lr-reorder-item value="c">Row C</lr-reorder-item>
    </lr-reorder-list>`);
    await settle(el);
    const b = itemsOf(el)[1]!;
    expect(button(b, 'up').disabled).to.equal(false);
    setTimeout(() => button(b, 'up').click());
    const request = await oneEvent(el, 'lr-reorder-request');
    expect(request.detail).to.deep.equal({
      order: ['header', 'c'],
      fromIndex: 5,
      toIndex: 3,
      value: 'b',
      crossWindow: 'previous',
    });
  });

  it('reads a blank or negative window-start as 0', async () => {
    const el = await fixture<LyraReorderList>(html`<lr-reorder-list controlled has-next window-start="">
      <lr-reorder-item value="a">Row A</lr-reorder-item>
      <lr-reorder-item value="b">Row B</lr-reorder-item>
    </lr-reorder-list>`);
    await settle(el);
    expect(el.windowStart).to.equal(0);
    el.windowStart = -3;
    await settle(el);
    setTimeout(() => button(itemsOf(el)[1]!, 'down').click());
    const request = await oneEvent(el, 'lr-reorder-request');
    expect(request.detail).to.include({ fromIndex: 1, toIndex: 2, crossWindow: 'next' });
  });

  it('crosses the same way under dir="rtl" (vertical arrows do not swap)', async () => {
    const el = await pageTwo('rtl');
    const first = itemsOf(el)[0]!;
    const requested = oneEvent(el, 'lr-reorder-request');
    expect(ctrlArrow(first, 'ArrowUp').defaultPrevented).to.equal(true);
    const request = await requested;
    expect(request.detail).to.include({ crossWindow: 'previous', value: 'k' });
  });

  it('localizes the position-only announcement through .strings', async () => {
    const el = await pageTwo();
    el.totalCount = undefined;
    el.strings = { reorderItemMovedPosition: 'Rang {index}' };
    await settle(el);
    button(itemsOf(el)[0]!, 'up').click();
    renderWindow(el, ['g', 'h', 'k'], 7);
    await waitUntil(() => busy(el) === 'false');
    expect(await announced(el)).to.contain('Rang 10');
  });

  it('is accessible with neighbours on both sides, idle and pending', async () => {
    const el = await pageTwo();
    await expect(el).to.be.accessible();
    button(itemsOf(el)[0]!, 'up').click();
    await settle(el);
    expect(busy(el)).to.equal('true');
    await expect(el).to.be.accessible();
  });
});
