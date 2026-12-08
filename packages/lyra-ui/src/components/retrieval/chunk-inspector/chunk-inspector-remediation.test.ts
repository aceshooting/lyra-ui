import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-chunk-inspector.js';
import type { ChunkInspectorSort, LyraChunk, LyraChunkInspector } from '../../lr-chunk-inspector.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { twoFrames } from '../../../../test/frames.js';
import { setForcedColors } from '../../../../test/wtr-media.js';

const chunk = (id: string, score: number, extra: Partial<LyraChunk> = {}): LyraChunk =>
  ({ id, text: `Text ${id}`, score, sourceId: 's', title: `${id}.pdf`, ...extra });

const titles = (el: LyraChunkInspector): string[] =>
  [...el.shadowRoot!.querySelectorAll('[part="title"]')].map((title) => (title.textContent ?? '').trim());

describe('lr-chunk-inspector remediation', () => {
  it('omits a non-finite numeric page instead of rendering it', async () => {
    const el = await fixture<LyraChunkInspector>(html`<lr-chunk-inspector
      .chunks=${[chunk('nan', 0.9, { page: Number.NaN }), chunk('inf', 0.8, { page: Infinity })]}
    ></lr-chunk-inspector>`);
    const names = [...el.shadowRoot!.querySelectorAll('[part="open-button"]')]
      .map((button) => button.getAttribute('aria-label') ?? '');
    expect(titles(el)).to.deep.equal(['nan.pdf', 'inf.pdf']);
    expect(names.some((name) => /NaN|Infinity|∞/.test(name))).to.equal(false);
  });

  it('keeps the default score order when the sort attribute is removed', async () => {
    const el = await fixture<LyraChunkInspector>(html`<lr-chunk-inspector
      sort="none"
      .chunks=${[chunk('low', 0.2), chunk('high', 0.9)]}
    ></lr-chunk-inspector>`);
    expect(titles(el)).to.deep.equal(['low.pdf', 'high.pdf']);
    el.removeAttribute('sort');
    await el.updateComplete;
    expect(el.sort).to.equal('score');
    expect(titles(el)).to.deep.equal(['high.pdf', 'low.pdf']);
  });

  it('keeps one mounted Tab stop when the remembered virtual row is removed', async () => {
    const many = Array.from({ length: 120 }, (_, index) => chunk(String(index), 0.5));
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <lr-chunk-inspector .chunks=${many}></lr-chunk-inspector>
      <button type="button">After chunks</button>
    </div>`);
    const el = wrapper.querySelector<LyraChunkInspector>('lr-chunk-inspector')!;
    await el.updateComplete;
    const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
    await list.updateComplete;
    const root = list.shadowRoot!;
    const action = (index: number) => root.querySelector<HTMLButtonElement>(`[data-chunk-index="${index}"] [part="open-button"]`);
    list.scrollToIndex(65, { align: 'start', behavior: 'auto' });
    await waitUntil(() => action(66) !== null && action(0) === null, 'a later window replaces the first rows');
    await focusByKeyboard(action(66)!);
    await focusByKeyboard(wrapper.querySelector('button')!);

    el.chunks = many.filter((entry) => entry.id !== '66');
    await el.updateComplete;
    await list.updateComplete;
    await twoFrames();
    expect(action(0) === null, 'the first row stays unmounted').to.equal(true);
    expect(root.querySelectorAll('button[tabindex="0"]').length).to.equal(1);
  });

  it('keeps the score bar visible under forced colors and wraps a long title at 320px', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="inline-size: 320px">
      <lr-chunk-inspector .chunks=${[chunk('x'.repeat(160), 0.7)]}></lr-chunk-inspector>
    </div>`);
    const el = wrapper.querySelector<LyraChunkInspector>('lr-chunk-inspector')!;
    const open = el.shadowRoot!.querySelector<HTMLElement>('[part="open-button"]')!;
    expect(open.scrollWidth, 'a long unbreakable title wraps').to.be.at.most(open.clientWidth + 1);

    let active = false;
    try {
      await setForcedColors('active');
      active = matchMedia('(forced-colors: active)').matches;
    } catch {
      active = false;
    }
    try {
      if (!active) return;
      const probe = document.createElement('span');
      probe.style.setProperty('forced-color-adjust', 'none');
      probe.style.backgroundColor = 'Highlight';
      document.body.append(probe);
      const highlight = getComputedStyle(probe).backgroundColor;
      probe.remove();
      const bar = getComputedStyle(el.shadowRoot!.querySelector('[part~="score-bar"]')!);
      const fill = getComputedStyle(el.shadowRoot!.querySelector('[part~="score-fill"]')!);
      expect(bar.borderTopStyle, 'the track keeps an edge').to.equal('solid');
      expect(fill.backgroundColor, 'the fill keeps a system colour').to.equal(highlight);
    } finally {
      await setForcedColors('none');
    }
  });

  it('normalizes an unrecognized JS sort property to score order', async () => {
    const el = await fixture<LyraChunkInspector>(html`<lr-chunk-inspector
      sort="none"
      .chunks=${[chunk('low', 0.2), chunk('high', 0.9)]}
    ></lr-chunk-inspector>`);
    expect(titles(el)).to.deep.equal(['low.pdf', 'high.pdf']);
    el.sort = 'invalid' as unknown as ChunkInspectorSort;
    await el.updateComplete;
    expect(titles(el)).to.deep.equal(['high.pdf', 'low.pdf']);
  });

  it('keeps the virtual tab stop on internal focusout and guards missing list shadow roots', async () => {
    const many = Array.from({ length: 120 }, (_, index) => chunk(String(index), 0.5));
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <lr-chunk-inspector .chunks=${many}></lr-chunk-inspector>
      <button type="button">Outside</button>
    </div>`);
    const el = wrapper.querySelector<LyraChunkInspector>('lr-chunk-inspector')!;
    await el.updateComplete;
    const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
    await list.updateComplete;
    const root = list.shadowRoot!;
    const open = (index: number) => root.querySelector<HTMLButtonElement>(`[data-chunk-index="${index}"] [part="open-button"]`);
    await focusByKeyboard(open(0)!);
    list.scrollToIndex(65, { align: 'start', behavior: 'auto' });
    // lr-virtual-list keeps the focused row mounted outside its window, so row 0 stays; its
    // unfocused neighbour leaving the DOM shows the window moved.
    await waitUntil(() => open(65) !== null && open(1) === null, 'scrolled to later rows');
    // Internal focusout within the inspector must not rebase the remembered stop yet.
    list.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: open(65)! }));
    await el.updateComplete;
    expect(open(65)!.tabIndex).to.equal(-1);
    // Leaving the inspector rebases the tab stop into the visible range.
    list.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: wrapper.querySelector('button')! }));
    await el.updateComplete;
    await list.updateComplete;
    expect(root.querySelectorAll('button[tabindex="0"]').length).to.equal(1);

    // Pending range focus against a target lacking a shadow root fails safely without throwing.
    const api = el as unknown as {
      pendingChunkFocus?: unknown;
      onVirtualRange(event: CustomEvent<{ start: number; end: number }>): void;
    };
    api.pendingChunkFocus = { chunks: [], index: 0, action: 'open-button', from: open(65)! };
    const fakeTarget = document.createElement('div');
    const rangeEvent = new CustomEvent('lr-visible-range-change', { detail: { start: 0, end: 5 } });
    Object.defineProperty(rangeEvent, 'currentTarget', { value: fakeTarget });
    expect(() => api.onVirtualRange(rangeEvent)).to.not.throw();
  });
});
