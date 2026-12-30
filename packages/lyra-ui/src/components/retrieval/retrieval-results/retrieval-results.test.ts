import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { twoFrames as nextFrame } from '../../../../test/frames.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-retrieval-results.js';
import type { LyraRetrievalResults } from '../../lr-retrieval-results.js';
import type { LyraVirtualList } from '../../layout/virtual-list/virtual-list.class.js';
import type { LyraChunkInspector } from '../chunk-inspector/chunk-inspector.class.js';
import type { LyraCheckbox } from '../../forms/checkbox/checkbox.class.js';
import type { RetrievalChunk } from '../../../ai/types.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE, type AnnouncementPoliteness } from '../../../internal/announcer.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { type SelectionDetail, chunks, vlist, flatRows, clickCheckbox } from '../../../../test/retrieval-results-fixtures.js';

// The locale-aware metadata fixture formats numbers under an Arabic locale with no registered
// catalog; its English-default messages are intentional.
expectLocaleFallback('ar-u-nu-arab', [
  'chunkInspectorEmpty',
  'chunkInspectorLabel',
  'chunkScore',
  'retrievalResultsSelectRowOrdinal',
  'chunkInspectorOpenOrdinal',
  'scoreTierMedium',
  'showMore',
  'retrievalShowMoreWithContext',
  'valueInvalid',
  'valueTruncated',
]);

function sinkOf(politeness: AnnouncementPoliteness): HTMLElement {
  return document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="${politeness}"]`
  )!;
}

// The opt-in mount announcement is deliberately deferred past the first paint, so the shared
// region is mounted in an earlier task than the text that lands in it.
async function settleInitialAnnouncement(
  el: LyraRetrievalResults
): Promise<void> {
  await el.updateComplete;
  await new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  );
  await el.updateComplete;
}

function recordVirtualListOffsetRebuilds(list: LyraVirtualList): {
  count: () => number;
  updates: () => string[][];
  restore: () => void;
} {
  const seam = list as unknown as { recomputeOffsets: () => void };
  const updateSeam = list as unknown as { willUpdate: (changed: Map<PropertyKey, unknown>) => void };
  const original = seam.recomputeOffsets;
  const originalWillUpdate = updateSeam.willUpdate;
  let count = 0;
  const updates: string[][] = [];
  seam.recomputeOffsets = () => {
    count += 1;
    original.call(list);
  };
  updateSeam.willUpdate = (changed) => {
    updates.push([...changed.keys()].map(String));
    originalWillUpdate.call(list, changed);
  };
  return {
    count: () => count,
    updates: () => updates,
    restore: () => {
      seam.recomputeOffsets = original;
      updateSeam.willUpdate = originalWillUpdate;
    },
  };
}

it('defaults to empty chunks/selectedChunkIds, withoutSelection=false, withoutDedupe=false, sort="score", grouping="none", presentation="expanded", virtualizeAt=50, loading=false, hasMore=false, errorText=""', async () => {
  const el = (await fixture(
    html`<lr-retrieval-results></lr-retrieval-results>`
  )) as LyraRetrievalResults;
  expect(el.chunks).to.deep.equal([]);
  expect(el.selectedChunkIds).to.deep.equal([]);
  expect(el.withoutSelection).to.be.false;
  expect(el.withoutDedupe).to.be.false;
  expect(el.sort).to.equal('score');
  expect(el.grouping).to.equal('none');
  expect(el.presentation).to.equal('expanded');
  expect(el.virtualizeAt).to.equal(50);
  expect(el.activeChunkId).to.equal('');
  expect(el.loading).to.be.false;
  expect(el.hasMore).to.be.false;
  expect(el.errorText).to.equal('');
});

it('renders each row without a nested one-item group, list or listitem', async () => {
  const el = (await fixture(
    html`<lr-retrieval-results .chunks=${chunks}></lr-retrieval-results>`,
  )) as LyraRetrievalResults;
  await el.updateComplete;
  const inspectors = [...el.shadowRoot!.querySelectorAll<LyraChunkInspector>('lr-chunk-inspector')];
  expect(inspectors.length).to.be.greaterThan(0);
  for (const inspector of inspectors) {
    await inspector.updateComplete;
    expect(inspector.shadowRoot!.querySelectorAll('[role="group"], [role="list"], [role="listitem"]').length).to.equal(0);
  }
});

it('shows chunkInspectorEmpty when chunks is empty and not loading', async () => {
  const el = (await fixture(
    html`<lr-retrieval-results></lr-retrieval-results>`
  )) as LyraRetrievalResults;
  await el.updateComplete;
  expect(
    el.shadowRoot!.querySelector('[part="empty"]')!.getAttribute('heading')
  ).to.equal('No chunks retrieved');
});

it('announces later settled empty transitions without replaying initial empty content', async () => {
  const el = (await fixture(
    html`<lr-retrieval-results></lr-retrieval-results>`
  )) as LyraRetrievalResults;
  const sink = document.querySelector('[data-lr-live-region="polite"]')!;
  const initialCount = sink.children.length;

  el.loading = true;
  await el.updateComplete;
  expect(sink.children.length).to.equal(initialCount);

  el.loading = false;
  await el.updateComplete;
  expect(sink.lastElementChild?.textContent).to.equal('No chunks retrieved');

  el.chunks = chunks;
  await el.updateComplete;
  el.chunks = [];
  await el.updateComplete;
  expect(sink.children.length).to.equal(initialCount + 2);

  const parent = el.parentElement!;
  el.remove();
  parent.append(el);
  await el.updateComplete;
  const reconnectedSink = document.querySelector(
    '[data-lr-live-region="polite"]'
  )!;
  expect(reconnectedSink.children.length).to.equal(0);
});

it('keeps explicit-empty and dynamic host naming distinct from the initial-load spinner', async () => {
  const el = (await fixture(
    html`<lr-retrieval-results
      loading
      label="Policy results"
    ></lr-retrieval-results>`
  )) as LyraRetrievalResults;
  const spinner = el.shadowRoot!.querySelector(
    '[part="spinner"]'
  ) as HTMLElement & {
    updateComplete: Promise<boolean>;
    shadowRoot: ShadowRoot;
  };
  const spinnerLabel = () =>
    spinner.shadowRoot
      .querySelector('[role="progressbar"]')!
      .getAttribute('aria-label');

  expect(spinner != null).to.be.true;
  expect(spinnerLabel()).to.equal('Loading…');
  expect(el.shadowRoot!.querySelector('[part="empty"]') == null).to.be.true;

  el.setAttribute('aria-label', 'Loading policy search results');
  await el.updateComplete;
  await spinner.updateComplete;
  expect(el.getAttribute('aria-label')).to.equal(
    'Loading policy search results'
  );
  expect(spinnerLabel()).to.equal('Loading…');

  el.setAttribute('aria-label', '');
  await el.updateComplete;
  await spinner.updateComplete;
  expect(el.getAttribute('aria-label')).to.equal('');
  expect(spinnerLabel()).to.equal('Loading…');

  el.removeAttribute('aria-label');
  await el.updateComplete;
  await spinner.updateComplete;
  expect(el.getAttribute('aria-label')).to.equal(null);
  expect(spinnerLabel()).to.equal('Loading…');
});

it('keeps one populated owner across explicit-empty and dynamic host naming', async () => {
  const el = (await fixture(html`
    <lr-retrieval-results
      aria-label="Author results"
      label="Policy results"
      .chunks=${chunks}
    ></lr-retrieval-results>
  `)) as LyraRetrievalResults;
  const group = () => el.shadowRoot!.querySelector('[part="base"]')!;
  expect(el.getAttribute('aria-label')).to.equal('Author results');
  expect(group().getAttribute('aria-label')).to.equal(null);
  expect(group().getAttribute('role')).to.equal(null);
  el.setAttribute('aria-label', '');
  await el.updateComplete;
  expect(el.getAttribute('aria-label')).to.equal('');
  expect(group().getAttribute('aria-label')).to.equal('');
  expect(group().getAttribute('role')).to.equal('group');
  el.setAttribute('aria-label', 'Revised results');
  await el.updateComplete;
  expect(el.getAttribute('aria-label')).to.equal('Revised results');
  expect(group().getAttribute('aria-label')).to.equal(null);
  expect(group().getAttribute('role')).to.equal(null);
});

it('honors an explicitly empty label as genuinely empty, distinct from omitting it', async () => {
  const el = (await fixture(
    html`<lr-retrieval-results .chunks=${chunks}></lr-retrieval-results>`
  )) as LyraRetrievalResults;
  expect(el.label).to.equal(undefined);
  expect(
    el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')
  ).to.equal('Retrieved chunks');

  el.label = '';
  await el.updateComplete;
  expect(
    el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')
  ).to.equal('');
});

it('renders a neutral error message and announces only later errors from light DOM', async () => {
  const el = (await fixture(
    html`<lr-retrieval-results
      error-text="Retrieval failed"
      .chunks=${chunks}
    ></lr-retrieval-results>`
  )) as LyraRetrievalResults;
  await el.updateComplete;
  const alert = el.shadowRoot!.querySelector('[part="error"]')!;
  expect(alert.getAttribute('role')).to.be.null;
  expect(alert.textContent).to.include('Retrieval failed');
  expect(el.shadowRoot!.querySelector('[part="row"]') == null).to.be.true;
  const sink = () =>
    document.querySelector('[data-lr-live-region="assertive"]')!;
  expect(
    sink().children.length,
    'initial content is not replayed as an announcement'
  ).to.equal(0);

  el.errorText = 'A newer failure';
  await el.updateComplete;
  expect(sink().lastElementChild?.textContent).to.equal('A newer failure');

  const parent = el.parentElement!;
  el.remove();
  parent.append(el);
  await el.updateComplete;
  expect(
    sink().children.length,
    'reconnect does not replay the current error'
  ).to.equal(0);
});

it('announces the error it already presents on mount when announce is set', async () => {
  const el = (await fixture(
    html`<lr-retrieval-results
      announce
      error-text="Retrieval failed"
      .chunks=${chunks}
    ></lr-retrieval-results>`
  )) as LyraRetrievalResults;
  await settleInitialAnnouncement(el);
  expect(el.announce, 'announce reflects the authored attribute').to.equal(
    true
  );
  expect(el.getAttribute('announce')).to.equal('');
  expect(
    Array.from(sinkOf('assertive').children, (child) => child.textContent)
  ).to.deep.equal(['Retrieval failed']);
  expect(
    sinkOf('polite').children.length,
    'an error state is announced assertively and only once'
  ).to.equal(0);
  await expect(el).to.be.accessible();
});

it('announces the settled empty state it already presents on mount when announce is set', async () => {
  const el = (await fixture(
    html`<lr-retrieval-results announce></lr-retrieval-results>`
  )) as LyraRetrievalResults;
  await settleInitialAnnouncement(el);
  expect(
    Array.from(sinkOf('polite').children, (child) => child.textContent)
  ).to.deep.equal(['No chunks retrieved']);
  expect(
    sinkOf('assertive').children.length,
    'there is no error state to announce'
  ).to.equal(0);
});

it('keeps an announce results panel that is still loading silent on mount', async () => {
  const el = (await fixture(
    html`<lr-retrieval-results announce loading></lr-retrieval-results>`
  )) as LyraRetrievalResults;
  await settleInitialAnnouncement(el);
  expect(
    sinkOf('polite').children.length,
    'an empty result set is not settled while loading'
  ).to.equal(0);
});

it('keeps an announce results panel with chunks silent on mount', async () => {
  const el = (await fixture(
    html`<lr-retrieval-results announce .chunks=${chunks}></lr-retrieval-results>`
  )) as LyraRetrievalResults;
  await settleInitialAnnouncement(el);
  expect(
    sinkOf('polite').children.length,
    'rendered results are read in document order, not announced'
  ).to.equal(0);
});

it('keeps mount silent while announce is unset, with later transitions still announced', async () => {
  const el = (await fixture(
    html`<lr-retrieval-results
      error-text="Retrieval failed"
    ></lr-retrieval-results>`
  )) as LyraRetrievalResults;
  await settleInitialAnnouncement(el);
  expect(el.announce, 'announce defaults to false').to.equal(false);
  expect(el.hasAttribute('announce')).to.equal(false);
  expect(
    sinkOf('assertive').children.length,
    'an unannounced results panel stays silent on mount'
  ).to.equal(0);

  el.errorText = 'A newer failure';
  await el.updateComplete;
  expect(
    Array.from(sinkOf('assertive').children, (child) => child.textContent)
  ).to.deep.equal(['A newer failure']);
});

it('does not replay the initial announcement when an announce results panel reconnects', async () => {
  const el = (await fixture(
    html`<lr-retrieval-results
      announce
      error-text="Retrieval failed"
    ></lr-retrieval-results>`
  )) as LyraRetrievalResults;
  await settleInitialAnnouncement(el);
  expect(sinkOf('assertive').children.length).to.equal(1);

  const parent = el.parentElement!;
  el.remove();
  parent.append(el);
  await settleInitialAnnouncement(el);
  expect(
    sinkOf('assertive').children.length,
    'reconnect stages the existing error again rather than replaying it'
  ).to.equal(0);
});

// 9.0.0 renamed `error` -> `errorText`/`error-text`, matching the sibling `<lr-retrieval-search>`
// (and the 25 other components that already spell this member that way).
it('exposes caller-supplied failure text only as errorText; the removed `error` spelling is inert', async () => {
  const originalWarn = console.warn;
  console.warn = () => {};
  let el: LyraRetrievalResults;
  try {
    el = (await fixture(
      html`<lr-retrieval-results
        error="Legacy failure"
        .chunks=${chunks}
      ></lr-retrieval-results>`
    )) as LyraRetrievalResults;
  } finally {
    console.warn = originalWarn;
  }
  await el.updateComplete;
  expect('error' in el).to.equal(false);
  expect(el.shadowRoot!.querySelectorAll('[part="error"]').length).to.equal(0);
  expect(
    el.shadowRoot!.querySelectorAll('[part="row"]').length
  ).to.be.greaterThan(0);

  el.errorText = 'Current failure';
  await el.updateComplete;
  expect(
    el.shadowRoot!.querySelector('[part="error"]')?.textContent
  ).to.include('Current failure');
});

it('renders one row per chunk (unsorted input), sorted descending by score by default', async () => {
  const el = (await fixture(
    html`<lr-retrieval-results></lr-retrieval-results>`
  )) as LyraRetrievalResults;
  el.chunks = chunks; // c1 (0.6), c2 (0.92), c3 (0.2) -- deliberately not pre-sorted
  await el.updateComplete;
  const rows = flatRows(el);
  expect(rows.length).to.equal(3);
  const firstInspector = rows[0]!.querySelector(
    'lr-chunk-inspector'
  ) as LyraChunkInspector;
  expect(firstInspector.chunks[0]!.id).to.equal('c2'); // highest score (0.92) first
});

it('preserves given order when sort="none"', async () => {
  const el = (await fixture(
    html`<lr-retrieval-results sort="none"></lr-retrieval-results>`
  )) as LyraRetrievalResults;
  el.chunks = [chunks[2]!, chunks[0]!, chunks[1]!];
  await el.updateComplete;
  const rows = flatRows(el);
  const ids = rows.map(
    (r) =>
      (r.querySelector('lr-chunk-inspector') as LyraChunkInspector).chunks[0]!
        .id
  );
  expect(ids).to.deep.equal(['c3', 'c1', 'c2']);
});

it('omits blank and later-duplicate chunk ids first-wins before sorting', async () => {
  const el = (await fixture(
    html`<lr-retrieval-results></lr-retrieval-results>`
  )) as LyraRetrievalResults;
  el.chunks = [
    {
      id: '',
      text: 'empty id',
      score: 1,
      source: { id: 's0', name: 'invalid.pdf' },
    },
    {
      id: 'dup',
      text: 'low score copy',
      score: 0.3,
      source: { id: 's1', name: 'a.pdf' },
    },
    {
      id: 'dup',
      text: 'high score copy',
      score: 0.8,
      source: { id: 's1', name: 'a.pdf' },
    },
    {
      id: '   ',
      text: 'blank id',
      score: 1,
      source: { id: 's0', name: 'invalid.pdf' },
    },
  ];
  await el.updateComplete;
  const rows = flatRows(el);
  expect(rows.length).to.equal(1);
  const inspector = rows[0]!.querySelector(
    'lr-chunk-inspector'
  ) as LyraChunkInspector;
  expect(inspector.chunks[0]!.text).to.equal('low score copy');
});

it('omits valid-id chunks whose nested source record is malformed', async () => {
  const el = (await fixture(
    html`<lr-retrieval-results></lr-retrieval-results>`
  )) as LyraRetrievalResults;
  (el as unknown as { chunks: unknown }).chunks = [
    { id: 'missing-source', text: 'bad', score: 0.8 },
    chunks[0],
  ];
  await el.updateComplete;

  expect(el.shadowRoot!.querySelectorAll('[part="row"]')).to.have.length(1);
  expect(
    (el.shadowRoot!.querySelector('lr-chunk-inspector') as LyraChunkInspector)
      .chunks
  ).to.have.length(1);
});

it('uses finite normalized scores when sorting hostile result data', async () => {
  const el = (await fixture(
    html`<lr-retrieval-results></lr-retrieval-results>`
  )) as LyraRetrievalResults;
  el.chunks = [
    {
      id: 'high',
      text: 'invalid copy',
      score: Number.NaN,
      source: { id: 's1', name: 'a.pdf' },
    },
    {
      id: 'dup',
      text: 'clamped copy',
      score: 2,
      source: { id: 's1', name: 'a.pdf' },
    },
    { id: 'low', text: 'low', score: -1, source: { id: 's2', name: 'b.pdf' } },
  ];
  await el.updateComplete;
  const inspectors = [...el.shadowRoot!.querySelectorAll('lr-chunk-inspector')];
  expect(inspectors[0]!.chunks[0]!.text).to.equal('clamped copy');
  expect(
    inspectors[0]!.shadowRoot!.querySelector('[part~="score"]')!.textContent
  ).to.include('100%');
  expect(
    inspectors[1]!.shadowRoot!.querySelector('[part~="score"]')!.textContent
  ).to.include('0%');
});

it('retains non-finite numeric scores for the existing finite display normalization', async () => {
  const el = await fixture<LyraRetrievalResults>(html`
    <lr-retrieval-results sort="none"></lr-retrieval-results>
  `);
  el.chunks = [
    {
      id: 'non-finite',
      text: 'Still renderable',
      score: Number.POSITIVE_INFINITY,
      source: { id: 'source-a', name: 'Source A' },
    },
    {
      id: 'neighbor',
      text: 'Valid neighbor',
      score: 0.5,
      source: { id: 'source-b', name: 'Source B' },
    },
  ];
  await el.updateComplete;

  const inspectors = [
    ...el.shadowRoot!.querySelectorAll<LyraChunkInspector>(
      'lr-chunk-inspector'
    ),
  ];
  expect(inspectors.map((inspector) => inspector.chunks[0]!.id)).to.deep.equal([
    'non-finite',
    'neighbor',
  ]);
  expect(
    inspectors[0]!.shadowRoot!.querySelector('[part~="score"]')!.textContent
  ).to.include('0%');
});

it('refreshes localized source-group fallback labels after a runtime strings change', async () => {
  const el = await fixture<LyraRetrievalResults>(html`
    <lr-retrieval-results
      grouping="source"
      .chunks=${[
        {
          id: 'chunk',
          text: 'Grounded text',
          score: 0.8,
          source: { id: 'source', name: '' },
        },
      ]}
    ></lr-retrieval-results>
  `);
  const virtual = el.shadowRoot!.querySelector(
    'lr-virtual-list'
  ) as HTMLElement & {
    groups: readonly { label: string }[];
  };
  expect(virtual.groups[0]?.label).to.equal('Untitled source');

  el.strings = { untitledSource: 'Source sans titre' };
  await el.updateComplete;
  expect(virtual.groups[0]?.label).to.equal('Source sans titre');
});

it('keeps first-wins identity when withoutDedupe is set', async () => {
  const el = (await fixture(
    html`<lr-retrieval-results .withoutDedupe=${true}></lr-retrieval-results>`
  )) as LyraRetrievalResults;
  el.chunks = [
    { id: 'dup', text: 'a', score: 0.3, source: { id: 's1', name: 'a.pdf' } },
    { id: 'dup', text: 'b', score: 0.8, source: { id: 's1', name: 'a.pdf' } },
  ];
  await el.updateComplete;
  expect(flatRows(el).length).to.equal(1);
  expect(
    (flatRows(el)[0]!.querySelector('lr-chunk-inspector') as LyraChunkInspector)
      .chunks[0]!.text
  ).to.equal('a');
});

it('keeps first-wins identity when without-dedupe is set as a plain HTML attribute', async () => {
  const el = (await fixture(
    html`<lr-retrieval-results without-dedupe></lr-retrieval-results>`
  )) as LyraRetrievalResults;
  expect(el.withoutDedupe).to.be.true;
  el.chunks = [
    { id: 'dup', text: 'a', score: 0.3, source: { id: 's1', name: 'a.pdf' } },
    { id: 'dup', text: 'b', score: 0.8, source: { id: 's1', name: 'a.pdf' } },
  ];
  await el.updateComplete;
  expect(flatRows(el).length).to.equal(1);
});

it('renders through the internal virtual-list once the canonical count exceeds virtualizeAt', async () => {
  const many: RetrievalChunk[] = Array.from({ length: 5 }, (_, i) => ({
    id: `m${i}`,
    text: `chunk ${i}`,
    score: 0.5,
    source: { id: 's1', name: 'a.pdf' },
  }));
  const el = (await fixture(
    html`<lr-retrieval-results virtualize-at="3"></lr-retrieval-results>`
  )) as LyraRetrievalResults;
  el.chunks = many;
  await el.updateComplete;
  expect(vlist(el)).to.exist;
  expect(vlist(el).items.length).to.equal(5);
});

it('keeps the retrieval virtual-list key callback stable across a selection-only update', async () => {
  const el = await fixture<LyraRetrievalResults>(
    html`<lr-retrieval-results virtualize-at="1"></lr-retrieval-results>`,
  );
  el.chunks = chunks;
  await el.updateComplete;
  const list = vlist(el);
  const keyFunction = list.keyFunction;

  el.selectedChunkIds = ['c1'];
  await el.updateComplete;
  await list.updateComplete;

  expect(list.keyFunction).to.equal(keyFunction);
});

it('refreshes virtual result rows without offset rebuilds for controlled state updates while chunk data reconciles', async () => {
  const el = await fixture<LyraRetrievalResults>(
    html`<lr-retrieval-results virtualize-at="1"></lr-retrieval-results>`,
  );
  el.chunks = chunks;
  await el.updateComplete;
  const list = vlist(el);
  list.rowHeight = 24;
  await list.updateComplete;
  await waitUntil(
    () => list.shadowRoot!.querySelector('lr-checkbox[data-chunk-id="c1"]') != null,
    'virtual rows rendered'
  );
  const items = list.items;
  const rebuilds = recordVirtualListOffsetRebuilds(list);
  try {
    const selectedCheckbox = (): LyraCheckbox =>
      list.shadowRoot!.querySelector<LyraCheckbox>('lr-checkbox[data-chunk-id="c1"]')!;
    expect(selectedCheckbox().checked).to.equal(false);

    el.selectedChunkIds = ['c1'];
    await el.updateComplete;
    await list.updateComplete;

    expect(rebuilds.count(), JSON.stringify(rebuilds.updates())).to.equal(0);
    expect(list.items).to.equal(items);
    expect(selectedCheckbox().checked).to.equal(true);

    el.presentation = 'compact';
    await el.updateComplete;
    await list.updateComplete;

    const inspector = list.shadowRoot!.querySelector<LyraChunkInspector>(
      'lr-chunk-inspector[data-chunk-id="c1"]',
    )!;
    expect(inspector.size).to.equal('s');
    expect(rebuilds.count()).to.equal(0);
    expect(list.items).to.equal(items);

    el.chunks = [
      ...chunks,
      {
        id: 'c4',
        text: 'A newly arrived chunk still reconciles the virtualized source.',
        score: 0.4,
        source: { id: 's3', name: 'new-source.pdf' },
      },
    ];
    await el.updateComplete;
    await list.updateComplete;

    expect(rebuilds.count()).to.equal(1);
    expect(list.items).to.not.equal(items);
    expect((list.items as RetrievalChunk[]).some((chunk) => chunk.id === 'c4')).to.equal(true);
  } finally {
    rebuilds.restore();
  }
});

it('stays in flat (non-virtualized) mode below the virtualizeAt threshold', async () => {
  const el = (await fixture(
    html`<lr-retrieval-results></lr-retrieval-results>`
  )) as LyraRetrievalResults;
  el.chunks = chunks;
  await el.updateComplete;
  expect(vlist(el) == null).to.be.true;
  expect(flatRows(el).length).to.equal(3);
});

it("forwards lr-chunk-open from a row's lr-chunk-inspector, and never leaks the original alongside the re-emit", async () => {
  const el = (await fixture(
    html`<lr-retrieval-results></lr-retrieval-results>`
  )) as LyraRetrievalResults;
  el.chunks = [chunks[0]!];
  await el.updateComplete;
  const events: CustomEvent[] = [];
  el.addEventListener('lr-chunk-open', (e) => events.push(e as CustomEvent));
  // [part="open-button"] lives inside the nested <lr-chunk-inspector>'s own shadow root.
  const inspector = el.shadowRoot!.querySelector(
    'lr-chunk-inspector'
  ) as LyraChunkInspector;
  (
    inspector.shadowRoot!.querySelector(
      '[part="open-button"]'
    ) as HTMLButtonElement
  ).click();
  await el.updateComplete;
  expect(
    events.length,
    'exactly one lr-chunk-open must reach the host, not the re-emit plus the leaked original from lr-chunk-inspector'
  ).to.equal(1);
  expect(events[0]!.detail).to.deep.equal({ chunkId: 'c1', sourceId: 's1' });
});

it('suppresses the raw child checkbox change event after consuming it', async () => {
  const el = (await fixture(
    html`<lr-retrieval-results></lr-retrieval-results>`
  )) as LyraRetrievalResults;
  el.chunks = [chunks[0]!];
  await el.updateComplete;
  let leaked = 0;
  el.addEventListener('lr-change', () => leaked++);
  el.shadowRoot!.querySelector('lr-checkbox')!.dispatchEvent(
    new CustomEvent('lr-change', {
      detail: { checked: true },
      bubbles: true,
      composed: true,
    })
  );
  await el.updateComplete;
  expect(leaked).to.equal(0);
});

it('carries a retrieval locator through to lr-chunk-open and derives its visible page', async () => {
  const el = (await fixture(
    html`<lr-retrieval-results></lr-retrieval-results>`
  )) as LyraRetrievalResults;
  const locator = { kind: 'page' as const, page: 7 };
  el.chunks = [{ ...chunks[0]!, locator }];
  await el.updateComplete;
  const inspector = el.shadowRoot!.querySelector(
    'lr-chunk-inspector'
  ) as LyraChunkInspector;
  expect(inspector.chunks[0]!.anchor).to.deep.equal(locator);
  expect(inspector.chunks[0]!.page).to.equal(7);
  const pending = oneEvent(el, 'lr-chunk-open');
  (
    inspector.shadowRoot!.querySelector(
      '[part="open-button"]'
    ) as HTMLButtonElement
  ).click();
  expect((await pending).detail).to.deep.equal({
    chunkId: 'c1',
    sourceId: 's1',
    anchor: locator,
  });
});

it('forwards activeChunkId to flat rows and the virtual list identity owner', async () => {
  const flat = (await fixture(
    html`<lr-retrieval-results active-chunk-id="c2"></lr-retrieval-results>`
  )) as LyraRetrievalResults;
  flat.chunks = chunks;
  await flat.updateComplete;
  const currentInspector = flatRows(flat)
    .map((row) => row.querySelector('lr-chunk-inspector') as LyraChunkInspector)
    .find((inspector) => inspector.chunks[0]?.id === 'c2')!;
  await currentInspector.updateComplete;
  expect(currentInspector.activeChunkId).to.equal('c2');
  expect(
    currentInspector
      .shadowRoot!.querySelector('[part~="chunk"]')!
      .getAttribute('aria-current')
  ).to.equal('true');

  const virtualized = (await fixture(
    html`<lr-retrieval-results
      active-chunk-id="c2"
      virtualize-at="1"
    ></lr-retrieval-results>`
  )) as LyraRetrievalResults;
  virtualized.chunks = chunks;
  await virtualized.updateComplete;
  expect(vlist(virtualized).activeItemId).to.equal('c2');
});

it('is accessible with a populated, selectable, metadata-carrying result set', async () => {
  const el = (await fixture(
    html`<lr-retrieval-results></lr-retrieval-results>`
  )) as LyraRetrievalResults;
  el.chunks = chunks;
  el.selectedChunkIds = ['c1'];
  await el.updateComplete;
  await expect(el).to.be.accessible();
});

it('moves focus to the closest surviving result when controlled chunks remove the focused row', async () => {
  const el = (await fixture(
    html`<lr-retrieval-results
      .chunks=${chunks}
      sort="none"
    ></lr-retrieval-results>`
  )) as LyraRetrievalResults;
  const secondCheckbox = flatRows(el)[1]!.querySelector(
    'lr-checkbox'
  ) as LyraCheckbox;
  secondCheckbox.focus();
  expect(el.shadowRoot!.activeElement?.tagName).to.equal('LR-CHECKBOX');

  el.chunks = [chunks[0]!, chunks[2]!];
  await el.updateComplete;
  await nextFrame();

  expect(el.shadowRoot!.activeElement?.tagName).to.equal('LR-CHECKBOX');
  expect(el.shadowRoot!.activeElement?.getAttribute('data-chunk-id')).to.equal(
    'c3'
  );
});

it('repairs focus to a surviving checkbox whose caller-provided ID is base', async () => {
  const remove = { ...chunks[0]!, id: 'remove' };
  const base = { ...chunks[1]!, id: 'base' };
  const el = await fixture<LyraRetrievalResults>(html`
    <lr-retrieval-results .chunks=${[remove, base]} sort="none"></lr-retrieval-results>
  `);
  await focusByKeyboard(flatRows(el)[0]!.querySelector<LyraCheckbox>('lr-checkbox')!);
  el.chunks = [base];
  await el.updateComplete;
  await nextFrame();
  expect(el.shadowRoot!.activeElement?.getAttribute('data-chunk-id')).to.equal('base');
});

it('moves focus to the stable base when a controlled transition removes every result action', async () => {
  const el = (await fixture(
    html`<lr-retrieval-results
      .chunks=${chunks}
      sort="none"
    ></lr-retrieval-results>`
  )) as LyraRetrievalResults;
  const firstCheckbox = flatRows(el)[0]!.querySelector(
    'lr-checkbox'
  ) as LyraCheckbox;
  firstCheckbox.focus();

  el.errorText = 'Unavailable';
  await el.updateComplete;
  await nextFrame();

  expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('base');
  expect(
    (el.shadowRoot!.activeElement as HTMLElement | null)?.tabIndex
  ).to.equal(-1);
});

it('recovers virtualized inspector focus from rendered rows when the controlled-ID cache is unavailable', async () => {
  const el = (await fixture(
    html`<lr-retrieval-results
      grouping="source"
      sort="none"
      without-selection
      .chunks=${chunks}
    ></lr-retrieval-results>`
  )) as LyraRetrievalResults;
  await el.updateComplete;
  const list = vlist(el);
  await list.updateComplete;
  await nextFrame();

  const focusedInspector = list.shadowRoot!.querySelector(
    'lr-chunk-inspector[data-chunk-id="c2"]'
  ) as LyraChunkInspector;
  await focusedInspector.updateComplete;
  const focusedAction = focusedInspector.shadowRoot!.querySelector(
    '[part="open-button"]'
  ) as HTMLButtonElement;
  focusedAction.focus();

  // The previous row projection is cached. Its fallback must derive identities from the virtual list's
  // shadow DOM, then restore focus to the nearest surviving inspector action.
  (
    el as unknown as { processedChunksCache?: unknown }
  ).processedChunksCache = undefined;
  el.chunks = [chunks[0]!, chunks[2]!];
  await el.updateComplete;
  await list.updateComplete;
  await nextFrame();

  const restoredInspector = list.shadowRoot!.querySelector(
    'lr-chunk-inspector[data-chunk-id="c3"]'
  ) as LyraChunkInspector;
  await restoredInspector.updateComplete;
  expect(
    restoredInspector.shadowRoot!.activeElement?.getAttribute('part')
  ).to.equal('open-button');
});

/** Detaches `host` the first time `target.updateComplete` is read, then restores the prototype
 *  getter, so the focus restore that awaits it resumes on a disconnected panel. */
function detachOnNextUpdateComplete(target: HTMLElement, host: HTMLElement): () => boolean {
  let detached = false;
  Object.defineProperty(target, 'updateComplete', { configurable: true, get() {
    delete (target as { updateComplete?: unknown }).updateComplete;
    detached = true;
    host.remove();
    return (target as unknown as { updateComplete: Promise<unknown> }).updateComplete;
  } });
  return () => detached;
}

for (const stage of ['panel', 'virtual list', 'inspector'] as const) {
  it(`does not restore focus into a panel detached while its ${stage} settles`, async () => {
    const el = (await fixture(
      html`<lr-retrieval-results
        grouping="source"
        sort="none"
        without-selection
        .chunks=${chunks}
      ></lr-retrieval-results>`
    )) as LyraRetrievalResults;
    const parent = el.parentNode!;
    const list = vlist(el);
    await list.updateComplete;
    await nextFrame();
    const focusedInspector = list.shadowRoot!.querySelector(
      'lr-chunk-inspector[data-chunk-id="c2"]'
    ) as LyraChunkInspector;
    await focusedInspector.updateComplete;
    (focusedInspector.shadowRoot!.querySelector('[part="open-button"]') as HTMLButtonElement).focus();
    const survivor = list.shadowRoot!.querySelector(
      'lr-chunk-inspector[data-chunk-id="c3"]'
    ) as LyraChunkInspector;
    const detached = detachOnNextUpdateComplete(
      stage === 'panel' ? el : stage === 'virtual list' ? list : survivor, el
    );
    try {
      el.chunks = [chunks[0]!, chunks[2]!];
      await waitUntil(detached, 'the focus restore reached its awaited update');
      await nextFrame();
      expect(el.isConnected).to.equal(false);
      expect(survivor.shadowRoot!.activeElement === null).to.equal(true);
      expect(el.shadowRoot!.activeElement === null).to.equal(true);
    } finally {
      if (!el.isConnected) parent.appendChild(el);
    }
    await el.updateComplete;
    expect(list.shadowRoot!.querySelectorAll('lr-chunk-inspector').length).to.equal(2);
  });
}

it('keeps focus on a surviving virtualized inspector action through a controlled reorder', async () => {
  const el = (await fixture(
    html`<lr-retrieval-results
      grouping="source"
      sort="none"
      without-selection
      .chunks=${chunks}
    ></lr-retrieval-results>`
  )) as LyraRetrievalResults;
  await el.updateComplete;
  const list = vlist(el);
  await list.updateComplete;
  await nextFrame();

  const inspector = list.shadowRoot!.querySelector(
    'lr-chunk-inspector[data-chunk-id="c2"]'
  ) as LyraChunkInspector;
  await inspector.updateComplete;
  (
    inspector.shadowRoot!.querySelector(
      '[part="open-button"]'
    ) as HTMLButtonElement
  ).focus();

  el.chunks = [chunks[2]!, chunks[1]!, chunks[0]!];
  await el.updateComplete;
  await list.updateComplete;
  await nextFrame();

  const survivingInspector = list.shadowRoot!.querySelector(
    'lr-chunk-inspector[data-chunk-id="c2"]'
  ) as LyraChunkInspector;
  await survivingInspector.updateComplete;
  expect(
    survivingInspector.shadowRoot!.activeElement?.getAttribute('part')
  ).to.equal('open-button');
});

it('renders non-serializable metadata through a safe string fallback', async () => {
  const cyclic: { self?: unknown } = {};
  cyclic.self = cyclic;
  const el = (await fixture(
    html`<lr-retrieval-results></lr-retrieval-results>`
  )) as LyraRetrievalResults;
  el.chunks = [{ ...chunks[0]!, metadata: { diagnostic: cyclic } }];
  await el.updateComplete;

  const metadataValue = el.shadowRoot!.querySelector('[part="metadata-value"]');
  expect(metadataValue?.textContent).to.equal('{self: The value is invalid.}');
});

it('is accessible while grouped and virtualized', async () => {
  const el = (await fixture(
    html`<lr-retrieval-results grouping="source"></lr-retrieval-results>`
  )) as LyraRetrievalResults;
  el.chunks = chunks;
  await el.updateComplete;
  await nextFrame();
  await expect(el).to.be.accessible();
});

it('applies a .strings override for the reused empty-state key', async () => {
  const el = (await fixture(
    html`<lr-retrieval-results
      .strings=${{ chunkInspectorEmpty: 'Texte vide' }}
    ></lr-retrieval-results>`
  )) as LyraRetrievalResults;
  await el.updateComplete;
  expect(
    el.shadowRoot!.querySelector('[part="empty"]')!.getAttribute('heading')
  ).to.equal('Texte vide');
});

it('localizes the whole row-selection accessible name instead of concatenating translated fragments', async () => {
  const el = (await fixture(html`
    <lr-retrieval-results
      .strings=${{ retrievalResultsSelectRowOrdinal: 'Choisir le résultat {index} sur {total}, « {label} »' }}
    ></lr-retrieval-results>
  `)) as LyraRetrievalResults;
  el.chunks = chunks;
  await el.updateComplete;

  const checkbox = flatRows(el)[0]!.querySelector(
    'lr-checkbox'
  ) as LyraCheckbox;
  expect(checkbox.getAttribute('aria-label')).to.equal(
    'Choisir le résultat 1 sur 3, « curie-bio.pdf »'
  );
  const inspector = flatRows(el)[0]!.querySelector('lr-chunk-inspector') as LyraChunkInspector;
  await inspector.updateComplete;
  expect(inspector.shadowRoot!.querySelector('[part="open-button"]')!.getAttribute('aria-label')).to.include('Result 1 of 3');
});

it('renders and lets selection work under dir="rtl"', async () => {
  const el = (await fixture(
    html`<lr-retrieval-results dir="rtl"></lr-retrieval-results>`
  )) as LyraRetrievalResults;
  el.chunks = chunks;
  await el.updateComplete;
  const rows = flatRows(el);
  expect(rows.length).to.equal(3);
  const checkbox = rows[0]!.querySelector('lr-checkbox') as LyraCheckbox;
  const listener = oneEvent(el, 'lr-selection-change');
  clickCheckbox(checkbox);
  const event = (await listener) as CustomEvent<SelectionDetail>;
  expect(event.detail.selectedChunkIds.length).to.equal(1);
});

it('can shrink to a 320px allocation without overflowing its host box', async () => {
  const container = document.createElement('div');
  container.style.inlineSize = '320px';
  const el = (await fixture(
    html`<lr-retrieval-results></lr-retrieval-results>`,
    { parentNode: container }
  )) as LyraRetrievalResults;
  el.chunks = chunks;
  await el.updateComplete;
  expect((el as HTMLElement).getBoundingClientRect().width).to.be.at.most(320);
  expect(flatRows(el).length).to.equal(3);
});

it('walks from a foreign-realm shadow descendant to its chunk host', async () => {
  const el = (await fixture(
    html`<lr-retrieval-results></lr-retrieval-results>`
  )) as LyraRetrievalResults;
  const iframe = document.createElement('iframe');
  document.body.append(iframe);
  try {
    const host = iframe.contentDocument!.createElement('article');
    host.setAttribute('data-chunk-id', 'foreign-chunk');
    const shadow = host.attachShadow({ mode: 'open' });
    const action = iframe.contentDocument!.createElement('button');
    shadow.append(action);
    expect(
      shadow instanceof ShadowRoot,
      'fixture really crosses constructor realms'
    ).to.equal(false);

    const anchor = (
      el as unknown as {
        chunkAnchor(start: Element | null): Element | null;
      }
    ).chunkAnchor(action);
    expect(anchor?.getAttribute('data-chunk-id')).to.equal('foreign-chunk');
  } finally {
    iframe.remove();
  }
});

it('announces the first error that arrives after the element was moved', async () => {
  const el = (await fixture(html`<lr-retrieval-results announce></lr-retrieval-results>`)) as LyraRetrievalResults;
  await el.updateComplete;
  const parent = el.parentElement!;
  el.remove();
  parent.append(el);
  await el.updateComplete;
  el.errorText = 'Failure after the move';
  await el.updateComplete;
  const sink = document.querySelector('[data-lr-live-region="assertive"]')!;
  expect(sink.lastElementChild?.textContent).to.equal('Failure after the move');
});

it('keeps focus inside the component when the focused Load more button is replaced by the spinner', async () => {
  const el = (await fixture(html`<lr-retrieval-results has-more .chunks=${chunks}></lr-retrieval-results>`)) as LyraRetrievalResults;
  await el.updateComplete;
  const button = el.shadowRoot!.querySelector('[part="load-more"]') as HTMLButtonElement;
  await focusByKeyboard(button);
  expect(el.shadowRoot!.activeElement === button).to.equal(true);
  el.loading = true;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="load-more"]') == null).to.equal(true);
  const active = el.shadowRoot!.activeElement ?? (document.activeElement === el ? el : null);
  expect(active, 'focus is not dropped to body').to.not.equal(null);
});

it('isolates caller metadata keys and values under an RTL host', async () => {
  const el = (await fixture(html`<lr-retrieval-results dir="rtl"></lr-retrieval-results>`)) as LyraRetrievalResults;
  el.chunks = [chunks[1]!];
  await el.updateComplete;
  const isolated = (part: string): string | null => {
    const node = el.shadowRoot!.querySelector(`[part="${part}"] > bdi`);
    return node ? `${node.getAttribute('dir')}:${node.textContent}` : null;
  };
  expect(isolated('metadata-term')).to.equal('auto:author');
  expect(isolated('metadata-value')).to.equal('auto:M. Curie');
});
