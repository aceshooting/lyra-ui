import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { twoFrames } from '../../../../test/frames.js';
import '../../lr-chunk-inspector.js';
import type { LyraChunk, LyraChunkInspector } from '../../lr-chunk-inspector.js';

const sampleChunks: LyraChunk[] = [
  { id: 'c1', text: 'First chunk body text.', score: 0.9, sourceId: 's1', title: 'alpha.pdf' },
  { id: 'c2', text: 'Second chunk body text.', score: 0.6, sourceId: 's2', title: 'beta.pdf' },
  { id: 'c3', text: 'Third chunk body text.', score: 0.3, sourceId: 's3', title: 'gamma.pdf' },
];

describe('lr-chunk-inspector coverage backfill', () => {
  it('treats xs and 2xs as dense sizes while keeping l full-height', async () => {
    const el = await fixture<LyraChunkInspector>(
      html`<lr-chunk-inspector .chunks=${sampleChunks}></lr-chunk-inspector>`
    );
    for (const size of ['xs', '2xs'] as const) {
      el.size = size;
      await el.updateComplete;
      expect(el.shadowRoot!.querySelectorAll('[part~="text"]').length, size).to.equal(0);
      expect(el.shadowRoot!.querySelectorAll('[part="toggle"]').length, size).to.equal(0);
      expect(el.shadowRoot!.querySelectorAll('[part="open-button"]').length, size).to.equal(3);
    }
    el.size = 'l';
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part~="text"]').length).to.equal(3);
    expect(el.shadowRoot!.querySelectorAll('[part="toggle"]').length).to.equal(3);
  });

  it('handles LTR horizontal arrow navigation, boundary no-ops, duplicate focus, and deleted remembered toggle rows', async () => {
    const el = await fixture<LyraChunkInspector>(
      html`<lr-chunk-inspector .chunks=${sampleChunks}></lr-chunk-inspector>`
    );
    const root = el.shadowRoot!;
    const buttons = () =>
      [...root.querySelectorAll<HTMLButtonElement>('[part="open-button"], [part="toggle"]')];

    // Focus open-button of row 0 twice to cover duplicate rememberChunkAction short-circuit.
    const firstOpen = buttons()[0]!;
    await focusByKeyboard(firstOpen);
    firstOpen.dispatchEvent(new FocusEvent('focus'));
    expect(firstOpen.tabIndex).to.equal(0);

    // Boundary no-ops at row 0 / column 0 and unrelated keys leave defaultPrevented false.
    for (const key of ['ArrowUp', 'ArrowLeft', 'a']) {
      const ev = new KeyboardEvent('keydown', { key, cancelable: true });
      firstOpen.dispatchEvent(ev);
      expect(ev.defaultPrevented, key).to.equal(false);
    }

    // LTR ArrowRight moves from open-button to toggle, ArrowLeft moves back.
    await sendKeys({ press: 'ArrowRight' });
    await waitUntil(() => root.activeElement === buttons()[1], 'ArrowRight focuses row 0 toggle');
    await sendKeys({ press: 'ArrowLeft' });
    await waitUntil(() => root.activeElement === buttons()[0], 'ArrowLeft returns to row 0 open-button');

    // Move to row 1 toggle, then drop row 1 from chunks so currentIndex becomes undefined.
    await sendKeys({ press: 'ArrowDown' });
    await waitUntil(() => root.activeElement === buttons()[2], 'ArrowDown focuses row 1 open-button');
    await sendKeys({ press: 'ArrowRight' });
    await waitUntil(() => root.activeElement === buttons()[3], 'ArrowRight focuses row 1 toggle');
    expect(buttons()[3]!.tabIndex).to.equal(0);

    // Boundary ArrowDown at last row leaves defaultPrevented false.
    await sendKeys({ press: 'ArrowDown' });
    await waitUntil(() => root.activeElement === buttons()[5], 'ArrowDown moves to row 2 toggle');
    const bottom = new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true });
    buttons()[5]!.dispatchEvent(bottom);
    expect(bottom.defaultPrevented).to.equal(false);

    // Delete the remembered row ('c3') while not dense: Tab stop falls back to row 0 open-button.
    el.chunks = [sampleChunks[0]!, sampleChunks[1]!];
    await el.updateComplete;
    expect(buttons().map((btn) => btn.tabIndex)).to.deep.equal([0, -1, -1, -1]);
  });

  it('handles virtualized mounted moves, stale range jumps, in-range focusout, shrink fallback, single-row focusout, and disconnect', async () => {
    const many: LyraChunk[] = Array.from({ length: 120 }, (_, index) => ({
      id: `v-${index}`,
      text: `Body ${index}`,
      score: 0.5,
      sourceId: 's1',
      title: `Doc ${index}`,
    }));
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <lr-chunk-inspector virtualize-at="3" .chunks=${many}></lr-chunk-inspector>
        <button type="button" id="outside">Outside</button>
      </div>
    `);
    const el = wrapper.querySelector<LyraChunkInspector>('lr-chunk-inspector')!;
    const outside = wrapper.querySelector<HTMLButtonElement>('#outside')!;
    await el.updateComplete;
    const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
    await list.updateComplete;
    const listRoot = list.shadowRoot!;
    const openAt = (index: number) =>
      listRoot.querySelector<HTMLButtonElement>(`[data-chunk-index="${index}"] [part="open-button"]`);

    // 1. ArrowDown to an already-mounted virtual row focuses immediately without pendingChunkFocus.
    await focusByKeyboard(openAt(0)!);
    await sendKeys({ press: 'ArrowDown' });
    await waitUntil(() => listRoot.activeElement === openAt(1), 'ArrowDown moves inside mounted virtual window');
    expect(openAt(1)!.tabIndex).to.equal(0);

    // 2. Focusout to outside while the remembered row (index 1) IS inside the visible range keeps row 1 as Tab stop.
    await focusByKeyboard(outside);
    await el.updateComplete;
    expect(openAt(1)!.tabIndex).to.equal(0);

    // 3. Replacing chunks while a virtual End jump is pending retires pendingChunkFocus without stealing focus.
    await focusByKeyboard(openAt(1)!);
    const origScroll = list.scrollToIndex;
    list.scrollToIndex = () => undefined;
    try {
      openAt(1)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', cancelable: true }));
    } finally {
      list.scrollToIndex = origScroll;
    }
    el.chunks = many.slice(0, 80);
    await el.updateComplete;
    await list.updateComplete;
    list.scrollToIndex(65, { align: 'start', behavior: 'auto' });
    await waitUntil(() => openAt(65) !== null, 'scrolled to later window after chunks change');
    // Remembered row 1 is outside the window now; focus outside to verify no crash and proper rebase.
    await focusByKeyboard(outside);
    await el.updateComplete;

    // 4. Shrinking chunks below virtualRange.start makes fallbackTabStopIndex() fall back to 0.
    const small = many.slice(0, 6);
    el.chunks = small;
    await el.updateComplete;
    await list.updateComplete;
    await twoFrames();
    expect(listRoot.querySelectorAll('button[tabindex="0"]').length).to.equal(1);

    // 5. Intermediate range change that still does not contain pending.index keeps waiting, then focuses on arrival.
    el.chunks = many;
    await el.updateComplete;
    await list.updateComplete;
    await waitUntil(() => openAt(0) !== null, 'row 0 mounted');
    await focusByKeyboard(openAt(0)!);
    list.scrollToIndex = () => undefined;
    try {
      openAt(0)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', cancelable: true }));
    } finally {
      list.scrollToIndex = origScroll;
    }
    // Emit an intermediate range that does not contain index 119.
    list.dispatchEvent(new CustomEvent('lr-visible-range-change', { detail: { start: 0, end: 15 } }));
    expect(listRoot.activeElement === openAt(0)).to.equal(true);
    // Now scroll to the real target row so pending focus completes.
    list.scrollToIndex(119, { behavior: 'auto' });
    await waitUntil(
      () => openAt(119) !== null && listRoot.activeElement === openAt(119),
      'pending virtual focus completes once target row mounts'
    );

    // 6. Disconnecting clears virtualRange and pendingChunkFocus cleanly.
    el.remove();
    wrapper.append(el);
    await el.updateComplete;

    // 7. Single-row virtualized inspector skips rebaseVirtualTabStop (!rovesChunkActions).
    el.virtualizeAt = 0;
    el.chunks = [sampleChunks[0]!];
    await el.updateComplete;
    await list.updateComplete;
    list.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: outside }));
    await el.updateComplete;
    expect(listRoot.querySelectorAll('button').length).to.equal(2);
  });

  it('handles blank/invalid page locators, clamped ordinals, anchor-less open events, and expandedMembership transitions', async () => {
    const weirdChunks: LyraChunk[] = [
      { id: 'blank-page', text: 'A', score: 0.9, sourceId: 's1', title: 'EmptyPage', page: '' },
      {
        id: 'obj-page',
        text: 'B',
        score: 0.8,
        sourceId: 's2',
        title: 'ObjectPage',
        page: {} as unknown as string,
      },
    ];
    const el = await fixture<LyraChunkInspector>(
      html`<lr-chunk-inspector
        .chunks=${weirdChunks}
        .expandedChunkIds=${['blank-page']}
      ></lr-chunk-inspector>`
    );

    // Both blank string and non-string/non-number page omit the page suffix.
    const titles = [...el.shadowRoot!.querySelectorAll('[part="title"]')].map((node) => node.textContent?.trim());
    expect(titles).to.deep.equal(['EmptyPage', 'ObjectPage']);

    // Multi-row expansion builds expandedMembership Set; first row is expanded, second is collapsed.
    const toggles = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="toggle"]')];
    expect(toggles.map((btn) => btn.getAttribute('aria-expanded'))).to.deep.equal(['true', 'false']);

    // Clicking open-button on a chunk without an anchor omits the anchor property from event detail.
    const pendingOpen = oneEvent(el, 'lr-chunk-open');
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="open-button"]')!.click();
    const { detail } = await pendingOpen;
    expect(detail).to.deep.equal({ chunkId: 'blank-page', sourceId: 's1' });
    expect(Object.hasOwn(detail, 'anchor')).to.equal(false);

    // Switching down to 1 chunk with non-empty expandedChunkIds exercises count <= 1 membership reset.
    el.chunks = [weirdChunks[0]!];
    el.ordinalIndex = 0;
    el.ordinalTotal = undefined;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="toggle"]')?.getAttribute('aria-expanded')).to.equal('true');
    // ordinalIndex=0 clamps to 1, ordinalTotal=undefined uses count (1).
    expect(el.shadowRoot!.querySelector('[part="open-button"]')?.getAttribute('aria-label')).to.include('Result 1 of 1');

    // ordinalTotal smaller than ordinalIndex clamps up to ordinalIndex.
    el.ordinalIndex = 5;
    el.ordinalTotal = 2;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="open-button"]')?.getAttribute('aria-label')).to.include('Result 5 of 5');

    // NaN ordinalIndex clamps to 1.
    el.ordinalIndex = Number.NaN;
    el.ordinalTotal = Number.NaN;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="open-button"]')?.getAttribute('aria-label')).to.include('Result 1 of 1');
  });
});
