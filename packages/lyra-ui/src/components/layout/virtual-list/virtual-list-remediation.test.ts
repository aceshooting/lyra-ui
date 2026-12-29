import { twoFrames as nextFrame } from '../../../../test/frames.js';
import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { captureReentrantUpdateWarning } from '../../../../test/expected-lit-update.js';
import '../../lr-virtual-list.js';
import type { LyraVirtualList } from '../../lr-virtual-list.js';

const numberKey = (item: unknown): number => item as number;

describe('virtual-list row identities', () => {
  const items = Array.from({ length: 2000 }, (_, index) => index);
  const tallRow = (item: unknown) => html`<div style="height: 30px">${item}</div>`;

  async function mount(key: (item: unknown) => number): Promise<LyraVirtualList> {
    const el = await fixture<LyraVirtualList>(html`<lr-virtual-list style="--lr-virtual-list-height: 200px"
      .items=${items} .keyFunction=${key} .renderItem=${tallRow}></lr-virtual-list>`);
    await nextFrame();
    return el;
  }

  it('does not re-derive every key when an equivalent items array is re-committed', async () => {
    let keyCalls = 0;
    const el = await mount((item) => { keyCalls += 1; return item as number; });
    keyCalls = 0;
    for (let round = 0; round < 5; round += 1) {
      el.items = [...items];
      await el.updateComplete;
    }
    expect(keyCalls, `keyFunction ran ${keyCalls} times for five equivalent re-commits`).to.be.lessThan(1000);
  });

  it('does not re-derive every key for each batch of newly measured rows', async () => {
    let keyCalls = 0;
    const el = await mount((item) => { keyCalls += 1; return item as number; });
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    keyCalls = 0;
    for (let frame = 1; frame <= 5; frame += 1) {
      base.scrollTop = frame * 600;
      base.dispatchEvent(new Event('scroll'));
      await nextFrame();
      await el.updateComplete;
    }
    expect(keyCalls, `keyFunction ran ${keyCalls} times across five measured scroll frames`).to.be.lessThan(1000);
  });

  it('keeps a pending scroll correction across an equivalent items re-commit', async () => {
    const el = await mount(numberKey);
    el.scrollToIndex(1500, { align: 'start', behavior: 'auto' });
    el.items = [...items];
    await el.updateComplete;
    expect((el as unknown as { pendingScrollCorrection?: unknown }).pendingScrollCorrection !== undefined).to.equal(true);
  });
});

describe('virtual-list focused row', () => {
  for (const projection of ['shadow', 'light'] as const) {
    it(`keeps the focused ${projection} row mounted outside the window until focus leaves it`, async () => {
      const items = Array.from({ length: 200 }, (_, index) => index);
      const el = await fixture<LyraVirtualList>(html`<lr-virtual-list style="--lr-virtual-list-height: 200px"
        row-height="40" overscan="2" row-projection=${projection} .items=${items} .keyFunction=${numberKey}
        .renderItem=${(item: unknown) => html`<button type="button">row ${item}</button>`}></lr-virtual-list>`);
      await nextFrame();
      const root: ParentNode = projection === 'light' ? el : el.shadowRoot!;
      const button = root.querySelector<HTMLButtonElement>('[data-row-index="1"] button')!;
      await focusByKeyboard(button);
      const rows = (): number[] => [...el.shadowRoot!.querySelectorAll('[part="row"]')].map((row) => Number(row.getAttribute('data-row-index')));
      for (let press = 0; press < 12 && !(rows()[0] === 1 && rows()[1]! > 3); press += 1) {
        await sendKeys({ press: 'PageDown' });
        await nextFrame();
        await el.updateComplete;
      }
      expect(rows()[0] === 1 && rows()[1]! > 3, `row 1 stays mounted beside the moved window: ${rows()}`).to.equal(true);
      expect(button.isConnected).to.equal(true);
      expect(document.activeElement === (projection === 'light' ? button : el), 'focus stays in the list').to.equal(true);
      const other = document.createElement('button');
      document.body.append(other);
      try {
        other.focus();
        await nextFrame();
        await el.updateComplete;
        expect(button.isConnected, 'the row unmounts once focus leaves it').to.equal(false);
      } finally {
        other.remove();
      }
    });
  }
});

describe('virtual-list focused row across a long jump', () => {
  for (const projection of ['shadow', 'light'] as const) {
    it(`keeps focus on a ${projection} row a long jump moves to the window edge, then releases it for another row`, async () => {
      const items = Array.from({ length: 10000 }, (_, index) => index);
      const el = await fixture<LyraVirtualList>(html`<lr-virtual-list style="--lr-virtual-list-height: 200px"
        row-height="40" row-projection=${projection} .items=${items} .keyFunction=${numberKey}
        .renderItem=${(item: unknown) => html`<button type="button" data-item=${item as number}>row ${item}</button>`}></lr-virtual-list>`);
      const root: ParentNode = projection === 'light' ? el : el.shadowRoot!;
      const button = (index: number): HTMLButtonElement | null => root.querySelector(`button[data-item="${index}"]`);
      const focusedItem = (): string | null | undefined =>
        (projection === 'light' ? document.activeElement : el.shadowRoot!.activeElement)?.getAttribute('data-item');
      el.scrollToIndex(9999, { align: 'end', behavior: 'instant' });
      await waitUntil(() => button(9999) !== null, 'the last row renders');
      await focusByKeyboard(button(9990)!);
      // Every row before the focused one leaves the window, so the keyed reorder moves its node.
      el.scrollToIndex(0, { align: 'start', behavior: 'instant' });
      await waitUntil(() => button(0) !== null, 'the first row renders');
      await el.updateComplete;
      expect(focusedItem(), 'focus stays on the retained row').to.equal('9990');
      await focusByKeyboard(button(0)!);
      await el.updateComplete;
      expect(button(9990) === null, 'the retained row unmounts once focus moves to another row').to.equal(true);
      expect(focusedItem()).to.equal('0');
    });
  }

  it('releases the retained row without a nested update when a range listener moves focus', async () => {
    const items = Array.from({ length: 10000 }, (_, index) => index);
    const el = await fixture<LyraVirtualList>(html`<lr-virtual-list style="--lr-virtual-list-height: 200px"
      row-height="40" .items=${items} .keyFunction=${numberKey}
      .renderItem=${(item: unknown) => html`<button type="button" data-item=${item as number}>row ${item}</button>`}></lr-virtual-list>`);
    const button = (index: number): HTMLButtonElement | null => el.shadowRoot!.querySelector(`button[data-item="${index}"]`);
    el.scrollToIndex(9999, { align: 'end', behavior: 'instant' });
    await waitUntil(() => button(9999) !== null, 'the last row renders');
    await focusByKeyboard(button(9990)!);
    // A consumer roving its tab stop from the range notification, which the list emits in updated().
    el.addEventListener('lr-visible-range-change', () => button(0)?.focus(), { once: true });
    const warnings = await captureReentrantUpdateWarning('lr-virtual-list', async () => {
      el.scrollToIndex(0, { align: 'start', behavior: 'instant' });
      await waitUntil(() => button(9990) === null, 'the retained row unmounts');
      await el.updateComplete;
    });
    expect(warnings).to.equal(0);
    expect(el.shadowRoot!.activeElement?.getAttribute('data-item')).to.equal('0');
  });
});

describe('virtual-list attributes and paint', () => {
  it('keeps the default overscan for a blank attribute', async () => {
    const el = await fixture<LyraVirtualList>(html`<lr-virtual-list overscan="" .items=${[1, 2]}></lr-virtual-list>`);
    expect(el.overscan).to.equal(6);
    el.setAttribute('overscan', '  ');
    expect(el.overscan).to.equal(6);
    el.setAttribute('overscan', '0');
    expect(el.overscan).to.equal(0);
  });

  it('applies a measured smooth-scroll correction instantly, never through the scroller scroll-behavior', async () => {
    const el = await fixture<LyraVirtualList>(html`<lr-virtual-list style="--lr-virtual-list-height: 200px"
      .items=${Array.from({ length: 10000 }, (_, index) => index)} .keyFunction=${numberKey}
      .renderItem=${(item: unknown) => html`<div style="height: 72px">Record ${item}</div>`}></lr-virtual-list>`);
    await waitUntil(() => el.renderedRows.length > 0 && el.offsetForIndex(1) - el.offsetForIndex(0) === 72);
    const base = el.scrollContainer!;
    const behaviors: (ScrollBehavior | undefined)[] = [];
    const scrollTo = base.scrollTo;
    base.scrollTo = function (this: HTMLElement, ...args: unknown[]) {
      if (typeof args[0] === 'object') behaviors.push((args[0] as ScrollToOptions | null)?.behavior);
      return (scrollTo as (...values: unknown[]) => void).apply(this, args);
    } as typeof base.scrollTo;
    try {
      el.scrollToIndex(9999, { align: 'end', behavior: 'smooth' });
      await waitUntil(() => el.renderedRows.some((row) => row.dataset['rowIndex'] === '9999'), 'the target renders', { timeout: 5000 });
      await waitUntil(() => behaviors.length > 1 && Math.abs(base.scrollHeight - base.scrollTop - base.clientHeight) <= 1, 'the target settles', { timeout: 3000 });
    } finally {
      delete (base as { scrollTo?: unknown }).scrollTo;
    }
    expect(behaviors.length > 1, `a measured correction followed the request: ${behaviors.join()}`).to.equal(true);
    expect(behaviors.slice(1)).to.not.include('auto');
  });

  it('keeps the current row distinguishable under forced colors', async () => {
    let active = false;
    try {
      await setForcedColors('active');
      active = matchMedia('(forced-colors: active)').matches;
    } catch {
      active = false;
    }
    try {
      if (!active) return;
      const el = await fixture<LyraVirtualList>(html`<lr-virtual-list style="--lr-virtual-list-height: 200px"
        row-height="40" .activeItemId=${1} .items=${[0, 1, 2]} .keyFunction=${numberKey}
        .renderItem=${(item: unknown) => html`<span>${item}</span>`}></lr-virtual-list>`);
      await waitUntil(() => el.renderedRows.length === 3);
      expect(el.renderedRows[1]!.getAttribute('aria-current')).to.equal('true');
      const style = (index: number): CSSStyleDeclaration => getComputedStyle(el.renderedRows[index]!);
      expect([style(1).outlineStyle, style(0).outlineStyle]).to.deep.equal(['solid', 'none']);
    } finally {
      await setForcedColors('none');
    }
  });
});

describe('virtual-list part lookups', () => {
  it('queries the base and spacer once while they stay attached', async () => {
    const el = await fixture<LyraVirtualList>(html`<lr-virtual-list style="--lr-virtual-list-height: 200px"
      .items=${Array.from({ length: 50 }, (_, index) => index)} .renderItem=${(item: unknown) => html`<div>${item}</div>`}></lr-virtual-list>`);
    await nextFrame();
    const first = el.scrollContainer;
    const root = el.shadowRoot!;
    const original = root.querySelector;
    let lookups = 0;
    root.querySelector = ((selector: string) => {
      lookups += 1;
      return original.call(root, selector);
    }) as typeof root.querySelector;
    try {
      for (let read = 0; read < 10; read += 1) el.scrollContainer;
    } finally {
      root.querySelector = original;
    }
    expect(el.scrollContainer === first).to.equal(true);
    expect(lookups).to.equal(0);
  });

  it('does not leak committingRows when renderItem throws during a subsequent update', async () => {
    let shouldThrow = false;
    const el = await fixture<LyraVirtualList>(html`<lr-virtual-list style="--lr-virtual-list-height: 200px"
      row-height="40" .items=${Array.from({ length: 200 }, (_, index) => index)} .keyFunction=${numberKey}
      .renderItem=${(item: unknown) => {
        if (shouldThrow) throw new Error('Transient render failure');
        return html`<button data-item=${String(item)} style="height: 40px">Row ${item}</button>`;
      }}></lr-virtual-list>`);
    await nextFrame();
    const button = (index: number): HTMLButtonElement | null =>
      el.shadowRoot!.querySelector<HTMLButtonElement>(`button[data-item="${index}"]`);
    el.scrollToIndex(199, { align: 'end', behavior: 'instant' });
    await waitUntil(() => button(195) !== null, 'bottom rows render');
    await focusByKeyboard(button(195)!);
    // Scroll to the top so row 195 stays pinned solely because it owns focus.
    el.scrollToIndex(0, { align: 'start', behavior: 'instant' });
    await waitUntil(() => button(0) !== null, 'top rows render');
    expect(button(195) !== null, 'focused row stays pinned').to.equal(true);

    // Trigger an update whose renderItem throws; commitRows() must unwind cleanly in finally.
    shouldThrow = true;
    let threw = false;
    try {
      (el as unknown as { update(changed: Map<PropertyKey, unknown>): void }).update(new Map());
    } catch {
      threw = true;
    } finally {
      shouldThrow = false;
    }
    expect(threw).to.equal(true);

    el.requestUpdate();
    await el.updateComplete;
    await focusByKeyboard(button(0)!);
    await waitUntil(() => button(195) === null, 'focusout still releases the pinned row after recovery');
  });
});
