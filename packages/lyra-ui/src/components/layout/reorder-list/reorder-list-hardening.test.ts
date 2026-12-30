import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-reorder-list.js';
import '../../lr-reorder-item.js';
import type { LyraReorderList } from './reorder-list.class.js';
import type { LyraReorderItem } from './reorder-item.class.js';

const itemsOf = (el: LyraReorderList): LyraReorderItem[] => [...el.querySelectorAll<LyraReorderItem>('lr-reorder-item')];
const valuesOf = (el: LyraReorderList): string[] => itemsOf(el).map((item) => item.value);
const button = (item: LyraReorderItem, direction: 'up' | 'down'): HTMLElement =>
  item.shadowRoot!.querySelector<HTMLElement>(`[part='move-${direction}-button']`)!;
const busy = (el: LyraReorderList): string | null =>
  el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-busy');
const settle = async (el: LyraReorderList): Promise<void> => {
  await new Promise<void>((resolve) => queueMicrotask(resolve));
  await el.updateComplete;
  await Promise.all(itemsOf(el).map((item) => item.updateComplete));
};
const announced = async (el: LyraReorderList): Promise<string> => {
  const region = el.shadowRoot!.querySelector('lr-live-region') as HTMLElement & { updateComplete: Promise<boolean> };
  await region.updateComplete;
  return region.shadowRoot!.textContent ?? '';
};

const threeItems = (disabledMiddle = false) => html`
  <lr-reorder-list label="Order">
    <lr-reorder-item value="a">A</lr-reorder-item>
    <lr-reorder-item value="b" ?disabled=${disabledMiddle}>B</lr-reorder-item>
    <lr-reorder-item value="c">C</lr-reorder-item>
  </lr-reorder-list>`;

describe('lr-reorder-list disabled neighbours', () => {
  it('swaps an enabled row past a disabled neighbour instead of emitting a phantom request', async () => {
    const el = await fixture<LyraReorderList>(threeItems(true));
    await settle(el);
    const requests: string[][] = [];
    el.addEventListener('lr-reorder-request', (event) => requests.push([...event.detail.order]));
    button(itemsOf(el)[2]!, 'up').click();
    await settle(el);
    expect(requests).to.deep.equal([['a', 'c', 'b']]);
    expect(valuesOf(el)).to.deep.equal(['a', 'c', 'b']);
  });

  it('settles a held move that displaces a disabled neighbour once finalized', async () => {
    const el = await fixture<LyraReorderList>(threeItems(true));
    await settle(el);
    el.addEventListener('lr-reorder-request', (event) => event.preventDefault(), { once: true });
    button(itemsOf(el)[2]!, 'up').click();
    await settle(el);
    expect(busy(el)).to.equal('true');
    el.finalizePendingMove();
    await settle(el);
    expect(valuesOf(el)).to.deep.equal(['a', 'c', 'b']);
    expect(busy(el)).to.equal('false');
  });

  it('reverts a held move when the list becomes disabled', async () => {
    const el = await fixture<LyraReorderList>(threeItems());
    await settle(el);
    el.addEventListener('lr-reorder-request', (event) => event.preventDefault(), { once: true });
    const mover = itemsOf(el)[1]!;
    button(mover, 'up').click();
    await settle(el);
    expect(busy(el)).to.equal('true');
    el.disabled = true;
    await settle(el);
    expect(busy(el)).to.equal('false');
    expect(mover.pending).to.equal(false);
    expect(valuesOf(el)).to.deep.equal(['a', 'b', 'c']);
  });

  it('reverts a held move when its row or its target becomes disabled', async () => {
    for (const which of ['mover', 'target'] as const) {
      const el = await fixture<LyraReorderList>(threeItems());
      await settle(el);
      el.addEventListener('lr-reorder-request', (event) => event.preventDefault(), { once: true });
      const [target, mover] = itemsOf(el) as [LyraReorderItem, LyraReorderItem];
      button(mover, 'up').click();
      await settle(el);
      expect(busy(el), which).to.equal('true');
      (which === 'mover' ? mover : target).disabled = true;
      await settle(el);
      await settle(el);
      expect(busy(el), which).to.equal('false');
      expect(mover.pending, which).to.equal(false);
    }
  });
});

it('keeps a move requested in the same task as enabling controlled mode busy until the host reorders', async () => {
  const el = await fixture<LyraReorderList>(threeItems());
  await settle(el);
  const [first, middle] = itemsOf(el);
  el.controlled = true;
  button(middle!, 'up').click();
  await settle(el);
  expect(valuesOf(el)).to.deep.equal(['a', 'b', 'c']);
  expect(busy(el)).to.equal('true');
  expect(middle!.pending).to.equal(true);

  el.insertBefore(middle!, first!);
  await settle(el);
  expect(busy(el)).to.equal('false');
  expect(middle!.pending).to.equal(false);
  await waitUntil(async () => (await announced(el)).includes('Moved to position 1 of 3'));
});

for (const replace of [false, true]) {
  it(`drops the old wait when controlled mode cycles in one task${replace ? ' and keeps the new request' : ''}`, async () => {
    const el = await fixture<LyraReorderList>(threeItems());
    el.controlled = true;
    await settle(el);
    const [, middle, last] = itemsOf(el);
    button(middle!, 'up').click();
    await settle(el);
    expect(middle!.pending).to.equal(true);

    el.controlled = false;
    el.controlled = true;
    if (replace) {
      last!.dispatchEvent(new KeyboardEvent('keydown', {
        key: 'ArrowUp', ctrlKey: true, bubbles: true, composed: true, cancelable: true,
      }));
    }
    await settle(el);
    expect(valuesOf(el)).to.deep.equal(['a', 'b', 'c']);
    expect(middle!.pending).to.equal(false);
    expect(last!.pending).to.equal(replace);
    expect(busy(el)).to.equal(String(replace));
    expect(await announced(el)).not.to.contain('Moved to position');

    if (replace) {
      el.insertBefore(last!, middle!);
      await settle(el);
      expect(busy(el)).to.equal('false');
      await waitUntil(async () => (await announced(el)).includes('Moved to position 2 of 3'));
    }
  });
}

describe('lr-reorder-list fractional total count', () => {
  it('treats a total below one as unknown rather than announcing a total of zero', async () => {
    const el = await fixture<LyraReorderList>(html`
      <lr-reorder-list label="Order" controlled total-count="0.5">
        <lr-reorder-item value="a">A</lr-reorder-item>
        <lr-reorder-item value="b">B</lr-reorder-item>
        <lr-reorder-item value="c">C</lr-reorder-item>
      </lr-reorder-list>`);
    await settle(el);
    el.addEventListener('lr-reorder-request', () => {
      queueMicrotask(() => el.insertBefore(itemsOf(el)[1]!, itemsOf(el)[0]!));
    }, { once: true });
    button(itemsOf(el)[1]!, 'up').click();
    await waitUntil(() => busy(el) === 'false' && valuesOf(el)[0] === 'b');
    await settle(el);
    const text = await announced(el);
    expect(text).to.contain('Moved to position 1 of 3');
    expect(text).not.to.contain('of 0');
  });
});

describe('lr-reorder-item whitespace aria-label', () => {
  it('falls back to the row content for move button names when aria-label is blank', async () => {
    const el = await fixture<LyraReorderList>(html`
      <lr-reorder-list label="Order">
        <lr-reorder-item value="a" aria-label="   ">Alpha row</lr-reorder-item>
        <lr-reorder-item value="b" aria-label="">Beta row</lr-reorder-item>
      </lr-reorder-list>`);
    await settle(el);
    const labelText = (item: LyraReorderItem): string => {
      const ids = button(item, 'down').getAttribute('aria-labelledby')!.split(/\s+/);
      return ids.map((id) => item.shadowRoot!.getElementById(id)?.textContent?.trim() ?? '').join('|');
    };
    expect(labelText(itemsOf(el)[0]!)).to.equal('Move down|Alpha row');
    // An explicitly empty aria-label stays the author's opt-out from row context.
    expect(labelText(itemsOf(el)[1]!)).to.equal('Move down|');
  });
});
