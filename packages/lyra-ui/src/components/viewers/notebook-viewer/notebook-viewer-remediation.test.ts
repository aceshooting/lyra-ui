import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-notebook-viewer.js';
import type { LyraNotebookViewer } from '../../lr-notebook-viewer.js';
import type { LyraVirtualList } from '../../lr-virtual-list.js';
import type { LyraAnchor } from '../../../internal/document-anchors.js';

async function notebook() {
  const el = await fixture<LyraNotebookViewer>(html`<lr-notebook-viewer max-height="160px"
    style="inline-size: 400px; --lr-notebook-viewer-active-bg: rgb(12, 34, 56)"
    .notebook=${{ nbformat: 4, nbformat_minor: 5, cells: Array.from({ length: 100 }, (_, index) => ({
      cell_type: 'raw', id: `cell-${index}`, source: `Cell ${index}`, metadata: {},
    })) }}></lr-notebook-viewer>`);
  const list = el.shadowRoot!.querySelector<LyraVirtualList>('lr-virtual-list')!;
  await waitUntil(() => (list.shadowRoot?.querySelectorAll('[part~="cell"]').length ?? 0) > 0);
  return { el, list };
}

function visibleTarget(el: LyraNotebookViewer, list: LyraVirtualList, text: string): boolean {
  const row = [...list.shadowRoot!.querySelectorAll<HTMLElement>('[part~="cell"]')].find((cell) => cell.textContent?.includes(text));
  if (!row) return false;
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!.getBoundingClientRect();
  const rect = row.getBoundingClientRect();
  return rect.top >= base.top && rect.bottom <= base.bottom;
}

for (const anchor of [{ kind: 'node-path', path: [90] }, { kind: 'fragment', id: 'cell-90' }] satisfies LyraAnchor[]) {
  it(`reveals a far identified virtual cell through public ${anchor.kind} navigation and repeats the same target`, async () => {
    const { el, list } = await notebook();
    expect(visibleTarget(el, list, 'Cell 90')).to.equal(false);
    expect(await el.scrollToAnchor(anchor)).to.equal(true);
    await waitUntil(() => visibleTarget(el, list, 'Cell 90'), 'successful anchor did not reveal its virtual cell inside the notebook allocation');
    expect(list.activeItemId).to.equal('cell-90');
    const active = list.shadowRoot!.querySelector<HTMLElement>('[part~="cell-active"]')!;
    expect(active.textContent).to.include('Cell 90');
    expect(getComputedStyle(active).backgroundColor).to.equal('rgb(12, 34, 56)');
    list.scrollToIndex(0, { align: 'start', behavior: 'auto' });
    await waitUntil(() => visibleTarget(el, list, 'Cell 0'));
    expect(await el.scrollToAnchor(anchor)).to.equal(true);
    await waitUntil(() => visibleTarget(el, list, 'Cell 90'), 'repeating the same anchor did not return to the target');
    expect(list.activeItemId).to.equal('cell-90');
  });
}

it('preserves search navigation with identified virtual rows', async () => {
  const { el, list } = await notebook();
  expect(await el.search('Cell 90')).to.equal(1);
  await waitUntil(() => visibleTarget(el, list, 'Cell 90'), 'search did not reveal its identified row');
});

it('preserves declarative anchors and rejects missing fragments with identified virtual rows', async () => {
  const { el, list } = await notebook();
  // Shrink from the 5000ms/250ms defaults so the missing-fragment check below does not wait 5s to settle false.
  (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 30;
  (el as unknown as { anchorRetryIntervalMs: number }).anchorRetryIntervalMs = 5;
  el.anchor = { kind: 'fragment', id: 'cell-20' };
  await waitUntil(() => visibleTarget(el, list, 'Cell 20'), 'declarative anchor did not reveal its identified row');
  expect(list.activeItemId).to.equal('cell-20');
  expect(await el.scrollToAnchor({ kind: 'fragment', id: 'missing' })).to.equal(false);
});

it('shows the resource-too-large message for oversized SVG/HTML outputs instead of missing-sanitizer text', async () => {
  let defs = '<g id="g0"><rect width="1" height="1"/></g>';
  for (let level = 1; level <= 5; level++) defs += `<g id="g${level}">${`<use href="#g${level - 1}"/>`.repeat(10)}</g>`;
  const bomb = `<svg xmlns="http://www.w3.org/2000/svg"><defs>${defs}</defs><use href="#g5"/></svg>`;
  const el = await fixture<LyraNotebookViewer>(html`<lr-notebook-viewer .notebook=${{
    nbformat: 4,
    nbformat_minor: 5,
    cells: [{
      cell_type: 'code',
      id: 'c1',
      source: 'x',
      execution_count: 1,
      outputs: [{ output_type: 'display_data', data: { 'image/svg+xml': bomb } }],
    }],
  }}></lr-notebook-viewer>`);
  const list = el.shadowRoot!.querySelector<LyraVirtualList>('lr-virtual-list')!;
  await waitUntil(() => (list.shadowRoot?.querySelectorAll('[part~="output-loading"]').length ?? 1) === 0
    && (list.shadowRoot?.textContent ?? '').includes('too large'));
  expect(list.shadowRoot!.textContent).to.include('This document is too large to preview.');
  expect(list.shadowRoot!.textContent).to.not.include('dompurify');
});

const oversizedArrayHtmlNotebook = () => ({
  nbformat: 4,
  nbformat_minor: 5,
  cells: [
    {
      cell_type: 'code' as const,
      id: 'png',
      source: '',
      execution_count: 1,
      outputs: [{ output_type: 'display_data' as const, data: { 'image/png': ['a', 'b'], 'text/html': '<p>hidden-by-png</p>' } }],
    },
    {
      cell_type: 'code' as const,
      id: 'array-html',
      source: '',
      execution_count: 2,
      outputs: [{ output_type: 'display_data' as const, data: { 'text/html': ['<p>array-', 'joined</p>'] } }],
    },
    {
      cell_type: 'raw' as const,
      id: 'budget-eater',
      source: 'x'.repeat(3_999_950),
    },
    {
      cell_type: 'code' as const,
      id: 'truncated-array-html',
      source: '',
      execution_count: 3,
      outputs: [{
        output_type: 'display_data' as const,
        data: { 'text/html': ['<span>' + 'a'.repeat(40), 'b'.repeat(40) + '</span>'] },
      }],
    },
  ],
});

it('suppresses search events after detaching while a search is pending', async () => {
  const { el } = await notebook();
  let events = 0;
  el.addEventListener('lr-search-change', () => { events++; });
  const pendingSearch = el.search('Cell 90');
  el.remove();
  expect(await pendingSearch).to.equal(0);
  expect(events).to.equal(0);
  await new Promise((resolve) => setTimeout(resolve, 0));
});

it('suppresses search-step events after detaching while advancing matches', async () => {
  const { el } = await notebook();
  let events = 0;
  el.addEventListener('lr-search-change', () => { events++; });
  el.remove();
  document.body.append(el);
  await el.updateComplete;
  expect(await el.search('Cell 1')).to.be.greaterThan(1);
  const beforeDetach = events;
  const pendingStep = el.searchNext();
  el.remove();
  expect(await pendingStep).to.equal(false);
  expect(events).to.equal(beforeDetach);
});

it('skips HTML shadowed by PNG and bounds oversized array-backed HTML search scans', async () => {
  const huge = await fixture<LyraNotebookViewer>(html`<lr-notebook-viewer .notebook=${oversizedArrayHtmlNotebook()}></lr-notebook-viewer>`);
  let exact = true;
  huge.addEventListener('lr-search-change', (event) => { exact = event.detail.matchCountExact; });
  expect(await huge.search('hidden-by-png')).to.equal(0);
  expect(exact).to.equal(false);
});

it('matches array-joined HTML output while still bounding oversized array-backed HTML search scans', async () => {
  const huge = await fixture<LyraNotebookViewer>(html`<lr-notebook-viewer .notebook=${oversizedArrayHtmlNotebook()}></lr-notebook-viewer>`);
  let exact = true;
  huge.addEventListener('lr-search-change', (event) => { exact = event.detail.matchCountExact; });
  expect(await huge.search('array-joined')).to.equal(1);
  expect(exact).to.equal(false);
});

it('bounds oversized string-backed HTML search scans', async () => {
  const hugeString = await fixture<LyraNotebookViewer>(html`<lr-notebook-viewer .notebook=${{
    nbformat: 4,
    nbformat_minor: 5,
    cells: [
      { cell_type: 'raw', id: 'budget-eater-2', source: 'x'.repeat(3_999_980) },
      {
        cell_type: 'code',
        id: 'truncated-str',
        source: '',
        execution_count: 1,
        outputs: [{ output_type: 'display_data', data: { 'text/html': '<p>' + 'b'.repeat(60) + '</p>' } }],
      },
    ],
  }}></lr-notebook-viewer>`);
  let strExact = true;
  hugeString.addEventListener('lr-search-change', (event) => { strExact = event.detail.matchCountExact; });
  expect(await hugeString.search('missing-needle')).to.equal(0);
  expect(strExact).to.equal(false);
});

it('passes max-height="none" through to the virtual list without capping block size', async () => {
  const uncapped = await fixture<LyraNotebookViewer>(html`<lr-notebook-viewer max-height="none" .notebook=${{
    nbformat: 4,
    nbformat_minor: 5,
    cells: [{ cell_type: 'markdown', id: 'm1', source: 'hello' }],
  }}></lr-notebook-viewer>`);
  await uncapped.updateComplete;
  const base = uncapped.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  expect(base.style.getPropertyValue('--_lr-notebook-viewer-list-max-height')).to.equal('none');
  const listBase = uncapped.shadowRoot!.querySelector('lr-virtual-list')!.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  expect(getComputedStyle(listBase).maxBlockSize).to.equal('none');
});
