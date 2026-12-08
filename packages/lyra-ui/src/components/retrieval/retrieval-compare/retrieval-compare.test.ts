import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { expectLabelInName, reviewComponentLabels } from '../../../../test/reviewed-labels.js';
import { resolvedInShadow } from '../../../../test/shadow-style.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import type { RetrievalChunk } from '../../../ai/types.js';
import '../../lr-retrieval-compare.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraRetrievalCompare, RetrievalComparisonSet } from '../../lr-retrieval-compare.js';

function chunk(id: string, score: number, rank?: number): RetrievalChunk {
  return {
    id,
    text: `Text for ${id}`,
    score,
    rank,
    source: { id: `source-${id}`, name: `Source ${id}` },
    scores: { dense: score - 0.1, sparse: score - 0.2, final: score },
  };
}

const sets: RetrievalComparisonSet[] = [
  { id: 'baseline', label: 'Baseline', chunks: [chunk('a', 0.8, 2), chunk('b', 0.9, 1)] },
  { id: 'reranked', label: 'Reranked', chunks: [chunk('a', 0.95, 1), chunk('c', 0.7, 2)] },
];

// Locale/numbering fixtures intentionally use English fallback text.
expectLocaleFallback('ar-u-nu-arab', [
  'retrievalCompareLabel',
  'retrievalCompareOverlap',
  'retrievalCompareRank',
  'retrievalCompareDenseScore',
  'retrievalCompareSparseScore',
  'retrievalCompareRerankScore',
  'retrievalCompareFinalScore',
]);
it('sorts explicit ranks, reports overlap, and shows score breakdowns', async () => {
  const el = (await fixture(html`<lr-retrieval-compare .sets=${sets}></lr-retrieval-compare>`)) as LyraRetrievalCompare;
  const firstColumn = el.shadowRoot!.querySelector('[part="set"]')!;
  expect(firstColumn.querySelector('[part="chunk-title"]')!.textContent).to.contain('Source b');
  expect(el.shadowRoot!.querySelector('[part="overlap"]')!.textContent).to.contain('33');
  expect(el.shadowRoot!.textContent).to.contain('Dense');
  expect(el.shadowRoot!.textContent).to.contain('Sparse');
});

it('uses the chunk score as the final breakdown when optional score details are absent', async () => {
  const bareChunk: RetrievalChunk = {
    id: 'bare',
    text: 'No provider breakdown',
    score: 0.75,
    source: { id: 'source-bare', name: 'Bare source' },
  };
  const el = await fixture<LyraRetrievalCompare>(html`
    <lr-retrieval-compare
      .sets=${[{ id: 'bare-set', label: 'Bare results', chunks: [bareChunk] }]}
    ></lr-retrieval-compare>
  `);
  const scores = el.shadowRoot!.querySelector('[part="scores"]')!;

  expect(scores.querySelectorAll('[part="score"]')).to.have.lengthOf(1);
  expect(scores.textContent).to.contain('Final');
  expect(scores.textContent).to.contain('75%');
});

it('omits valid-id chunks whose nested source record is malformed', async () => {
  const el = (await fixture(html`
    <lr-retrieval-compare
      .sets=${[
        {
          id: 'mixed',
          label: 'Mixed',
          chunks: [
            { id: 'missing-source', text: 'bad', score: 0.8 },
            chunk('valid', 0.7),
          ],
        },
      ]}
    ></lr-retrieval-compare>
  `)) as LyraRetrievalCompare;

  expect(el.shadowRoot!.querySelectorAll('[part="chunk"]')).to.have.length(1);
  expect(el.shadowRoot!.textContent).to.contain('Source valid');
  expect(el.shadowRoot!.textContent).to.not.contain('missing-source');
});

it('honors top-k and emits the full selected set/chunk pair', async () => {
  const el = (await fixture(html`<lr-retrieval-compare .sets=${sets} top-k="1"></lr-retrieval-compare>`)) as LyraRetrievalCompare;
  expect(el.shadowRoot!.querySelectorAll('[part="chunk"]').length).to.equal(2);
  const pending = oneEvent(el, 'lr-chunk-select');
  (el.shadowRoot!.querySelector('[part="chunk"]') as HTMLButtonElement).click();
  const detail = (await pending).detail;
  const typedChunkId: string = detail.chunkId;
  const typedSourceId: string = detail.sourceId;
  expect([typedChunkId, typedSourceId]).to.deep.equal([sets[0]!.chunks[1]!.id, sets[0]!.chunks[1]!.source.id]);
  expect(detail).to.deep.equal({
    setId: 'baseline',
    chunk: sets[0]!.chunks[1],
    chunkId: sets[0]!.chunks[1]!.id,
    sourceId: sets[0]!.chunks[1]!.source.id,
  });
});

it('uses one roving tab stop per result set while keeping chunk activation intact', async () => {
  const el = (await fixture(html`<lr-retrieval-compare .sets=${sets}></lr-retrieval-compare>`)) as LyraRetrievalCompare;
  const columns = [...el.shadowRoot!.querySelectorAll('[part="set"]')];
  const first = [...columns[0]!.querySelectorAll<HTMLButtonElement>('[part~="chunk"]')];
  const second = [...columns[1]!.querySelectorAll<HTMLButtonElement>('[part~="chunk"]')];
  expect(first.map((button) => button.tabIndex)).to.deep.equal([0, -1]);
  expect(second.map((button) => button.tabIndex)).to.deep.equal([0, -1]);
  await focusByKeyboard(first[0]!);
  first[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
  expect(el.shadowRoot!.activeElement === first[1]).to.equal(true);
  await el.updateComplete;
  expect(first.map((button) => button.tabIndex)).to.deep.equal([-1, 0]);
  expect(second.map((button) => button.tabIndex)).to.deep.equal([0, -1]);
});

it('leaves modified and unrelated keys on a result chunk to the browser', async () => {
  const el = (await fixture(html`<lr-retrieval-compare .sets=${sets}></lr-retrieval-compare>`)) as LyraRetrievalCompare;
  const first = [...el.shadowRoot!.querySelectorAll('[part="set"]')[0]!.querySelectorAll<HTMLButtonElement>('[part~="chunk"]')];
  await focusByKeyboard(first[0]!);
  for (const init of [{ key: 'End', shiftKey: false, altKey: true }, { key: 'ArrowRight' }]) {
    const event = new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true });
    first[0]!.dispatchEvent(event);
    expect(event.defaultPrevented, init.key).to.equal(false);
    expect(el.shadowRoot!.activeElement === first[0], init.key).to.equal(true);
  }
});

it('renders a localized empty state and remains accessible at populated state', async () => {
  const empty = (await fixture(
    html`<lr-retrieval-compare
      .strings=${{ retrievalCompareEmpty: 'Aucun résultat à comparer' }}
    ></lr-retrieval-compare>`,
  )) as LyraRetrievalCompare;
  expect(empty.shadowRoot!.querySelector('lr-empty')?.getAttribute('heading')).to.equal(
    'Aucun résultat à comparer',
  );
  const populated = (await fixture(html`<lr-retrieval-compare .sets=${sets}></lr-retrieval-compare>`)) as LyraRetrievalCompare;
  await expect(populated).shadowDom.to.be.accessible({ ignoredRules: ['label-content-name-mismatch'] });
  await expectLabelInName(populated, reviewComponentLabels(
    populated, 'lr-retrieval-compare', '[part~="chunk"]', '[part="chunk-rank"], [part="chunk-title"]',
    'Rank and source title label the result; text and scores are separately referenced descriptions.',
  ));
});

it('applies per-instance strings to the comparison region label', async () => {
  const el = (await fixture(html`<lr-retrieval-compare
    .strings=${{ retrievalCompareLabel: 'Localized retrieval comparison' }}
  ></lr-retrieval-compare>`)) as LyraRetrievalCompare;
  expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal(
    'Localized retrieval comparison',
  );
});

it('honors an explicitly empty label as genuinely empty, distinct from omitting it', async () => {
  const el = (await fixture(html`<lr-retrieval-compare .sets=${sets}></lr-retrieval-compare>`)) as LyraRetrievalCompare;
  expect(el.label).to.equal(undefined);
  expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal(
    'Retrieval comparison',
  );

  el.label = '';
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('');
});

it('keeps exactly one comparison owner across explicit-empty and dynamic host naming', async () => {
  const el = (await fixture(html`
    <lr-retrieval-compare aria-label="Author comparison" label="Result comparison" .sets=${sets}></lr-retrieval-compare>
  `)) as LyraRetrievalCompare;
  const region = () => el.shadowRoot!.querySelector('[part="base"]')!;
  expect(el.getAttribute('aria-label')).to.equal('Author comparison');
  expect(region().getAttribute('aria-label')).to.equal(null);
  expect(region().getAttribute('role')).to.equal(null);
  el.setAttribute('aria-label', '');
  await el.updateComplete;
  expect(el.getAttribute('aria-label')).to.equal('');
  expect(region().getAttribute('aria-label')).to.equal('');
  expect(region().getAttribute('role')).to.equal('region');
  el.setAttribute('aria-label', 'Revised comparison');
  await el.updateComplete;
  expect(el.getAttribute('aria-label')).to.equal('Revised comparison');
  expect(region().getAttribute('aria-label')).to.equal(null);
  expect(region().getAttribute('role')).to.equal(null);
});

it('uses instance-safe heading ids instead of caller set ids', async () => {
  const hostileSets: RetrievalComparisonSet[] = [
    { id: 'same id', label: 'First', chunks: [chunk('a', 0.8)] },
    { id: 'same id', label: 'Second', chunks: [chunk('b', 0.7)] },
  ];
  const first = (await fixture(
    html`<lr-retrieval-compare .sets=${hostileSets}></lr-retrieval-compare>`,
  )) as LyraRetrievalCompare;
  const second = (await fixture(
    html`<lr-retrieval-compare .sets=${hostileSets}></lr-retrieval-compare>`,
  )) as LyraRetrievalCompare;
  const headings = [
    ...first.shadowRoot!.querySelectorAll('[part="set-heading"]'),
    ...second.shadowRoot!.querySelectorAll('[part="set-heading"]'),
  ];
  const ids = headings.map((heading) => heading.id);
  expect(new Set(ids).size).to.equal(2);
  expect(ids.some((id) => id.includes('same id'))).to.be.false;
  for (const set of first.shadowRoot!.querySelectorAll('[part="set"]')) {
    expect(set.getAttribute('aria-labelledby')).to.equal(
      set.querySelector('[part="set-heading"]')!.id,
    );
  }
});

it('formats ranks with the effective locale', async () => {
  const el = (await fixture(
    html`<lr-retrieval-compare lang="ar-u-nu-arab" .sets=${sets}></lr-retrieval-compare>`,
  )) as LyraRetrievalCompare;
  expect(el.shadowRoot!.querySelector('[part="chunk-rank"]')!.textContent).to.contain('١');
});

it('lets the localized overlap template compose caller-supplied set labels', async () => {
  const el = (await fixture(
    html`<lr-retrieval-compare
      .sets=${sets}
      .strings=${{ retrievalCompareOverlap: 'Comparison: {right} / {left} ({percent})' }}
    ></lr-retrieval-compare>`,
  )) as LyraRetrievalCompare;
  expect(el.shadowRoot!.querySelector('[part="overlap"]')!.textContent).to.equal(
    'Comparison: Reranked / Baseline (33.3%)',
  );
});

it('renders a labeled overlap summary for every pair of result sets', async () => {
  const threeSets: RetrievalComparisonSet[] = [
    ...sets,
    { id: 'hybrid', label: 'Hybrid', chunks: [chunk('a', 0.9), chunk('d', 0.6)] },
  ];
  const el = (await fixture(
    html`<lr-retrieval-compare .sets=${threeSets}></lr-retrieval-compare>`,
  )) as LyraRetrievalCompare;
  const summaries = [...el.shadowRoot!.querySelectorAll('[part="overlap"]')];
  expect(summaries.length).to.equal(3);
  expect(summaries.map((summary) => summary.textContent)).to.deep.include.members([
    'Top-k overlap between Baseline and Reranked: 33.3%',
    'Top-k overlap between Baseline and Hybrid: 33.3%',
    'Top-k overlap between Reranked and Hybrid: 33.3%',
  ]);
});

it("reuses each set's ranked chunk list on an unchanged explicit refresh", async () => {
  const threeSets: RetrievalComparisonSet[] = [
    ...sets,
    { id: 'hybrid', label: 'Hybrid', chunks: [chunk('a', 0.9), chunk('d', 0.6)] },
  ];
  const el = (await fixture(
    html`<lr-retrieval-compare .sets=${threeSets}></lr-retrieval-compare>`,
  )) as LyraRetrievalCompare;

  let calls = 0;
  const instrumented = el as unknown as {
    orderedChunks: (set: RetrievalComparisonSet) => RetrievalChunk[];
  };
  const original = instrumented.orderedChunks.bind(el);
  instrumented.orderedChunks = (set) => {
    calls++;
    return original(set);
  };

  el.requestUpdate();
  await el.updateComplete;

  expect(calls).to.equal(0);
});

it('scrolls the sets row only on the inline axis, with no forced-auto phantom vertical scrollbar', async () => {
  const el = (await fixture(html`<lr-retrieval-compare .sets=${sets}></lr-retrieval-compare>`)) as LyraRetrievalCompare;
  const setsRow = el.shadowRoot!.querySelector('[part="sets"]') as HTMLElement;
  const style = getComputedStyle(setsRow);
  expect(style.overflowX).to.equal('auto');
  // An explicit `overflow-y: visible` paired with `overflow-x: auto` never survives: the CSS
  // Overflow spec's cross-axis rule force-computes the other axis to `auto` the instant one axis
  // is a non-'visible' scrolling value (https://www.w3.org/TR/css-overflow-3/#overflow-control),
  // exposing the row to a sub-pixel-rounding phantom vertical scrollbar -- the same trap
  // lr-tab-group's `[part~="tablist"]` was fixed for. `hidden` here computes as authored and
  // carries the same "nothing is ever clipped" guarantee (below), without the forced-`auto` risk.
  expect(style.overflowY).to.equal('hidden');
});

it('never clips a comparison-set column whose chunk count differs from its neighbors', async () => {
  const uneven: RetrievalComparisonSet[] = [
    { id: 'short', label: 'Short', chunks: [chunk('s1', 0.9)] },
    {
      id: 'tall',
      label: 'Tall',
      chunks: Array.from({ length: 8 }, (_unused, index) =>
        chunk(`t${index}`, 0.9 - index * 0.01)
      ),
    },
  ];
  const el = (await fixture(
    html`<lr-retrieval-compare .sets=${uneven}></lr-retrieval-compare>`,
  )) as LyraRetrievalCompare;
  const setsRow = el.shadowRoot!.querySelector('[part="sets"]') as HTMLElement;
  const [shortSection, tallSection] = [
    ...el.shadowRoot!.querySelectorAll('[part="set"]'),
  ] as HTMLElement[];
  // Grid's default stretch alignment sizes the implicit row to the tallest column and stretches
  // the shorter one to match -- so the row's own content-box block size already accommodates the
  // tall column, and `overflow-y: hidden` clips nothing here (it only ever clips genuine
  // overflow, which this layout never produces).
  expect(tallSection!.getBoundingClientRect().bottom).to.be.closeTo(
    setsRow.getBoundingClientRect().bottom,
    1,
  );
  expect(shortSection!.getBoundingClientRect().bottom).to.be.closeTo(
    setsRow.getBoundingClientRect().bottom,
    1,
  );
  expect(
    tallSection!.querySelectorAll('[part~="chunk"]').length,
    'every chunk in the taller column is still present in the DOM (none dropped to avoid overflow)',
  ).to.equal(8);
});

it('omits blank and later duplicate set and nested chunk ids before overlap, rendering, and actions', async () => {
  const firstChunk = chunk('chunk-1', 0.8);
  const firstSet: RetrievalComparisonSet = {
    id: 'set-1',
    label: 'First set',
    chunks: [
      { ...firstChunk, id: '' },
      firstChunk,
      { ...firstChunk, text: 'Later duplicate' },
    ],
  };
  const el = (await fixture(html`
    <lr-retrieval-compare
      .sets=${[
        { ...firstSet, id: ' ' },
        firstSet,
        { ...firstSet, label: 'Later set' },
      ]}
    ></lr-retrieval-compare>
  `)) as LyraRetrievalCompare;

  expect(el.shadowRoot!.querySelectorAll('[part="set"]').length).to.equal(1);
  expect(el.shadowRoot!.querySelectorAll('[part~="chunk"]').length).to.equal(1);
  expect(el.shadowRoot!.querySelector('[part="overlap"]') === null).to.be.true;
  expect(
    el.shadowRoot!.querySelector('[part="set-heading"]')!.textContent
  ).to.equal(firstSet.label);

  const selected = oneEvent(el, 'lr-chunk-select');
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="chunk"]')!.click();
  expect((await selected).detail).to.deep.equal({
    setId: firstSet.id,
    chunk: firstChunk,
    chunkId: firstChunk.id,
    sourceId: firstChunk.source.id,
  });
});

describe('chunk-selected cssprop escape hatch', () => {

  it('recolors the selected chunk border from --lr-retrieval-compare-selected-border-color set on the host', async () => {
    const el = (await fixture(
      html`<lr-retrieval-compare
        style="--lr-retrieval-compare-selected-border-color: rgb(0, 51, 102)"
        .sets=${sets}
        selected-chunk-id="b"
      ></lr-retrieval-compare>`,
    )) as LyraRetrievalCompare;
    const selectedChunk = el.shadowRoot!.querySelector('[part~="chunk-selected"]') as HTMLElement;
    expect(getComputedStyle(selectedChunk).borderTopColor).to.equal('rgb(0, 51, 102)');
  });

  it('renders byte-identical to the brand token when unset', async () => {
    const el = (await fixture(
      html`<lr-retrieval-compare .sets=${sets} selected-chunk-id="b"></lr-retrieval-compare>`,
    )) as LyraRetrievalCompare;
    const selectedChunk = el.shadowRoot!.querySelector('[part~="chunk-selected"]') as HTMLElement;
    expect(getComputedStyle(selectedChunk).borderTopColor).to.equal(
      resolvedInShadow(el, 'border-top-color: var(--lr-color-brand)', 'border-top-color'),
    );
  });
});

describe('lr-retrieval-compare review fixes', () => {
  it('names a result by its rank and title, and describes it with the text and scores', async () => {
    const el = await fixture<LyraRetrievalCompare>(html`<lr-retrieval-compare .sets=${sets}></lr-retrieval-compare>`);
    const button = el.shadowRoot!.querySelector('[part~="chunk"]')!;
    const text = (attribute: string): string =>
      button.getAttribute(attribute)!.split(' ').map((id) => el.shadowRoot!.getElementById(id)!.textContent!.trim()).join(' ');
    expect(text('aria-labelledby')).to.equal('Rank 1 Source b');
    expect(text('aria-describedby')).to.contain('Text for b');
    expect(text('aria-labelledby')).to.not.contain('Text for b');
    await expect(el).to.be.accessible({ ignoredRules: ['label-content-name-mismatch'] });
    await expectLabelInName(el, reviewComponentLabels(
      el, 'lr-retrieval-compare', '[part~="chunk"]', '[part="chunk-rank"], [part="chunk-title"]',
      'Rank and source title label the result; text and scores are separately referenced descriptions.',
    ));
  });

  it('separates each score label from its value', async () => {
    const el = await fixture<LyraRetrievalCompare>(html`<lr-retrieval-compare .sets=${sets}></lr-retrieval-compare>`);
    const score = el.shadowRoot!.querySelector('[part="score"]')!.textContent!.replace(/\s+/g, ' ').trim();
    expect(score).to.match(/^Dense \d/);
  });

  it('falls back to "Untitled source" for a blank source name', async () => {
    const blank = { ...chunk('x', 0.5), source: { id: 's', name: '' } };
    const el = await fixture<LyraRetrievalCompare>(html`<lr-retrieval-compare .sets=${[{ id: 'a', label: 'A', chunks: [blank] }]}></lr-retrieval-compare>`);
    expect(el.shadowRoot!.querySelector('[part="chunk-title"]')!.textContent).to.equal('Untitled source');
  });

  it('gives two instances distinct set heading ids', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div><lr-retrieval-compare .sets=${sets}></lr-retrieval-compare><lr-retrieval-compare .sets=${sets}></lr-retrieval-compare></div>`);
    const ids = [...wrapper.querySelectorAll('lr-retrieval-compare')].flatMap((compare) => [...compare.shadowRoot!.querySelectorAll('[part="set-heading"]')].map((heading) => heading.id));
    expect(new Set(ids).size).to.equal(ids.length);
  });

  it('marks the selected chunk with an outline under forced colors', async () => {
    const el = await fixture<LyraRetrievalCompare>(html`<lr-retrieval-compare selected-chunk-id="b" .sets=${sets}></lr-retrieval-compare>`);
    const selected = el.shadowRoot!.querySelector('[part~="chunk-selected"]')!;
    expect(getComputedStyle(selected).outlineStyle).to.equal('none');
    try {
      await setForcedColors('active');
      expect(getComputedStyle(selected).outlineStyle).to.equal('solid');
    } finally {
      await setForcedColors('none');
    }
  });
});

describe('lr-retrieval-compare heading level', () => {
  it('keeps level 3 by default, takes heading-level, and drops heading semantics for none', async () => {
    const el = await fixture<LyraRetrievalCompare>(html`<lr-retrieval-compare .sets=${sets}></lr-retrieval-compare>`);
    const heading = (): Element => el.shadowRoot!.querySelector('[part="set-heading"]')!;
    expect([heading().getAttribute('role'), heading().getAttribute('aria-level')]).to.deep.equal(['heading', '3']);
    el.setAttribute('heading-level', '5');
    await el.updateComplete;
    expect(heading().getAttribute('aria-level')).to.equal('5');
    el.setAttribute('heading-level', 'none');
    await el.updateComplete;
    expect([heading().getAttribute('role'), heading().getAttribute('aria-level')]).to.deep.equal([null, null]);
  });
});

it('lr-retrieval-compare drops its card chrome under frame="plain" and tightens padding under a dense size', async () => {
  const el = (await fixture(html`<lr-retrieval-compare .sets=${sets}></lr-retrieval-compare>`)) as LyraRetrievalCompare;
  await el.updateComplete;
  const target = () => el.shadowRoot!.querySelector<HTMLElement>('[part~="chunk"]')!;
  expect(el.frame).to.equal('card');
  expect(getComputedStyle(target()).borderTopWidth).to.not.equal('0px');
  const padding = getComputedStyle(target()).paddingTop;
  el.size = 's';
  await el.updateComplete;
  expect(getComputedStyle(target()).paddingTop).to.not.equal(padding);
  el.frame = 'plain';
  await el.updateComplete;
  expect(getComputedStyle(target()).borderTopWidth).to.equal('0px');
});

it('keeps a visible outline on the selected chunk when frame is plain', async () => {
  const el = (await fixture(
    html`<lr-retrieval-compare frame="plain" .sets=${sets} selected-chunk-id="b"></lr-retrieval-compare>`,
  )) as LyraRetrievalCompare;
  const selected = el.shadowRoot!.querySelector('[part~="chunk-selected"]') as HTMLElement;
  expect(getComputedStyle(selected).outlineStyle).to.equal('solid');
  expect(getComputedStyle(selected).borderTopWidth).to.equal('0px');
});

it('never rounds a small nonzero score to 0%', async () => {
  const tiny: RetrievalChunk = { id: 'tiny', text: 'Tiny', score: 0.0004, source: { id: 's', name: 'S' } };
  const el = await fixture<LyraRetrievalCompare>(html`
    <lr-retrieval-compare locale="en-US" .sets=${[{ id: 'one', label: 'One', chunks: [tiny] }]}></lr-retrieval-compare>
  `);
  expect(el.shadowRoot!.querySelector('[part="scores"]')!.textContent).to.contain('<0.1%');
});

it('draws the focused chunk ring inside the scrolling sets container', async () => {
  const el = (await fixture(html`<lr-retrieval-compare .sets=${sets}></lr-retrieval-compare>`)) as LyraRetrievalCompare;
  const chunkEl = el.shadowRoot!.querySelector('[part~="chunk"][tabindex="0"]') as HTMLElement;
  await focusByKeyboard(chunkEl);
  expect(el.shadowRoot!.activeElement === chunkEl).to.equal(true);
  expect(parseFloat(getComputedStyle(chunkEl).outlineOffset)).to.be.lessThan(0);
});

it('animates pagination button paint with the shared interactive transition', async () => {
  const many: RetrievalComparisonSet[] = Array.from({ length: 10 }, (_, index) => ({
    id: `set-${index}`,
    label: `Set ${index}`,
    chunks: [chunk('a', 0.8, 1)],
  }));
  const el = (await fixture(html`<lr-retrieval-compare .sets=${many}></lr-retrieval-compare>`)) as LyraRetrievalCompare;
  const button = el.shadowRoot!.querySelector('[part="page-button"]') as HTMLElement;
  expect(getComputedStyle(button).transitionProperty).to.not.equal('all');
  expect(getComputedStyle(button).transitionDuration).to.not.equal('0s');
});

it('clamps the page while preparing an update, without scheduling another update', async () => {
  const many: RetrievalComparisonSet[] = Array.from({ length: 12 }, (_unused, index) => ({ id: `set-${index}`, label: `Set ${index}`, chunks: [chunk(`x${index}`, 0.5)] }));
  const el = (await fixture(html`<lr-retrieval-compare .sets=${many}></lr-retrieval-compare>`)) as LyraRetrievalCompare;
  el.shadowRoot!.querySelector<HTMLButtonElement>('[data-page-action="last"]')!.click();
  await el.updateComplete;
  let updates = 0;
  const original = (el as unknown as { updated(changed: Map<PropertyKey, unknown>): void }).updated;
  (el as unknown as { updated(changed: Map<PropertyKey, unknown>): void }).updated = function (changed) { updates += 1; original.call(this, changed); };
  try {
    el.sets = many.slice(0, 3);
    await el.updateComplete;
    await el.updateComplete;
    expect(updates).to.equal(1);
    expect(el.shadowRoot!.querySelectorAll('[part="set"]').length).to.equal(3);
  } finally {
    delete (el as unknown as { updated?: unknown }).updated;
  }
});

it('uses the system highlight color for selection in a plain frame', async () => {
  const el = await fixture<HTMLElement>(html`<lr-retrieval-compare frame="plain" selected-chunk-id="b" .sets=${sets}></lr-retrieval-compare>`);
  const selected = el.shadowRoot!.querySelector('[part~="chunk-selected"]')!;
  try {
    await setForcedColors('active');
    expect(getComputedStyle(selected).outlineColor).to.equal(
      resolvedInShadow(el, 'outline-color: Highlight', 'outline-color'),
    );
  } finally {
    await setForcedColors('none');
  }
});

it('paints plain rows on both hover and press', async () => {
  const el = await fixture<LyraRetrievalCompare>(html`
    <lr-retrieval-compare frame="plain" .sets=${sets}
      style="--lr-transition-interactive:none; --lr-retrieval-compare-chunk-hover-bg:rgb(10, 20, 30); --lr-retrieval-compare-chunk-active-bg:rgb(40, 50, 60)">
    </lr-retrieval-compare>
  `);
  const chunk = el.shadowRoot!.querySelector<HTMLElement>('[part~="chunk"]')!;
  expect(getComputedStyle(chunk).backgroundColor).to.equal('rgba(0, 0, 0, 0)');
  try {
    await hoverUntilMatched(chunk, 'the plain comparison row receives the pointer');
    expect(getComputedStyle(chunk).backgroundColor).to.equal('rgb(10, 20, 30)');
    await sendMouse({ type: 'down' });
    await waitUntil(() => getComputedStyle(chunk).backgroundColor === 'rgb(40, 50, 60)');
  } finally {
    await resetMouse();
  }
});

it('aligns the text column across rows with different label widths', async () => {
  const el = await fixture(html`<lr-retrieval-compare style="inline-size: 900px" .sets=${[{ id: 'ranked', label: 'Results', chunks: [chunk('a', 1, 1), chunk('b', 0, 10000)] }]}></lr-retrieval-compare>`);
  const cells = [...el.shadowRoot!.querySelectorAll('[part="chunk-title"]')];
  expect(cells).to.have.length(2);
  expect(cells[0]!.getBoundingClientRect().left).to.be.closeTo(cells[1]!.getBoundingClientRect().left, 1);
});

describe('lr-retrieval-compare robustness', () => {
  it('restates the focus ring on a selected plain-frame chunk', async () => {
    const el = await fixture<LyraRetrievalCompare>(html`<lr-retrieval-compare frame="plain" selected-chunk-id="b" .sets=${sets}></lr-retrieval-compare>`);
    const selected = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="chunk-selected"]')!;
    const ringWidth = resolvedInShadow(el, 'outline: var(--lr-focus-ring-width) solid', 'outline-width');
    expect(getComputedStyle(selected).outlineWidth).to.not.equal(ringWidth);
    await focusByKeyboard(selected);
    expect(getComputedStyle(selected).outlineWidth).to.equal(ringWidth);
    expect(getComputedStyle(selected).outlineColor).to.equal(resolvedInShadow(el, 'outline: 1px solid var(--lr-focus-ring-color)', 'outline-color'));
  });

  it('gives an overflowing column grid without focusable results its own keyboard stop', async () => {
    const empty = Array.from({ length: 3 }, (_, index) => ({ id: `e${index}`, label: `Empty ${index}`, chunks: [] }));
    const el = await fixture<LyraRetrievalCompare>(html`<lr-retrieval-compare style="inline-size: 320px" .sets=${empty}></lr-retrieval-compare>`);
    const grid = el.shadowRoot!.querySelector<HTMLElement>('[part="sets"]')!;
    await waitUntil(() => grid.getAttribute('tabindex') === '0');
    await focusByKeyboard(grid);
    expect(getComputedStyle(grid).outlineStyle).to.equal('solid');
    await expect(el).to.be.accessible();
    el.style.inlineSize = '1200px';
    el.sets = empty.slice(0, 1);
    await waitUntil(() => !grid.hasAttribute('tabindex') || grid.getAttribute('tabindex') === '-1');
  });

  it('orders a non-finite score as zero among equal ranks', async () => {
    const el = await fixture<LyraRetrievalCompare>(html`<lr-retrieval-compare .sets=${[{ id: 'one', label: 'One', chunks: [
      chunk('a', 0.5, 1), chunk('b', Number.NaN, 1), chunk('c', 0.9, 1),
    ] }]}></lr-retrieval-compare>`);
    expect([...el.shadowRoot!.querySelectorAll('[part~="chunk"]')].map((button) => button.getAttribute('data-chunk-id')))
      .to.deep.equal(['c', 'a', 'b']);
  });

  it('leaves a navigation key that an earlier listener already handled alone', async () => {
    const el = await fixture<LyraRetrievalCompare>(html`<lr-retrieval-compare .sets=${sets}></lr-retrieval-compare>`);
    const first = [...el.shadowRoot!.querySelectorAll('[part="set"]')[0]!.querySelectorAll<HTMLButtonElement>('[part~="chunk"]')];
    await focusByKeyboard(first[0]!);
    const claim = (event: Event): void => event.preventDefault();
    el.shadowRoot!.addEventListener('keydown', claim, { capture: true });
    try {
      first[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true, composed: true }));
      expect(el.shadowRoot!.activeElement === first[0]).to.equal(true);
    } finally {
      el.shadowRoot!.removeEventListener('keydown', claim, { capture: true });
    }
  });

  it('wraps long unbroken set labels inside a 320px allocation and never prints a missing label', async () => {
    const long = `set-${'x'.repeat(200)}`;
    const many = Array.from({ length: 9 }, (_, index) => ({ id: `s${index}`, label: index === 1 ? undefined : `${long}-${index}`, chunks: [chunk(`c${index}`, 0.5)] }));
    const el = await fixture<LyraRetrievalCompare>(html`<lr-retrieval-compare style="inline-size: 320px" .sets=${many as unknown as RetrievalComparisonSet[]}></lr-retrieval-compare>`);
    for (const part of ['overlap', 'set-heading', 'page-status']) {
      const node = el.shadowRoot!.querySelector<HTMLElement>(`[part="${part}"]`)!;
      expect(node.scrollWidth, part).to.be.at.most(node.clientWidth + 1);
    }
    expect(el.shadowRoot!.querySelector('[part="base"]')!.textContent).to.not.contain('undefined');
  });

  it('keeps focus in the same column when the focused result leaves it', async () => {
    const two: RetrievalComparisonSet[] = [
      { id: 'left', label: 'Left', chunks: [chunk('a', 0.9), chunk('b', 0.8)] },
      { id: 'right', label: 'Right', chunks: [chunk('c', 0.9), chunk('d', 0.8)] },
    ];
    const el = await fixture<LyraRetrievalCompare>(html`<lr-retrieval-compare .sets=${two}></lr-retrieval-compare>`);
    await focusByKeyboard(el.shadowRoot!.querySelector<HTMLButtonElement>('[data-set-id="right"] [data-chunk-id="c"]')!);
    el.sets = [two[0]!, { id: 'right', label: 'Right', chunks: [chunk('d', 0.8)] }];
    await el.updateComplete;
    const focused = el.shadowRoot!.activeElement as HTMLElement | null;
    expect([focused?.closest('[data-set-id]')?.getAttribute('data-set-id'), focused?.getAttribute('data-chunk-id')]).to.deep.equal(['right', 'd']);
  });
});
