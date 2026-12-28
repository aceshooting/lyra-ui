import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { twoFrames } from '../../../../test/frames.js';
import type { LyraHierarchyRow } from '../../../data-sources.js';
import type { LyraSpan } from './span.js';
import type { LyraTraceTree, TraceTreeSource } from './trace-tree.class.js';
import '../../lr-trace-tree.js';

function flatSpans(count: number): LyraSpan[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `s${index}`,
    name: `Span ${index}`,
    kind: 'tool',
    status: 'success',
    startMs: index * 10,
    endMs: index * 10 + 8,
  }));
}

function sourceOf(values: readonly LyraSpan[]): TraceTreeSource {
  const rows: LyraHierarchyRow<LyraSpan>[] = values.map((value, index) => ({
    key: value.id,
    value,
    parentKey: null,
    level: 1,
    position: index + 1,
    setSize: values.length,
    childCount: 0,
    expanded: false,
    selected: false,
  }));
  return {
    revision: 1,
    async project() {
      return {
        state: 'ready',
        total: rows.length,
        summary: { startMs: 0, endMs: 1000 },
        rows: {
          count: rows.length,
          keyAt: (index) => rows[index]!.key,
          itemAt: (index) => rows[index]!,
          indexOfKey: (key: string | number) => rows.findIndex((row) => row.key === key),
        },
      };
    },
  };
}

describe('lr-trace-tree virtual scroll and edge cases', () => {
  it('virtualizes over a scrollable ancestor, pins focused rows across scroll edges, and navigates with keyboard', async () => {
    const scroller = await fixture<HTMLDivElement>(html`<div></div>`);
    scroller.style.overflowY = 'auto';
    scroller.style.blockSize = '240px';
    const tree = document.createElement('lr-trace-tree') as LyraTraceTree;
    tree.maxNodes = 1200;
    tree.spans = flatSpans(1100);
    scroller.append(tree);
    await tree.updateComplete;
    await twoFrames();

    const rows = () => [...tree.shadowRoot!.querySelectorAll<HTMLElement>('[part="row"]')];
    const rowIds = () => rows().map((row) => row.dataset['id']!);
    expect(rows().length).to.be.lessThan(120);
    expect(rowIds()).to.include('s0');

    // Focus the first row, then scroll the ancestor far down so the focused row stays pinned above the viewport.
    // WebKit reveals a focused element a frame later, which would undo the scroll below.
    rows()[0]!.focus({ preventScroll: true });
    scroller.scrollTop = 18_000;
    scroller.dispatchEvent(new Event('scroll'));
    scroller.dispatchEvent(new Event('scroll'));
    await waitUntil(() => rowIds().some((id) => Number(id.slice(1)) > 200), 'ancestor scroll advanced virtual window');
    expect(rowIds()).to.include('s0');
    expect(tree.shadowRoot!.querySelectorAll('.virtual-spacer').length).to.be.greaterThan(0);

    // Jump to the final row via End key (brings it into view via focusRow + ensureVirtualIndexVisible).
    const base = tree.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    base.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }));
    await waitUntil(() => rowIds().includes('s1099'), 'End key navigated to last row');
    await twoFrames();

    // Navigating one step inside the already-visible window keeps the window stable.
    base.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }));
    await waitUntil(() => tree.shadowRoot!.querySelector<HTMLElement>('[part="row"][tabindex="0"]')?.dataset['id'] === 's1098');

    // Scroll back to top while s1098 remains focused so it pins after the bottom spacer.
    scroller.scrollTop = 0;
    scroller.dispatchEvent(new Event('scroll'));
    await waitUntil(() => rowIds().includes('s0'), 'scrolling back to top restored leading rows');
    expect(rowIds()).to.include('s1098');

    // Shrink while still virtualized so virtualWindowStart >= rows.length resets cleanly.
    scroller.scrollTop = 36_000;
    scroller.dispatchEvent(new Event('scroll'));
    await twoFrames();
    tree.spans = flatSpans(1005);
    await tree.updateComplete;
    await twoFrames();
    expect(rows().length).to.be.greaterThan(0);

    // Shrink below the virtualization threshold to detach the virtual scroll listener and clear spacers.
    tree.spans = flatSpans(5);
    await tree.updateComplete;
    await twoFrames();
    expect(rows().length).to.equal(5);
    expect(tree.shadowRoot!.querySelectorAll('.virtual-spacer').length).to.equal(0);
  });

  it('fills a tall viewport before any scroll, and again when the viewport grows', async () => {
    const scroller = await fixture<HTMLDivElement>(html`<div style="block-size: 1600px; overflow: auto">
      <style>lr-trace-tree::part(row) { box-sizing: border-box; block-size: 40px; min-block-size: 0; }</style>
      <lr-trace-tree max-nodes="1200" .spans=${flatSpans(1100)}></lr-trace-tree></div>`);
    const tree = scroller.querySelector('lr-trace-tree')!;
    const rows = () => tree.shadowRoot!.querySelectorAll('[part="row"]').length;
    await waitUntil(() => rows() === 56, 'the first rows do not fill the viewport');
    scroller.style.blockSize = '2400px';
    await waitUntil(() => rows() === 76, 'the rows do not fill the larger viewport');
    scroller.style.blockSize = '240px';
    await waitUntil(() => rows() === 22, 'rows outside the smaller viewport stay');
    tree.activeSpanId = 's900';
    await twoFrames();
    scroller.style.blockSize = '400px';
    await waitUntil(() => rows() >= 26, 'the window did not follow the last resize');
    expect(tree.shadowRoot!.querySelector('[data-id="s900"]') !== null).to.equal(true);
    tree.remove();
    scroller.style.blockSize = '800px';
    await twoFrames();
    expect(rows()).to.be.lessThan(30);
  });

  it('stays where the reader scrolled while a row that left the window keeps focus', async () => {
    const scroller = await fixture<HTMLDivElement>(html`<div style="block-size: 240px; overflow: auto">
      <lr-trace-tree max-nodes="1200" .spans=${flatSpans(1100)}></lr-trace-tree></div>`);
    const tree = scroller.querySelector('lr-trace-tree')!;
    await twoFrames();
    const row = (id: string) => tree.shadowRoot!.querySelector<HTMLElement>(`[part="row"][data-id="${id}"]`);
    row('s0')!.focus({ preventScroll: true });
    await twoFrames();
    scroller.scrollTop = scroller.scrollHeight / 2;
    const target = scroller.scrollTop;
    await waitUntil(() => row('s0')?.nextElementSibling?.classList.contains('virtual-spacer'), 'the window did not move');
    await twoFrames();
    await twoFrames();
    expect(scroller.scrollTop).to.be.closeTo(target, 100);
    expect((tree.shadowRoot!.activeElement as HTMLElement | null)?.dataset['id']).to.equal('s0');
  });

  it('falls back to window scrolling for large trees and cancels pending scroll frames on disconnect', async () => {
    const tree = await fixture<LyraTraceTree>(html`<lr-trace-tree max-nodes="1200"></lr-trace-tree>`);
    tree.spans = flatSpans(1050);
    await tree.updateComplete;
    await twoFrames();

    const rows = () => [...tree.shadowRoot!.querySelectorAll<HTMLElement>('[part="row"]')];
    expect(rows().length).to.be.lessThan(120);

    // Dispatch a window scroll and let it settle to exercise the window-target branch.
    window.dispatchEvent(new Event('scroll'));
    await twoFrames();

    // Dispatch a scroll and disconnect immediately before the rAF runs to cancel the pending frame.
    window.dispatchEvent(new Event('scroll'));
    tree.remove();
    await twoFrames();
    expect(tree.isConnected).to.equal(false);

    // Self-scrollable zero-height host falls back cleanly to default virtual viewport height.
    const collapsed = await fixture<LyraTraceTree>(html`<lr-trace-tree max-nodes="1200"></lr-trace-tree>`);
    collapsed.style.display = 'block';
    collapsed.style.overflowY = 'auto';
    collapsed.style.blockSize = '0px';
    collapsed.spans = flatSpans(1050);
    await collapsed.updateComplete;
    await twoFrames();
    collapsed.dispatchEvent(new Event('scroll'));
    await twoFrames();
    expect(collapsed.shadowRoot!.querySelectorAll('[part="row"]').length).to.be.greaterThan(0);
  });

  it('formats compact six-digit token metrics and running spans in provider treeSource mode', async () => {
    const data = sourceOf([
      {
        id: 'big',
        name: 'Large prompt',
        kind: 'llm',
        status: 'running',
        startMs: 100,
        tokensIn: 150_000,
        tokensOut: 250_000,
        costText: '$1.25',
      },
      {
        id: 'done',
        name: 'Small step',
        kind: 'tool',
        status: 'success',
        startMs: 100,
        endMs: 400,
        tokensIn: 500,
        tokensOut: 1200,
      },
      {
        id: 'slow',
        name: 'Slow step',
        kind: 'tool',
        status: 'success',
        startMs: 0,
        endMs: 2500,
      },
    ]);
    const tree = await fixture<LyraTraceTree>(html`<lr-trace-tree with-tokens with-cost .treeSource=${data}></lr-trace-tree>`);
    await waitUntil(() => tree.shadowRoot!.querySelector('[data-source-key="slow"]') !== null, 'source rows rendered');

    const bigRow = tree.shadowRoot!.querySelector<HTMLElement>('[data-source-key="big"]')!;
    const slowRow = tree.shadowRoot!.querySelector<HTMLElement>('[data-source-key="slow"]')!;
    const tokensIn = bigRow.querySelector('[part="tokens-in"]')?.textContent ?? '';
    const tokensOut = bigRow.querySelector('[part="tokens-out"]')?.textContent ?? '';
    expect(tokensIn).to.match(/150K/i);
    expect(tokensOut).to.match(/250K/i);
    // Accessible name keeps the exact non-compact token count, and >=1s durations render in seconds.
    expect(bigRow.getAttribute('aria-label')).to.include('150,000');
    expect(slowRow.querySelector('[part="duration"]')?.textContent ?? '').to.include('2.5');
    expect(bigRow.querySelector('[part="bar"]') !== null).to.equal(true);

    // Toggling withoutBars removes the bar track in provider mode as well.
    tree.withoutBars = true;
    await tree.updateComplete;
    await waitUntil(() => tree.shadowRoot!.querySelector('[data-source-key="big"] [part="bar-track"]') === null);
    expect(bigRow.querySelector('[part="bar-track"]') === null).to.equal(true);
  });

  it('handles leaf toggle clicks, non-toggle mousedown, empty/modified keydown, and collapseAll after span replacement', async () => {
    const tree = await fixture<LyraTraceTree>(html`<lr-trace-tree></lr-trace-tree>`);
    await tree.updateComplete;

    // Keydown on empty tree is a clean no-op.
    const base = tree.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    const emptyDown = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true });
    base.dispatchEvent(emptyDown);
    expect(emptyDown.defaultPrevented).to.equal(false);

    tree.spans = [
      { id: 'root', name: 'Root', kind: 'agent', status: 'success', startMs: 0, endMs: 200 },
      { id: 'leaf', parentId: 'root', name: 'Leaf', kind: 'tool', status: 'success', startMs: 10, endMs: 100 },
    ];
    await tree.updateComplete;

    // Mousedown on a non-toggle area of a row does not call preventDefault.
    const leafName = tree.shadowRoot!.querySelector<HTMLElement>('[data-id="leaf"] [part="name"]')!;
    const md = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    leafName.dispatchEvent(md);
    expect(md.defaultPrevented).to.equal(false);

    // Clicking the hidden toggle button on a leaf row does not emit lr-span-toggle.
    let toggles = 0;
    tree.addEventListener('lr-span-toggle', () => { toggles += 1; });
    const leafToggle = tree.shadowRoot!.querySelector<HTMLButtonElement>('[data-id="leaf"] [part="toggle"]')!;
    expect(leafToggle.hidden).to.equal(true);
    leafToggle.click();
    expect(toggles).to.equal(0);

    // Modified navigation keys are ignored.
    const ctrlDown = new KeyboardEvent('keydown', { key: 'ArrowDown', ctrlKey: true, bubbles: true, cancelable: true });
    base.dispatchEvent(ctrlDown);
    expect(ctrlDown.defaultPrevented).to.equal(false);

    // Focus the leaf, replace spans synchronously with unrelated ids, then call collapseAll() before update.
    const leafRow = tree.shadowRoot!.querySelector<HTMLElement>('[data-id="leaf"]')!;
    leafRow.focus();
    tree.spans = [
      { id: 'fresh-root', name: 'Fresh', kind: 'agent', status: 'success', startMs: 0, endMs: 100 },
      { id: 'fresh-child', parentId: 'fresh-root', name: 'Child', kind: 'tool', status: 'success', startMs: 10, endMs: 50 },
    ];
    tree.collapseAll();
    await tree.updateComplete;
    expect(tree.shadowRoot!.querySelectorAll('[part="row"]').length).to.equal(1);
    expect(tree.shadowRoot!.querySelector<HTMLElement>('[part="row"]')?.getAttribute('tabindex')).to.equal('0');
  });
});

it('sizes the scroll range by the measured row height without waiting for a scroll', async () => {
  const el = await fixture<LyraTraceTree>(html`<lr-trace-tree style="display: block; block-size: 300px; overflow: auto; font-size: 32px; --lr-font-size-sm: 32px"
    .maxNodes=${1_500} .spans=${flatSpans(1_500)}></lr-trace-tree>`);
  await el.updateComplete;
  await twoFrames();
  const row = el.shadowRoot!.querySelector<HTMLElement>('[role="treeitem"]')!.offsetHeight;
  const spacer = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.virtual-spacer')].at(-1)!.offsetHeight;
  const mounted = el.shadowRoot!.querySelectorAll('[role="treeitem"]').length;
  expect(Math.abs(spacer - (1_500 - mounted) * row)).to.be.lessThan(row);
});
