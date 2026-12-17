import { twoFrames as nextFrame } from '../../../../test/frames.js';
import { resolvedInShadow } from '../../../../test/shadow-style.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-retrieval-results.js';
import type { LyraRetrievalResults } from '../../lr-retrieval-results.js';
import type { LyraChunkInspector } from '../chunk-inspector/chunk-inspector.class.js';
import type { LyraCheckbox } from '../../forms/checkbox/checkbox.class.js';
import type { RetrievalChunk } from '../../../ai/types.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { alignmentKeyword } from '../../../../test/computed-alignment.js';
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

describe('grouping', () => {
  it('always virtualizes and buckets by source.id, best-scoring group first', async () => {
    const el = (await fixture(
      html`<lr-retrieval-results grouping="source"></lr-retrieval-results>`
    )) as LyraRetrievalResults;
    el.chunks = chunks; // s1: c1(0.6)+c2(0.92) -> best 0.92; s2: c3(0.2) -> best 0.2
    await el.updateComplete;
    const list = vlist(el);
    expect(list).to.exist;
    const groups = list.groups as {
      key: string | number;
      label?: string;
      startIndex: number;
    }[];
    expect(groups.map((g) => g.key)).to.deep.equal(['s1', 's2']);
    expect(groups[0]!.label).to.equal('curie-bio.pdf');
    expect(groups[0]!.startIndex).to.equal(0);
    expect(groups[1]!.startIndex).to.equal(2);
    const items = list.items as RetrievalChunk[];
    expect(items.map((c) => c.id)).to.deep.equal(['c2', 'c1', 'c3']);
  });

  describe('custom', () => {
    const tiered: RetrievalChunk[] = [
      { id: 'hi', text: 'hi', score: 0.9, source: { id: 's1', name: 'A' } },
      { id: 'lo', text: 'lo', score: 0.1, source: { id: 's2', name: 'B' } },
      { id: 'mid', text: 'mid', score: 0.5, source: { id: 's1', name: 'A' } },
    ];
    const tierOf = (chunk: RetrievalChunk): string =>
      chunk.score >= 0.75 ? 'high' : chunk.score >= 0.4 ? 'medium' : 'low';

    it('buckets by a host-supplied groupBy key, labelling each group through groupLabel', async () => {
      const el = (await fixture(
        html`<lr-retrieval-results grouping="custom"></lr-retrieval-results>`
      )) as LyraRetrievalResults;
      el.groupBy = tierOf;
      el.groupLabel = (id, groupChunks) => `${id} (${groupChunks.length})`;
      el.chunks = tiered;
      await el.updateComplete;

      const groups = vlist(el).groups!;
      expect(
        groups.map((g) => g.key),
        'first-seen order follows the sorted rows'
      ).to.deep.equal(['high', 'medium', 'low']);
      expect(groups.map((g) => g.label)).to.deep.equal([
        'high (1)',
        'medium (1)',
        'low (1)',
      ]);
      expect(groups.map((g) => g.startIndex)).to.deep.equal([0, 1, 2]);
      expect(
        (vlist(el).items as RetrievalChunk[]).map((c) => c.id)
      ).to.deep.equal(['hi', 'mid', 'lo']);
    });

    it('shows the group id verbatim when groupLabel is left unset', async () => {
      const el = (await fixture(
        html`<lr-retrieval-results grouping="custom"></lr-retrieval-results>`
      )) as LyraRetrievalResults;
      el.groupBy = tierOf;
      el.chunks = tiered;
      await el.updateComplete;
      expect(
        vlist(el).groups!.map((g) => g.label)
      ).to.deep.equal(['high', 'medium', 'low']);
    });

    it('honours an explicit groupOrder array, keeping unlisted ids in first-seen order', async () => {
      const el = (await fixture(
        html`<lr-retrieval-results grouping="custom"></lr-retrieval-results>`
      )) as LyraRetrievalResults;
      el.groupBy = tierOf;
      el.groupOrder = ['low'];
      el.chunks = tiered;
      await el.updateComplete;
      const groups = vlist(el).groups!;
      expect(groups.map((g) => g.key)).to.deep.equal(['low', 'high', 'medium']);
      expect(groups.map((g) => g.startIndex)).to.deep.equal([0, 1, 2]);
      expect(
        (vlist(el).items as RetrievalChunk[]).map((c) => c.id)
      ).to.deep.equal(['lo', 'hi', 'mid']);
    });

    it('honours a groupOrder comparator', async () => {
      const el = (await fixture(
        html`<lr-retrieval-results grouping="custom"></lr-retrieval-results>`
      )) as LyraRetrievalResults;
      el.groupBy = tierOf;
      el.groupOrder = (a, b) => a.localeCompare(b);
      el.chunks = tiered;
      await el.updateComplete;
      expect(
        vlist(el).groups!.map((g) => g.key)
      ).to.deep.equal(['high', 'low', 'medium']);
    });

    it('degrades to a flat, ungrouped list when groupBy is left unset', async () => {
      const el = (await fixture(
        html`<lr-retrieval-results grouping="custom"></lr-retrieval-results>`
      )) as LyraRetrievalResults;
      el.chunks = tiered;
      await el.updateComplete;
      expect(
        el.shadowRoot!.querySelectorAll('lr-virtual-list').length,
        'a short flat list is not virtualized'
      ).to.equal(0);
      expect(el.shadowRoot!.querySelectorAll('[part="row"]').length).to.equal(
        3
      );
    });

    it('recomputes the memoized pipeline when a grouping callback is reassigned', async () => {
      const el = (await fixture(
        html`<lr-retrieval-results grouping="custom"></lr-retrieval-results>`
      )) as LyraRetrievalResults;
      el.groupBy = tierOf;
      el.chunks = tiered;
      await el.updateComplete;
      expect(
        vlist(el).groups!.map((g) => g.key)
      ).to.deep.equal(['high', 'medium', 'low']);

      el.groupBy = (chunk) => chunk.source.id;
      await el.updateComplete;
      expect(
        vlist(el).groups!.map((g) => g.key)
      ).to.deep.equal(['s1', 's2']);

      el.groupLabel = (id) => `src:${id}`;
      await el.updateComplete;
      expect(
        vlist(el).groups!.map((g) => g.label)
      ).to.deep.equal(['src:s1', 'src:s2']);
    });

    it('leaves grouping="none" and grouping="source" behaviour unchanged when the callbacks are unset', async () => {
      const flat = (await fixture(
        html`<lr-retrieval-results></lr-retrieval-results>`
      )) as LyraRetrievalResults;
      flat.chunks = tiered;
      await flat.updateComplete;
      expect(flat.grouping).to.equal('none');
      expect(flat.groupBy).to.equal(undefined);
      expect(flat.groupLabel).to.equal(undefined);
      expect(flat.groupOrder).to.equal(undefined);
      expect(
        flat.shadowRoot!.querySelectorAll('lr-virtual-list').length
      ).to.equal(0);
      expect(flat.shadowRoot!.querySelectorAll('[part="row"]').length).to.equal(
        3
      );

      const bySource = (await fixture(
        html`<lr-retrieval-results grouping="source"></lr-retrieval-results>`
      )) as LyraRetrievalResults;
      bySource.chunks = tiered;
      await bySource.updateComplete;
      expect(
        vlist(bySource).groups!.map((g) => g.key)
      ).to.deep.equal(['s1', 's2']);
    });
  });

  it('falls back to the untitled-source label when a group has no source name', async () => {
    const el = (await fixture(
      html`<lr-retrieval-results grouping="source"></lr-retrieval-results>`
    )) as LyraRetrievalResults;
    el.chunks = [
      { id: 'x', text: 'x', score: 0.5, source: { id: 's9', name: '' } },
    ];
    await el.updateComplete;
    const groups = vlist(el).groups!;
    expect(groups[0]!.label).to.equal('Untitled source');
  });

  // The identity + sort + group pipeline (`processedChunks`) is memoized on an instance field,
  // refreshed only when `chunks`/`withoutDedupe`/`sort`/`grouping` change (see `willUpdate()`).
  // This exercises the full pipeline together -- a later duplicate id resolves to a different source,
  // so the first owner's source must be the one that determines its group bucket -- then proves an
  // unrelated `selectedChunkIds`-only update leaves
  // the memoized output untouched, and a genuine `chunks` change still correctly invalidates and
  // recomputes it.
  it('memoizes the canonicalized/sorted/grouped output, refreshing only when identity inputs change', async () => {
    const el = (await fixture(
      html`<lr-retrieval-results grouping="source"></lr-retrieval-results>`
    )) as LyraRetrievalResults;
    el.chunks = [
      {
        id: 'a1',
        text: 'a1-lo',
        score: 0.4,
        source: { id: 's1', name: 'Source A' },
      },
      {
        id: 'a1',
        text: 'a1-hi',
        score: 0.9,
        source: { id: 's2', name: 'Source B' },
      }, // dup id, higher score, different source
      {
        id: 'a2',
        text: 'a2',
        score: 0.3,
        source: { id: 's1', name: 'Source A' },
      },
      {
        id: 'a3',
        text: 'a3',
        score: 0.5,
        source: { id: 's2', name: 'Source B' },
      },
    ];
    await el.updateComplete;
    const list = vlist(el);
    const itemsOf = () => vlist(el).items as RetrievalChunk[];
    const groupsOf = () => vlist(el).groups!;

    expect(itemsOf().map((c) => c.id)).to.deep.equal(['a3', 'a1', 'a2']);
    expect(
      itemsOf().find((c) => c.id === 'a1')!.text,
      'kept the first valid duplicate'
    ).to.equal('a1-lo');
    expect(
      groupsOf().map((g) => g.key),
      'the first duplicate owner drives its group'
    ).to.deep.equal(['s2', 's1']);
    expect(groupsOf()[0]!.startIndex).to.equal(0);
    expect(groupsOf()[1]!.startIndex).to.equal(1);
    expect(list).to.exist;

    // Unrelated update (selectedChunkIds only): the memoized identity/sort/group output stays unchanged.
    el.selectedChunkIds = ['a3'];
    await el.updateComplete;
    expect(itemsOf().map((c) => c.id)).to.deep.equal(['a3', 'a1', 'a2']);
    expect(groupsOf().map((g) => g.key)).to.deep.equal(['s2', 's1']);

    // A genuine `chunks` change must still invalidate the cache and be reflected.
    el.chunks = [
      {
        id: 'b1',
        text: 'b1',
        score: 0.1,
        source: { id: 's3', name: 'Source C' },
      },
    ];
    await el.updateComplete;
    expect(itemsOf().map((c) => c.id)).to.deep.equal(['b1']);
    expect(groupsOf().map((g) => g.key)).to.deep.equal(['s3']);
  });
});

describe('selection', () => {
  it('emits lr-selection-change with the updated ids and matching chunks, and reflects the checked state', async () => {
    const el = (await fixture(
      html`<lr-retrieval-results></lr-retrieval-results>`
    )) as LyraRetrievalResults;
    el.chunks = chunks;
    await el.updateComplete;
    const rows = flatRows(el);
    const topRow = rows[0]!; // c2, highest score
    const checkbox = topRow.querySelector('lr-checkbox') as LyraCheckbox;
    const listener = oneEvent(el, 'lr-selection-change');
    clickCheckbox(checkbox);
    const event = (await listener) as CustomEvent<SelectionDetail>;
    expect(event.detail.selectedChunkIds).to.deep.equal(['c2']);
    expect(event.detail.chunks.map((c) => c.id)).to.deep.equal(['c2']);
    expect(el.selectedChunkIds).to.deep.equal(['c2']);
    await el.updateComplete;
    expect(
      (flatRows(el)[0]!.querySelector('lr-checkbox') as LyraCheckbox).checked
    ).to.be.true;

    // Toggling again deselects.
    const listener2 = oneEvent(el, 'lr-selection-change');
    clickCheckbox(
      flatRows(el)[0]!.querySelector('lr-checkbox') as LyraCheckbox
    );
    const event2 =
      (await listener2) as CustomEvent<SelectionDetail>;
    expect(event2.detail.selectedChunkIds).to.deep.equal([]);
  });

  it('derives exactly one first-wins selected record when without-dedupe is set', async () => {
    const low = {
      id: 'dup',
      text: 'low',
      score: 0.2,
      source: { id: 's1', name: 'a.pdf' },
    };
    const high = {
      id: 'dup',
      text: 'high',
      score: 0.9,
      source: { id: 's1', name: 'a.pdf' },
    };
    const el = (await fixture(
      html`<lr-retrieval-results
        sort="none"
        without-dedupe
        .chunks=${[low, high]}
      ></lr-retrieval-results>`
    )) as LyraRetrievalResults;
    expect(flatRows(el).length).to.equal(1);

    const pending = oneEvent(el, 'lr-selection-change');
    clickCheckbox(
      flatRows(el)[0]!.querySelector('lr-checkbox') as LyraCheckbox
    );
    const detail = (await pending).detail as SelectionDetail;
    expect(detail.selectedChunkIds).to.deep.equal(['dup']);
    expect(detail.chunks.map((chunk) => [chunk.id, chunk.text])).to.deep.equal([
      ['dup', 'low'],
    ]);
  });

  it('derives the same first-wins duplicate record from a virtualized projection', async () => {
    const low = {
      id: 'dup',
      text: 'low',
      score: 0.2,
      source: { id: 's1', name: 'a.pdf' },
    };
    const high = {
      id: 'dup',
      text: 'high',
      score: 0.9,
      source: { id: 's1', name: 'a.pdf' },
    };
    const el = (await fixture(
      html`<lr-retrieval-results
        grouping="source"
        sort="none"
        without-dedupe
        .chunks=${[low, high]}
      ></lr-retrieval-results>`
    )) as LyraRetrievalResults;
    await nextFrame();
    const checkbox = vlist(el).shadowRoot!.querySelector(
      'lr-checkbox'
    ) as LyraCheckbox;
    expect(checkbox).to.exist;
    const pending = oneEvent(el, 'lr-selection-change');
    clickCheckbox(checkbox);
    const detail = (await pending).detail as SelectionDetail;
    expect(detail.selectedChunkIds).to.deep.equal(['dup']);
    expect(detail.chunks.map((chunk) => [chunk.id, chunk.text])).to.deep.equal([
      ['dup', 'low'],
    ]);
  });

  it('omits the checkbox entirely when withoutSelection is set', async () => {
    const el = (await fixture(
      html`<lr-retrieval-results .withoutSelection=${true}></lr-retrieval-results>`
    )) as LyraRetrievalResults;
    el.chunks = chunks;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('lr-checkbox').length).to.equal(0);
  });

  it('omits the checkbox when without-selection is set as a plain HTML attribute (not a property binding)', async () => {
    const el = (await fixture(
      html`<lr-retrieval-results without-selection></lr-retrieval-results>`
    )) as LyraRetrievalResults;
    expect(el.withoutSelection).to.be.true;
    el.chunks = chunks;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('lr-checkbox').length).to.equal(0);
  });

  it('canonicalizes and prunes selectedChunkIds against the current chunk model', async () => {
    const el = (await fixture(
      html`<lr-retrieval-results></lr-retrieval-results>`
    )) as LyraRetrievalResults;
    el.chunks = chunks;
    el.selectedChunkIds = ['c1', ' ', 'c1', 'does-not-exist', 'c2'];
    await el.updateComplete;
    expect(el.selectedChunkIds).to.deep.equal(['c1', 'c2']);
    expect(flatRows(el).length).to.equal(3);
    expect(
      flatRows(el).filter(
        (row) => (row.querySelector('lr-checkbox') as LyraCheckbox).checked
      ).length
    ).to.equal(2);

    el.chunks = [chunks[1]!];
    await el.updateComplete;
    expect(el.selectedChunkIds).to.deep.equal(['c2']);
  });

  it('keeps a normalized selection when a host rebinds the same stale chunk-id array', async () => {
    const el = (await fixture(html`<lr-retrieval-results></lr-retrieval-results>`)) as LyraRetrievalResults;
    el.chunks = chunks;
    const hostSelection = ['c1', 'missing'];
    el.selectedChunkIds = hostSelection;
    await el.updateComplete;
    expect(el.selectedChunkIds).to.deep.equal(['c1']);

    let changes = 0;
    el.addEventListener('lr-selection-change', () => changes++);
    el.selectedChunkIds = hostSelection;
    expect(el.isUpdatePending).to.equal(false);
    expect(el.selectedChunkIds).to.deep.equal(['c1']);
    expect(changes).to.equal(0);

    el.chunks = [chunks[1]!];
    await el.updateComplete;
    expect(changes).to.equal(1);
    expect(el.selectedChunkIds).to.deep.equal([]);

    el.selectedChunkIds = ['c2'];
    await el.updateComplete;
    expect(el.selectedChunkIds).to.deep.equal(['c2']);
  });

  /**
   * Regression: a `chunks` reassignment silently pruning stale selected ids never fired
   * `lr-selection-change`, so a host's own external copy of `selectedChunkIds` diverged from the
   * component's with no event to resync it.
   */
  it('emits lr-selection-change when a chunks reassignment prunes previously-selected ids', async () => {
    const el = (await fixture(
      html`<lr-retrieval-results></lr-retrieval-results>`
    )) as LyraRetrievalResults;
    el.chunks = chunks;
    el.selectedChunkIds = ['c1', 'c2'];
    await el.updateComplete;

    const listener = oneEvent(el, 'lr-selection-change');
    el.chunks = [chunks[1]!]; // drops c1, keeps c2
    const event = (await listener) as CustomEvent<SelectionDetail>;

    expect(event.detail.selectedChunkIds).to.deep.equal(['c2']);
    expect(event.detail.chunks.map((c) => c.id)).to.deep.equal(['c2']);
    await el.updateComplete;
    expect(el.selectedChunkIds).to.deep.equal(['c2']);
  });

  it('does not emit lr-selection-change on the very first update (nothing to resync yet)', async () => {
    const el = (await fixture(
      html`<lr-retrieval-results
        .chunks=${chunks}
        .selectedChunkIds=${['does-not-exist']}
      ></lr-retrieval-results>`
    )) as LyraRetrievalResults;
    let emitted = 0;
    el.addEventListener('lr-selection-change', () => emitted++);
    await el.updateComplete;
    expect(el.selectedChunkIds).to.deep.equal([]);
    expect(emitted).to.equal(0);
  });
});

describe('presentation', () => {
  it('forwards presentation="compact" to every per-row lr-chunk-inspector as size="s"', async () => {
    const el = (await fixture(
      html`<lr-retrieval-results presentation="compact"></lr-retrieval-results>`
    )) as LyraRetrievalResults;
    el.chunks = chunks;
    await el.updateComplete;
    const inspector = flatRows(el)[0]!.querySelector(
      'lr-chunk-inspector'
    ) as LyraChunkInspector;
    expect(inspector.size).to.equal('s');
  });

  it('renders a metadata key/value list in expanded presentation only', async () => {
    const el = (await fixture(
      html`<lr-retrieval-results></lr-retrieval-results>`
    )) as LyraRetrievalResults;
    el.chunks = [chunks[1]!]; // carries metadata: { author, section }
    await el.updateComplete;
    const entries = [
      ...el.shadowRoot!.querySelectorAll('[part="metadata-entry"]'),
    ];
    expect(entries.length).to.equal(2);
    expect(entries.map((e) => e.textContent).join(' ')).to.include('M. Curie');

    el.presentation = 'compact';
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="metadata"]') == null).to.be
      .true;
  });

  it('formats numeric metadata with the effective locale', async () => {
    const el = (await fixture(
      html`<lr-retrieval-results lang="ar-u-nu-arab"></lr-retrieval-results>`
    )) as LyraRetrievalResults;
    el.chunks = [{ ...chunks[0]!, metadata: { matches: 1234 } }];
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('[part="metadata-value"]')!.textContent
    ).to.equal('١٬٢٣٤');
  });

  it('omits the metadata list entirely for a chunk with no metadata', async () => {
    const el = (await fixture(
      html`<lr-retrieval-results></lr-retrieval-results>`
    )) as LyraRetrievalResults;
    el.chunks = [chunks[0]!];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="metadata"]') == null).to.be
      .true;
  });
});

describe('pagination', () => {
  it('shows a Load more button in flat mode when hasMore is true, firing lr-load-more on click', async () => {
    const el = (await fixture(
      html`<lr-retrieval-results has-more></lr-retrieval-results>`
    )) as LyraRetrievalResults;
    el.chunks = chunks;
    await el.updateComplete;
    const button = el.shadowRoot!.querySelector(
      '[part="load-more"]'
    ) as HTMLButtonElement;
    expect(button != null).to.equal(true);
    expect(button.textContent).to.include('Load more');
    const listener = oneEvent(el, 'lr-load-more');
    button.click();
    await listener;
  });

  it('shows a spinner instead of the button while loading more in flat mode', async () => {
    const el = (await fixture(
      html`<lr-retrieval-results has-more loading></lr-retrieval-results>`
    )) as LyraRetrievalResults;
    el.chunks = chunks;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="load-more"]') == null).to.be
      .true;
    expect(
      el.shadowRoot!.querySelector('[part="load-more-row"] [part="spinner"]')
    ).to.exist;
  });

  it('omits the footer entirely when hasMore is false', async () => {
    const el = (await fixture(
      html`<lr-retrieval-results></lr-retrieval-results>`
    )) as LyraRetrievalResults;
    el.chunks = chunks;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="load-more-row"]') == null).to.be
      .true;
  });

  it('forwards has-more/loading to the internal virtual-list and re-emits its lr-load-more while virtualized', async () => {
    const el = (await fixture(
      html`<lr-retrieval-results
        grouping="source"
        has-more
      ></lr-retrieval-results>`
    )) as LyraRetrievalResults;
    el.chunks = chunks;
    await el.updateComplete;
    expect(vlist(el).hasMore).to.be.true;
    expect(vlist(el).loading).to.be.false;
    const listener = oneEvent(el, 'lr-load-more');
    vlist(el).dispatchEvent(
      new CustomEvent('lr-load-more', { bubbles: true, composed: true })
    );
    await listener;
  });

  it("never leaks the internal virtual-list's own lr-load-more alongside the re-emit", async () => {
    const el = (await fixture(
      html`<lr-retrieval-results
        grouping="source"
        has-more
      ></lr-retrieval-results>`
    )) as LyraRetrievalResults;
    el.chunks = chunks;
    await el.updateComplete;
    const list = vlist(el);
    const reemitted: boolean[] = [];
    // The list may also request more on its own once it measures a short viewport; every request
    // it makes must arrive as the host's re-emit, never as the list's original event.
    el.addEventListener('lr-load-more', (e) => reemitted.push(!e.composedPath().includes(list)));
    list.dispatchEvent(
      new CustomEvent('lr-load-more', { bubbles: true, composed: true })
    );
    await el.updateComplete;
    expect(reemitted.length > 0).to.equal(true);
    expect(
      reemitted.every(Boolean),
      'lr-load-more must reach the host only as the re-emit, never as the leaked original from lr-virtual-list'
    ).to.equal(true);
  });
});

describe('selected-row cssprop escape hatch', () => {
  // Default LTR fixture: the `[part='row-body']` selected indicator is a `border-inline-start-color`,
  // which resolves to the physical left border here.
  async function selected(
    style = ''
  ): Promise<{ el: LyraRetrievalResults; rowBody: HTMLElement }> {
    const wrapper = (await fixture(
      html`<div style=${style}>
        <lr-retrieval-results></lr-retrieval-results>
      </div>`
    )) as HTMLElement;
    const el = wrapper.querySelector(
      'lr-retrieval-results'
    ) as LyraRetrievalResults;
    el.chunks = chunks;
    el.selectedChunkIds = ['c1'];
    await el.updateComplete;
    const rowBody = el.shadowRoot!.querySelector(
      '[part~="row-body"][data-selected]'
    ) as HTMLElement;
    return { el, rowBody };
  }

  it('recolors the selected-row indicator from an ancestor via --lr-retrieval-results-selected-border-color', async () => {
    const { rowBody } = await selected(
      '--lr-retrieval-results-selected-border-color: rgb(0, 51, 102)'
    );
    expect(getComputedStyle(rowBody).borderLeftColor).to.equal(
      'rgb(0, 51, 102)'
    );
  });

  it('sizes the selection stripe from its own width token', async () => {
    const { rowBody } = await selected('--lr-retrieval-results-selected-width: 5px');
    expect(getComputedStyle(rowBody).borderLeftWidth).to.equal('5px');
  });

  it('renders byte-identical to the brand token when unset', async () => {
    const { el, rowBody } = await selected();
    expect(getComputedStyle(rowBody).borderLeftColor).to.equal(
      resolvedInShadow(
        el,
        'border-left-color: var(--lr-color-brand)',
        'border-left-color'
      )
    );
  });

  it('is accessible with the selected-row prop themed', async () => {
    const { el } = await selected(
      '--lr-retrieval-results-selected-border-color: rgb(0, 51, 102)'
    );
    await expect(el).to.be.accessible();
  });
});

// Grouped mode always renders through the internal `<lr-virtual-list>`, so every row-level part
// below lives one shadow boundary deeper than this component's own shadow root. The flat path
// renders the identical template directly into this component's shadow root; both are asserted.
describe('row styling across both rendering paths', () => {
  async function render(
    path: 'flat' | 'virtualized'
  ): Promise<{ el: LyraRetrievalResults; root: ParentNode }> {
    const el = (await fixture(
      html`<lr-retrieval-results
        grouping=${path === 'virtualized' ? 'source' : 'none'}
      ></lr-retrieval-results>`
    )) as LyraRetrievalResults;
    el.chunks = chunks;
    el.selectedChunkIds = ['c2']; // c2 is the top-scoring chunk and the only one carrying metadata
    await el.updateComplete;
    await nextFrame();
    const list = el.shadowRoot!.querySelector('lr-virtual-list');
    expect(!!list, `${path}: virtual-list presence`).to.equal(
      path === 'virtualized'
    );
    return { el, root: list ? list.shadowRoot! : el.shadowRoot! };
  }

  for (const path of ['flat', 'virtualized'] as const) {
    describe(path, () => {
      it('offsets the per-row checkbox from the row body', async () => {
        const { root } = await render(path);
        const select = root.querySelector('[part~="select"]') as HTMLElement;
        expect(getComputedStyle(select).flexGrow).to.equal('0');
        expect(
          parseFloat(getComputedStyle(select).marginTop)
        ).to.be.greaterThan(0);
      });

      it('gives the row body a transparent indicator border that turns brand-colored once selected', async () => {
        const { el, root } = await render(path);
        const bodies = [
          ...root.querySelectorAll('[part~="row-body"]'),
        ] as HTMLElement[];
        expect(bodies.length).to.equal(3);
        const selected = root.querySelector(
          '[part~="row-body-selected"]'
        ) as HTMLElement;
        expect(
          parseFloat(getComputedStyle(selected).borderLeftWidth)
        ).to.be.greaterThan(0);
        expect(getComputedStyle(selected).borderLeftColor).to.equal(
          resolvedInShadow(el, 'color: var(--lr-color-brand)', 'color')
        );
        const unselected = root.querySelector(
          '[part~="row-body"]:not([data-selected])'
        ) as HTMLElement;
        expect(getComputedStyle(unselected).borderLeftColor).to.equal(
          'rgba(0, 0, 0, 0)'
        );
        expect(
          parseFloat(getComputedStyle(unselected).paddingLeft)
        ).to.be.greaterThan(0);
      });

      it('lays the metadata list out as a wrapping, quiet-toned dl', async () => {
        const { el, root } = await render(path);
        const dl = root.querySelector('[part~="metadata"]') as HTMLElement;
        expect(getComputedStyle(dl).display).to.equal('flex');
        expect(getComputedStyle(dl).flexWrap).to.equal('wrap');
        expect(getComputedStyle(dl).color).to.equal(
          resolvedInShadow(el, 'color: var(--lr-color-text-quiet)', 'color')
        );
        const entry = root.querySelector(
          '[part~="metadata-entry"]'
        ) as HTMLElement;
        expect(getComputedStyle(entry).display).to.equal('flex');
      });

      it('emphasizes the metadata term without fixed generated punctuation and resets the value margin', async () => {
        const { el, root } = await render(path);
        const term = root.querySelector(
          '[part~="metadata-term"]'
        ) as HTMLElement;
        expect(getComputedStyle(term).fontWeight).to.equal(
          resolvedInShadow(
            el,
            'font-weight: var(--lr-font-weight-medium)',
            'font-weight'
          )
        );
        expect(getComputedStyle(term, '::after').content).to.equal('none');
        const value = root.querySelector(
          '[part~="metadata-value"]'
        ) as HTMLElement;
        expect(getComputedStyle(value).marginTop).to.equal('0px');
        expect(getComputedStyle(value).overflowWrap).to.equal('anywhere');
      });

      it('is accessible', async () => {
        const { el } = await render(path);
        await expect(el).to.be.accessible();
      });
    });
  }

  it('lays the row wrapper out identically in both paths', async () => {
    const flat = await render('flat');
    const flatRow = flat.root.querySelector('[part~="row"]') as HTMLElement;
    const virtual = await render('virtualized');
    const virtualRow = virtual.root.querySelector(
      '[part~="row"]'
    ) as HTMLElement;
    for (const row of [flatRow, virtualRow]) {
      const style = getComputedStyle(row);
      expect(style.display).to.equal('flex');
      expect(alignmentKeyword(style.alignItems)).to.equal('flex-start');
      expect(parseFloat(style.paddingLeft)).to.be.greaterThan(0);
    }
  });

  it('draws a single row bottom divider without a duplicate nested chunk border in both flat and virtualized paths', async () => {
    for (const mode of ['flat', 'virtualized'] as const) {
      const { root } = await render(mode);
      const row = root.querySelector('[part~="row"]') as HTMLElement;
      const inspector = row.querySelector('lr-chunk-inspector') as LyraChunkInspector;
      const chunk = inspector.shadowRoot!.querySelector('[part~="chunk"]') as HTMLElement;
      expect(getComputedStyle(row).borderBottomStyle, `${mode} row divider`).to.equal('solid');
      expect(parseFloat(getComputedStyle(row).borderBottomWidth), `${mode} row divider width`).to.be.greaterThan(0);
      expect(getComputedStyle(chunk).borderBottomStyle, `${mode} nested chunk divider`).to.equal('none');
    }
  });

  it('styles the group header rendered by the internal virtual-list', async () => {
    const { el, root } = await render('virtualized');
    const header = root.querySelector('[part~="group"]') as HTMLElement;
    expect(header.textContent).to.include('curie-bio.pdf');
    // The list's own `group` styling supplies the surface/quiet/semibold treatment; this component
    // adds the separator between the header and the first row under it.
    expect(getComputedStyle(header).borderBottomStyle).to.equal('solid');
    expect(
      parseFloat(getComputedStyle(header).borderBottomWidth)
    ).to.be.greaterThan(0);
    expect(getComputedStyle(header).borderBottomColor).to.equal(
      resolvedInShadow(el, 'color: var(--lr-color-border-subtle)', 'color')
    );
    expect(getComputedStyle(header).backgroundColor).to.equal(
      resolvedInShadow(
        el,
        'background: var(--lr-color-surface)',
        'background-color'
      )
    );
  });

  it('exposes its own row parts and the nested chunk-inspector parts to a consumer stylesheet', async () => {
    const sheet = document.createElement('style');
    sheet.textContent = `
      lr-retrieval-results::part(group-header) { letter-spacing: 1px; }
      lr-retrieval-results::part(select) { letter-spacing: 2px; }
      lr-retrieval-results::part(row-body) { letter-spacing: 3px; }
      lr-retrieval-results::part(row-body-selected) { letter-spacing: 4px; }
      lr-retrieval-results::part(metadata) { letter-spacing: 5px; }
      lr-retrieval-results::part(metadata-entry) { letter-spacing: 6px; }
      lr-retrieval-results::part(metadata-term) { letter-spacing: 7px; }
      lr-retrieval-results::part(metadata-value) { letter-spacing: 8px; }
      lr-retrieval-results::part(chunk-score-fill-success) { background: rgb(10, 11, 12); }
      lr-retrieval-results::part(chunk-open-button) { letter-spacing: 9px; }
    `;
    document.head.appendChild(sheet);
    try {
      const { root } = await render('virtualized');
      const spacing = (selector: string): string =>
        getComputedStyle(root.querySelector(selector) as HTMLElement)
          .letterSpacing;
      expect(spacing('[part~="group"]')).to.equal('1px');
      expect(spacing('[part~="select"]')).to.equal('2px');
      expect(spacing('[part~="row-body"]:not([data-selected])')).to.equal(
        '3px'
      );
      expect(spacing('[part~="row-body-selected"]')).to.equal('4px');
      expect(spacing('[part~="metadata"]')).to.equal('5px');
      expect(spacing('[part~="metadata-entry"]')).to.equal('6px');
      expect(spacing('[part~="metadata-term"]')).to.equal('7px');
      expect(spacing('[part~="metadata-value"]')).to.equal('8px');

      // Two shadow hops deep: the per-row <lr-chunk-inspector> forwards its own parts into the
      // virtual-list's tree, which forwards them onward from here.
      const inspectors = [
        ...root.querySelectorAll('lr-chunk-inspector'),
      ] as LyraChunkInspector[];
      const fill = inspectors
        .map((i) => i.shadowRoot!.querySelector('[part~="score-fill-success"]'))
        .find(Boolean) as HTMLElement;
      expect(getComputedStyle(fill).backgroundColor).to.equal(
        'rgb(10, 11, 12)'
      );
      const openButton = inspectors[0]!.shadowRoot!.querySelector(
        '[part~="open-button"]'
      ) as HTMLElement;
      expect(getComputedStyle(openButton).letterSpacing).to.equal('9px');
    } finally {
      sheet.remove();
    }
  });
});

describe('styling', () => {
  it('paints load-more hover feedback under a real pointer', async () => {
    const el = await fixture<LyraRetrievalResults>(html`
      <lr-retrieval-results
        has-more
        style="--lr-color-brand-quiet: rgb(1, 2, 3)"
        .chunks=${chunks}
      ></lr-retrieval-results>
    `);
    const target = el.shadowRoot!.querySelector<HTMLElement>('[part="load-more"]')!;
    target.scrollIntoView({ block: 'center' });
    const rect = target.getBoundingClientRect();
    try {
      await sendMouse({
        type: 'move',
        position: [
          Math.round(rect.left + rect.width / 2),
          Math.round(rect.top + rect.height / 2),
        ],
      });
      await waitUntil(
        () => getComputedStyle(target).backgroundColor === 'rgb(1, 2, 3)',
        'the retrieval load-more hover background never painted'
      );
    } finally {
      await resetMouse();
    }
  });
});
