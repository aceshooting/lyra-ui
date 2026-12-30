import { twoFrames as nextFrame } from '../../../../test/frames.js';
import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-retrieval-results.js';
import type { LyraRetrievalResults } from '../../lr-retrieval-results.js';
import type { LyraChunkInspector } from '../chunk-inspector/chunk-inspector.class.js';
import type { LyraCheckbox } from '../../forms/checkbox/checkbox.class.js';
import type { RetrievalChunk } from '../../../ai/types.js';
import { sendKeys } from '@web/test-runner-commands';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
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

describe('row checkbox containment', () => {
  const CHECKBOX_EVENTS = ['lr-change-request', 'input', 'change', 'lr-input', 'lr-change'];

  function trackLeaks(el: HTMLElement): { leaked: string[]; stop: () => void } {
    const leaked: string[] = [];
    const onHost = (event: Event): void => {
      leaked.push(`host:${event.type}`);
    };
    const onDocument = (event: Event): void => {
      leaked.push(`document:${event.type}`);
    };
    for (const name of CHECKBOX_EVENTS) {
      el.addEventListener(name, onHost);
      document.addEventListener(name, onDocument);
    }
    return {
      leaked,
      stop: () => {
        for (const name of CHECKBOX_EVENTS) {
          el.removeEventListener(name, onHost);
          document.removeEventListener(name, onDocument);
        }
      },
    };
  }

  function rowCheckbox(el: LyraRetrievalResults, chunkId: string): LyraCheckbox {
    return el.shadowRoot!.querySelector<LyraCheckbox>(`lr-checkbox[data-chunk-id="${chunkId}"]`)!;
  }

  it('keeps the toggle proposal and its input/change aliases inside for native pointer and keyboard activation while lr-selection-change still reports', async () => {
    const el = await fixture<LyraRetrievalResults>(
      html`<lr-retrieval-results .chunks=${chunks}></lr-retrieval-results>`
    );
    await el.updateComplete;
    const first = rowCheckbox(el, 'c2');
    const second = rowCheckbox(el, 'c1');
    await first.updateComplete;
    const proposals: CustomEvent<{ checked: boolean }>[] = [];
    const onProposal = (event: Event): void => {
      proposals.push(event as CustomEvent<{ checked: boolean }>);
    };
    const selections: string[][] = [];
    const onSelect = (event: Event): void => {
      selections.push([...(event as CustomEvent<SelectionDetail>).detail.selectedChunkIds]);
    };
    first.addEventListener('lr-change-request', onProposal);
    second.addEventListener('lr-change-request', onProposal);
    el.addEventListener('lr-selection-change', onSelect);
    const { leaked, stop } = trackLeaks(el);
    try {
      await resetMouse();
      first.scrollIntoView({ block: 'center', inline: 'center' });
      const rect = first.getBoundingClientRect();
      await sendMouse({
        type: 'click',
        position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)],
      });
      await waitUntil(() => selections.length === 1, 'native pointer activation did not select a row');

      second.focus();
      await sendKeys({ press: 'Space' });
      await waitUntil(() => selections.length === 2, 'keyboard activation did not select a row');
    } finally {
      await resetMouse();
      stop();
      first.removeEventListener('lr-change-request', onProposal);
      second.removeEventListener('lr-change-request', onProposal);
      el.removeEventListener('lr-selection-change', onSelect);
    }

    expect(leaked).to.deep.equal([]);
    expect(proposals.map((event) => event.detail.checked)).to.deep.equal([true, true]);
    expect(
      proposals.map((event) => event.defaultPrevented),
      'containment never cancels the child proposal'
    ).to.deep.equal([false, false]);
    expect(selections).to.deep.equal([['c2'], ['c2', 'c1']]);
  });

  it('keeps a checkbox-level veto authoritative while containing the proposal', async () => {
    const el = await fixture<LyraRetrievalResults>(
      html`<lr-retrieval-results .chunks=${chunks}></lr-retrieval-results>`
    );
    await el.updateComplete;
    const checkbox = rowCheckbox(el, 'c2');
    await checkbox.updateComplete;
    const vetoes: boolean[] = [];
    const onProposal = (event: Event): void => {
      event.preventDefault();
      vetoes.push(event.defaultPrevented);
    };
    let selects = 0;
    const onSelect = (): void => {
      selects += 1;
    };
    checkbox.addEventListener('lr-change-request', onProposal);
    el.addEventListener('lr-selection-change', onSelect);
    const { leaked, stop } = trackLeaks(el);
    try {
      checkbox.focus();
      await sendKeys({ press: 'Space' });
      await waitUntil(() => vetoes.length === 1, 'keyboard activation did not propose a toggle');
      await checkbox.updateComplete;
      await el.updateComplete;
    } finally {
      stop();
      checkbox.removeEventListener('lr-change-request', onProposal);
      el.removeEventListener('lr-selection-change', onSelect);
    }

    expect(vetoes).to.deep.equal([true]);
    expect(leaked).to.deep.equal([]);
    expect(selects).to.equal(0);
    expect(el.selectedChunkIds).to.deep.equal([]);
    expect(checkbox.checked).to.equal(false);
  });
});

describe('lr-retrieval-results retired selectable alias', () => {
  const observe = (el: LyraRetrievalResults): string => String(el.shadowRoot!.querySelectorAll('lr-checkbox').length);
  const mount = (markup: ReturnType<typeof html>) => fixture<LyraRetrievalResults>(markup);

  it('applies without-selection with canonical defaults', async () => {
    let canonical = '';
    let plain = '';
    canonical = observe(await mount(html`<lr-retrieval-results .chunks=${chunks} without-selection></lr-retrieval-results>`));
    plain = observe(await mount(html`<lr-retrieval-results .chunks=${chunks}></lr-retrieval-results>`));
    expect(canonical).to.not.equal(plain);
  });
});

describe('lr-retrieval-results retired dedupe alias', () => {
  const duplicates: RetrievalChunk[] = [
    { id: 'dup', text: 'a', score: 0.3, source: { id: 's1', name: 'a.pdf' } },
    { id: 'dup', text: 'b', score: 0.8, source: { id: 's1', name: 'a.pdf' } },
    { id: 'other', text: 'c', score: 0.5, source: { id: 's2', name: 'b.pdf' } },
  ];
  // The switch never changes the rendered rows, so the observable result is the row list itself
  // plus the canonical state it resolves to.
  const observe = (el: LyraRetrievalResults): string =>
    JSON.stringify([
      el.withoutDedupe,
      el.hasAttribute('without-dedupe'),
      flatRows(el).map(
        (row) => (row.querySelector('lr-chunk-inspector') as LyraChunkInspector).chunks[0]!.text
      ),
    ]);
  const mount = (markup: ReturnType<typeof html>) => fixture<LyraRetrievalResults>(markup);

  it('applies without-dedupe with canonical defaults', async () => {
    let canonical = '';
    let plain = '';
    canonical = observe(await mount(html`<lr-retrieval-results .chunks=${duplicates} without-dedupe></lr-retrieval-results>`));
    plain = observe(await mount(html`<lr-retrieval-results .chunks=${duplicates}></lr-retrieval-results>`));
    expect(canonical).to.not.equal(plain);
  });
});

function inspectorFor(el: LyraRetrievalResults, id: string): LyraChunkInspector | null {
  for (const root of [el.shadowRoot!, vlist(el)?.shadowRoot].filter((r): r is ShadowRoot => !!r)) {
    const found = root.querySelector<LyraChunkInspector>(`lr-chunk-inspector[data-chunk-id="${id}"]`);
    if (found) return found;
  }
  return null;
}

const isExpanded = (inspector: LyraChunkInspector): boolean =>
  inspector.shadowRoot!.querySelector('[part="toggle"]')!.getAttribute('aria-expanded') === 'true';

describe('review fixes', () => {
  it('reports a selection change as lr-selection-change, and never the removed lr-select', async () => {
    const el = (await fixture(html`<lr-retrieval-results .chunks=${chunks}></lr-retrieval-results>`)) as LyraRetrievalResults;
    const seen: string[] = [];
    el.addEventListener('lr-selection-change', (event) => {
      const detail = (event as CustomEvent<{ selectedChunkIds: string[]; chunks: RetrievalChunk[] }>).detail;
      seen.push(`selection:${detail.selectedChunkIds}:${detail.chunks.map((chunk) => chunk.id)}`);
    });
    el.addEventListener('lr-select', () => seen.push('select'));
    clickCheckbox(el.shadowRoot!.querySelector('lr-checkbox') as LyraCheckbox);
    await el.updateComplete;
    expect(seen).to.deep.equal(['selection:c2:c2']);
  });

  it('passes each inspector only its own expansion across toggles and sorting', async () => {
    const el = await fixture<LyraRetrievalResults>(html`<lr-retrieval-results .chunks=${chunks}></lr-retrieval-results>`);
    for (const id of ['c1', 'c2']) {
      const row = inspectorFor(el, id)!;
      await row.updateComplete;
      row.shadowRoot!.querySelector<HTMLButtonElement>('[part="toggle"]')!.click();
      await el.updateComplete;
    }
    el.sort = 'none';
    await el.updateComplete;
    for (const [index, chunk] of chunks.entries()) {
      const row = inspectorFor(el, chunk.id)!;
      await row.updateComplete;
      expect(row.ordinalIndex).to.equal(index + 1);
      expect(isExpanded(row)).to.equal(index < 2);
      expect(row.expandedChunkIds).to.deep.equal(index < 2 ? [chunk.id] : []);
    }
  });

  it('keeps a row\'s expansion toggle and the virtual list events inside', async () => {
    const many = Array.from({ length: 12 }, (_, index) => ({ id: `m${index}`, text: 'text', score: 0.9 - index / 100, source: { id: 's', name: 'doc.pdf' } }));
    const leaked: string[] = [];
    const names = ['lr-chunk-toggle', 'lr-toggle', 'lr-virtual-scroll', 'lr-visible-range-change'];
    const onLeak = (event: Event): void => {
      leaked.push(event.type);
    };
    for (const name of names) document.addEventListener(name, onLeak);
    try {
      const el = (await fixture(html`<lr-retrieval-results virtualize-at="3" .chunks=${many}></lr-retrieval-results>`)) as LyraRetrievalResults;
      await vlist(el).updateComplete;
      await nextFrame();
      const inspector = inspectorFor(el, 'm0')!;
      await inspector.updateComplete;
      inspector.shadowRoot!.querySelector<HTMLElement>('[part="toggle"]')!.click();
      vlist(el).scrollToIndex(8, { align: 'start', behavior: 'auto' });
      await nextFrame();
    } finally {
      for (const name of names) document.removeEventListener(name, onLeak);
    }
    expect(leaked).to.deep.equal([]);
  });

  it('keeps a row\'s expansion when the list re-sorts', async () => {
    const el = (await fixture(html`<lr-retrieval-results .chunks=${chunks}></lr-retrieval-results>`)) as LyraRetrievalResults;
    const first = inspectorFor(el, 'c1')!;
    await first.updateComplete;
    first.shadowRoot!.querySelector<HTMLElement>('[part="toggle"]')!.click();
    await el.updateComplete;
    el.chunks = [{ id: 'c0', text: 'new', score: 0.99, source: { id: 's9', name: 'new.pdf' } }, ...chunks];
    await el.updateComplete;
    const moved = inspectorFor(el, 'c1')!;
    await moved.updateComplete;
    expect(isExpanded(moved)).to.equal(true);
    const other = inspectorFor(el, 'c2')!;
    await other.updateComplete;
    expect(isExpanded(other)).to.equal(false);
  });

  it('collapses a row on a second toggle and forgets the expansion of a chunk that leaves the list', async () => {
    const el = (await fixture(html`<lr-retrieval-results .chunks=${chunks}></lr-retrieval-results>`)) as LyraRetrievalResults;
    const first = inspectorFor(el, 'c1')!;
    await first.updateComplete;
    const toggle = () => inspectorFor(el, 'c1')!.shadowRoot!.querySelector<HTMLElement>('[part="toggle"]')!.click();
    toggle();
    await el.updateComplete;
    await first.updateComplete;
    expect(isExpanded(first)).to.equal(true);
    toggle();
    await el.updateComplete;
    await first.updateComplete;
    expect(isExpanded(first)).to.equal(false);

    toggle();
    await el.updateComplete;
    el.chunks = chunks.filter((chunk) => chunk.id !== 'c1');
    await el.updateComplete;
    expect(inspectorFor(el, 'c1') === null).to.equal(true);
    el.chunks = chunks;
    await el.updateComplete;
    const back = inspectorFor(el, 'c1')!;
    await back.updateComplete;
    expect(isExpanded(back), 'a returning chunk starts collapsed').to.equal(false);
  });

  it('keeps a row\'s expansion when the virtualized row scrolls out and back', async () => {
    const many = Array.from({ length: 200 }, (_, index) => ({ id: `m${index}`, text: 'text', score: 0.9 - index / 100, source: { id: 's', name: 'doc.pdf' } }));
    const el = (await fixture(html`<lr-retrieval-results virtualize-at="3" .chunks=${many}></lr-retrieval-results>`)) as LyraRetrievalResults;
    await vlist(el).updateComplete;
    await nextFrame();
    const top = inspectorFor(el, 'm0')!;
    await top.updateComplete;
    top.shadowRoot!.querySelector<HTMLElement>('[part="toggle"]')!.click();
    await el.updateComplete;
    vlist(el).scrollToIndex(199, { align: 'start', behavior: 'auto' });
    await nextFrame();
    expect(inspectorFor(el, 'm0') === null).to.equal(true);
    vlist(el).scrollToIndex(0, { align: 'start', behavior: 'auto' });
    await nextFrame();
    await waitUntil(() => inspectorFor(el, 'm0') !== null, 'the first row did not come back');
    const back = inspectorFor(el, 'm0')!;
    await back.updateComplete;
    expect(isExpanded(back)).to.equal(true);
  });

  it('hands each row inspector the same one-chunk array across unrelated updates', async () => {
    const el = (await fixture(html`<lr-retrieval-results .chunks=${chunks}></lr-retrieval-results>`)) as LyraRetrievalResults;
    const before = inspectorFor(el, 'c2')!.chunks;
    clickCheckbox(el.shadowRoot!.querySelector('lr-checkbox') as LyraCheckbox);
    await el.updateComplete;
    el.presentation = 'compact';
    await el.updateComplete;
    expect(inspectorFor(el, 'c2')!.chunks === before).to.equal(true);
  });

  it('bounds the metadata it renders: entry count, long arrays and cycles', async () => {
    const wide = Object.fromEntries(Array.from({ length: 200 }, (_, index) => [`key${index}`, index]));
    const cyclic: { self?: unknown } = {};
    cyclic.self = cyclic;
    const el = (await fixture(html`<lr-retrieval-results
      .chunks=${[{ ...chunks[0]!, metadata: { ...wide, embedding: Array.from({ length: 1536 }, () => 0.01), cyclic } }]}
    ></lr-retrieval-results>`)) as LyraRetrievalResults;
    const entries = el.shadowRoot!.querySelectorAll('[part="metadata-entry"]');
    expect(entries.length).to.be.at.most(33);
    const text = el.shadowRoot!.querySelector('[part="metadata"]')!.textContent!;
    expect(text.length).to.be.lessThan(2_000);
  });
});

describe('lr-retrieval-results controlled rows and forwarding', () => {
  it('prunes a provider-only selection when returning to unchanged local chunks', async () => {
    const el = await fixture<LyraRetrievalResults>(html`
      <lr-retrieval-results .chunks=${[chunks[0]!]}></lr-retrieval-results>
    `);
    const row = { key: 'c2', order: 0, value: chunks[1]! };
    el.dataSource = {
      revision: 1,
      query: async () => ({ total: 1, rows: [row] }),
      lookup: async keys => keys.includes(row.key) ? [row] : [],
      locate: async () => 0,
    };
    const box = () => vlist(el)?.shadowRoot?.querySelector<LyraCheckbox>('[part="select"][data-chunk-id="c2"]');
    await waitUntil(() => box()?.disabled === false);
    const selections: string[][] = [];
    el.addEventListener('lr-selection-change', event => selections.push([...event.detail.selectedChunkIds]));
    box()!.click();
    await waitUntil(() => selections.length === 1);
    expect(el.selectedChunkIds).to.deep.equal(['c2']);

    el.dataSource = undefined;
    await el.updateComplete;
    expect(flatRows(el).length).to.equal(1);
    expect(el.selectedChunkIds).to.deep.equal([]);
    expect(selections).to.deep.equal([['c2'], []]);
  });

  it('renders the results assigned by a selection pruning listener', async () => {
    const el = await fixture<LyraRetrievalResults>(html`
      <lr-retrieval-results .chunks=${chunks} .selectedChunkIds=${['c1', 'c2']}></lr-retrieval-results>
    `);
    const first = inspectorFor(el, 'c2')!;
    await first.updateComplete;
    first.shadowRoot!.querySelector<HTMLElement>('[part="toggle"]')!.click();
    await el.updateComplete;
    await first.updateComplete;
    expect(isExpanded(first)).to.equal(true);

    const selections: string[][] = [];
    const records: string[][] = [];
    el.addEventListener('lr-selection-change', () => { el.chunks = []; });
    el.addEventListener('lr-selection-change', event => {
      selections.push([...event.detail.selectedChunkIds]);
      records.push(event.detail.chunks.map(chunk => chunk.id));
    });
    el.chunks = [chunks[1]!];
    await el.updateComplete;
    expect(selections).to.deep.equal([['c2'], []]);
    expect(el.selectedChunkIds).to.deep.equal([]);
    expect(records).to.deep.equal(selections);
    expect(el.chunks.length).to.equal(0);
    expect(flatRows(el).length).to.equal(0);
    expect(el.shadowRoot!.querySelectorAll('[part="empty"]').length).to.equal(1);

    el.chunks = [chunks[1]!];
    await el.updateComplete;
    const restored = inspectorFor(el, 'c2')!;
    await restored.updateComplete;
    expect(isExpanded(restored)).to.equal(false);
    expect(el.selectedChunkIds).to.deep.equal([]);
    expect(el.shadowRoot!.querySelector<LyraCheckbox>('[part="select"]')!.checked).to.equal(false);
    expect(selections).to.deep.equal([['c2'], []]);
  });

  it('drops a pending pruning report when a listener takes control of selection', async () => {
    const el = await fixture<LyraRetrievalResults>(html`
      <lr-retrieval-results .chunks=${chunks} .selectedChunkIds=${['c1', 'c2']}></lr-retrieval-results>
    `);
    const selections: string[][] = [];
    el.addEventListener('lr-selection-change', () => {
      el.chunks = [chunks[2]!];
      queueMicrotask(() => { el.selectedChunkIds = ['c3']; });
    }, { once: true });
    el.addEventListener('lr-selection-change', event => selections.push([...event.detail.selectedChunkIds]));
    el.chunks = [chunks[1]!];
    await el.updateComplete;
    await el.updateComplete;
    expect(el.selectedChunkIds).to.deep.equal(['c3']);
    expect(selections).to.deep.equal([['c2']]);
  });

  for (const change of ['removed', 'replaced']) {
    it(`ignores selection, open and expansion from a ${change} row before render`, async () => {
      const el = await fixture<LyraRetrievalResults>(html`<lr-retrieval-results .chunks=${chunks}></lr-retrieval-results>`);
      const box = el.shadowRoot!.querySelector<LyraCheckbox>('[part="select"][data-chunk-id="c1"]')!;
      const inspector = inspectorFor(el, 'c1')!;
      await inspector.updateComplete;
      const events: string[] = [];
      el.addEventListener('lr-selection-change', event => events.push(event.type));
      el.addEventListener('lr-chunk-open', event => events.push(event.type));

      el.chunks = change === 'removed' ? chunks.slice(1) : [{ ...chunks[0]!, text: 'Replacement' }];
      box.click();
      inspector.shadowRoot!.querySelector<HTMLElement>('[part="open-button"]')!.click();
      inspector.shadowRoot!.querySelector<HTMLElement>('[part="toggle"]')!.click();
      await el.updateComplete;
      expect(events).to.deep.equal([]);
      expect(el.selectedChunkIds).to.deep.equal([]);
      if (change === 'replaced') {
        const current = inspectorFor(el, 'c1')!;
        await current.updateComplete;
        expect(isExpanded(current)).to.equal(false);
        expect(box.checked).to.equal(false);
      }
    });
  }

  it('returns a row checkbox to the controlled state when a host refuses the toggle', async () => {
    const el = await fixture<LyraRetrievalResults>(html`<lr-retrieval-results .chunks=${chunks}></lr-retrieval-results>`);
    el.addEventListener('lr-selection-change', () => { el.selectedChunkIds = []; });
    const box = el.shadowRoot!.querySelector<LyraCheckbox>('[part="select"][data-chunk-id="c2"]')!;
    box.click();
    await el.updateComplete;
    expect([box.checked, el.selectedChunkIds.length]).to.deep.equal([false, 0]);
  });

  it('forwards per-instance strings to each row inspector and the spinner', async () => {
    const strings = { showMore: 'Afficher plus', loading: 'Chargement' };
    const el = await fixture<LyraRetrievalResults>(html`<lr-retrieval-results .chunks=${chunks} .strings=${strings}></lr-retrieval-results>`);
    const inspector = el.shadowRoot!.querySelector<LyraChunkInspector>('lr-chunk-inspector')!;
    expect(inspector.strings.showMore).to.equal('Afficher plus');
    el.chunks = [];
    el.loading = true;
    await el.updateComplete;
    const spinner = el.shadowRoot!.querySelector<HTMLElement & { strings: Record<string, unknown> }>('[part="spinner"]')!;
    expect(spinner.strings['loading']).to.equal('Chargement');
  });

  it('keeps metadata for any presentation other than compact', async () => {
    const el = await fixture<LyraRetrievalResults>(html`<lr-retrieval-results .chunks=${chunks} presentation="unknown"></lr-retrieval-results>`);
    expect(el.shadowRoot!.querySelectorAll('[part~="metadata"]').length).to.equal(1);
  });

  it('wraps a long unbroken error inside a narrow allocation', async () => {
    const wrapper = await fixture(html`<div style="inline-size: 240px"><lr-retrieval-results error-text=${'e'.repeat(300)}></lr-retrieval-results></div>`);
    const el = wrapper.querySelector('lr-retrieval-results') as LyraRetrievalResults;
    const error = el.shadowRoot!.querySelector<HTMLElement>('[part="error"]')!;
    expect(error.scrollWidth).to.be.at.most(error.clientWidth + 1);
  });
});

it('keeps a metadata key of any length inside the row, and a short pair on one line', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div style="inline-size: 320px"><lr-retrieval-results></lr-retrieval-results></div>`);
  const el = wrapper.querySelector('lr-retrieval-results')!;
  el.chunks = [{ ...chunks[0]!, metadata: {
    ['W'.repeat(200)]: 'short', author: 'Curie', note: 'a long value '.repeat(20),
  } }];
  await el.updateComplete;
  const boxes = (part: string): DOMRect[] =>
    [...el.shadowRoot!.querySelectorAll(`[part~="${part}"]`)].map((node) => node.getBoundingClientRect());
  const list = boxes('metadata')[0]!;
  const terms = boxes('metadata-term');
  const values = boxes('metadata-value');
  expect([terms.length, values.length]).to.deep.equal([3, 3]);
  for (const box of [...terms, ...values]) expect(box.right).to.be.at.most(list.right + 0.5);
  expect(values[1]!.top, 'the value stands beside its key').to.be.closeTo(terms[1]!.top, 1);
  expect(values[1]!.height, 'on one line').to.be.closeTo(terms[1]!.height, 1);
  expect(values[2]!.top, 'a long value stays beside a short key').to.be.closeTo(terms[2]!.top, 1);
  // The key's box is stretched to its row, so only the text inside it tells whether it was broken.
  const keys = [...el.shadowRoot!.querySelectorAll('[part~="metadata-term"] bdi')].map((node) => node.getBoundingClientRect());
  expect(keys[2]!.height, 'a long value does not squeeze its key').to.be.closeTo(keys[1]!.height, 1);
});
