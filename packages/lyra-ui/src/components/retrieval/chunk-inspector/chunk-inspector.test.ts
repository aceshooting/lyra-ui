import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { twoFrames as nextFrame } from '../../../../test/frames.js';
import { resolvedInShadow } from '../../../../test/shadow-style.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-chunk-inspector.js';
import type { LyraChunkInspector, LyraChunk } from '../../lr-chunk-inspector.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
// Registers the real 'ar' catalog so the ar-EG/ar-u-nu-arab locale tests below -- which exercise
// number-formatting and score-percentage rendering, not string-catalog completeness -- resolve
// every key they incidentally touch (chunkInspectorLabel, sourcePageSuffix, chunkScore,
// scoreTierHigh, showMore) instead of tripping the partial-catalog fallback warning.
import '../../../translations/ar.js';
// The shipped 'ar' catalog does not yet translate the per-chunk toggle name.
for (const locale of ['ar-u-nu-arab', 'ar-EG']) expectLocaleFallback(locale, ['retrievalShowMoreWithContext']);

const chunks: LyraChunk[] = [
  { id: 'c1', text: 'Radium and polonium were both discovered by Marie and Pierre Curie in 1898.', score: 0.92, sourceId: 's1', title: 'curie-bio.pdf', page: 3 },
  { id: 'c2', text: 'Marie Curie won the Nobel Prize in Physics in 1903.', score: 0.6, sourceId: 's1', page: 5 },
  { id: 'c3', text: 'Unrelated background text about the periodic table.', score: 0.2, sourceId: 's2' },
];

it('defaults to empty chunks, default thresholds, sort="score", virtualizeAt=50, size="m"', async () => {
  const el = (await fixture(html`<lr-chunk-inspector></lr-chunk-inspector>`)) as LyraChunkInspector;
  expect(el.chunks).to.deep.equal([]);
  expect(el.thresholds).to.deep.equal({ high: 0.75, medium: 0.5 });
  expect(el.sort).to.equal('score');
  expect(el.virtualizeAt).to.equal(50);
  expect(el.size).to.equal('m');
});

it('sorts descending by score by default', async () => {
  const el = (await fixture(html`<lr-chunk-inspector></lr-chunk-inspector>`)) as LyraChunkInspector;
  el.chunks = chunks;
  await el.updateComplete;
  const titles = [...el.shadowRoot!.querySelectorAll('[part="title"]')].map((t) => t.textContent);
  expect(titles[0]).to.include('curie-bio.pdf');
});

it('names each open control by its sorted ordinal and supports a containing list override', async () => {
  const el = (await fixture(html`<lr-chunk-inspector></lr-chunk-inspector>`)) as LyraChunkInspector;
  el.chunks = chunks;
  await el.updateComplete;
  const buttons = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="open-button"]')];
  expect(buttons[0]!.getAttribute('aria-label')).to.include('Result 1 of 3');
  expect(buttons[1]!.getAttribute('aria-label')).to.include('Result 2 of 3');
  el.chunks = [chunks[0]!];
  el.ordinalIndex = 4;
  el.ordinalTotal = 8;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="open-button"]')!.getAttribute('aria-label')).to.include('Result 4 of 8');
  el.ordinalIndex = undefined;
  el.ordinalTotal = undefined;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="open-button"]')!.getAttribute('aria-label')).to.include('Result 1 of 1');
});

it('drops its own group, list and listitem semantics when a containing list supplies the ordinal', async () => {
  const el = (await fixture(html`<lr-chunk-inspector></lr-chunk-inspector>`)) as LyraChunkInspector;
  el.chunks = [chunks[0]!];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[role="group"], [role="list"], [role="listitem"]').length).to.equal(3);
  el.ordinalIndex = 1;
  el.ordinalTotal = 3;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[role="group"], [role="list"], [role="listitem"]').length).to.equal(0);
});

it('omits blank and later-duplicate chunk ids before sorting, current state, and actions', async () => {
  const el = (await fixture(
    html`<lr-chunk-inspector active-chunk-id="duplicate"></lr-chunk-inspector>`,
  )) as LyraChunkInspector;
  el.chunks = [
    { id: '', text: 'empty', score: 1, sourceId: 's0', title: 'Empty id' },
    { id: 'duplicate', text: 'first', score: 0.2, sourceId: 's1', title: 'First owner' },
    { id: 'middle', text: 'middle', score: 0.5, sourceId: 's2', title: 'Middle score' },
    { id: '   ', text: 'blank', score: 1, sourceId: 's3', title: 'Blank id' },
    { id: 'duplicate', text: 'later', score: 0.9, sourceId: 's4', title: 'Later duplicate' },
  ];
  await el.updateComplete;

  const rows = [...el.shadowRoot!.querySelectorAll('[part~="chunk"]')];
  expect(rows.length).to.equal(2);
  expect(
    rows.map((row) => row.querySelector('[part="title"]')!.textContent),
  ).to.deep.equal(['Middle score', 'First owner']);
  expect(
    rows.filter((row) => row.getAttribute('aria-current') === 'true').length,
  ).to.equal(1);

  const openPending = oneEvent(el, 'lr-chunk-open');
  (rows[1]!.querySelector('[part="open-button"]') as HTMLButtonElement).click();
  expect((await openPending).detail.chunkId).to.equal('duplicate');
});

it('preserves given order when sort="none"', async () => {
  const el = (await fixture(html`<lr-chunk-inspector></lr-chunk-inspector>`)) as LyraChunkInspector;
  el.chunks = [chunks[2]!, chunks[0]!];
  el.sort = 'none';
  await el.updateComplete;
  const rows = el.shadowRoot!.querySelectorAll('[part="chunk"]');
  expect(rows.length).to.equal(2);
  // Given order is [c3 (untitled, score 0.2), c1 ('curie-bio.pdf', score 0.92)] -- a score sort
  // would put c1 first, so matching titles to this exact order proves sort="none" is honored.
  const titles = [...rows].map((row) => row.querySelector('[part="title"]')!.textContent);
  expect(titles[0]).to.include('Untitled source');
  expect(titles[1]).to.include('curie-bio.pdf');
});

it('uses one Tab stop for chunk actions and moves between rows and RTL actions', async () => {
  const el = await fixture<LyraChunkInspector>(html`<lr-chunk-inspector
    dir="rtl" .chunks=${chunks}
  ></lr-chunk-inspector>`);
  const root = el.shadowRoot!;
  const actions = [...root.querySelectorAll<HTMLButtonElement>('[part="open-button"], [part="toggle"]')];
  expect(actions.map((action) => action.tabIndex)).to.deep.equal([0, -1, -1, -1, -1, -1]);

  await focusByKeyboard(actions[0]!);
  await sendKeys({ press: 'ArrowDown' });
  await waitUntil(() => root.activeElement === actions[2], 'ArrowDown focuses the second open action');
  await sendKeys({ press: 'ArrowLeft' });
  await waitUntil(() => root.activeElement === actions[3], 'ArrowLeft focuses the RTL disclosure');
  await sendKeys({ press: 'End' });
  await waitUntil(() => root.activeElement === actions[5], 'End reaches the final row in the same column');
  await sendKeys({ press: 'ArrowRight' });
  await waitUntil(() => root.activeElement === actions[4], 'ArrowRight returns to the open action');
  await sendKeys({ press: 'ArrowLeft' });
  await waitUntil(() => root.activeElement === actions[5], 'ArrowLeft returns to the disclosure');
  const shortcut = new KeyboardEvent('keydown', { key: 'ArrowUp', altKey: true, cancelable: true });
  actions[5]!.dispatchEvent(shortcut);
  expect(shortcut.defaultPrevented).to.equal(false);
  const handled = new KeyboardEvent('keydown', { key: 'ArrowUp', cancelable: true });
  handled.preventDefault();
  actions[5]!.dispatchEvent(handled);
  expect(root.activeElement === actions[5]).to.equal(true);
  expect(actions.map((action) => action.tabIndex)).to.deep.equal([-1, -1, -1, -1, -1, 0]);

  el.size = 's';
  await el.updateComplete;
  expect([...root.querySelectorAll<HTMLButtonElement>('[part="open-button"]')].map((action) => action.tabIndex))
    .to.deep.equal([-1, -1, 0]);
  const denseAction = root.querySelectorAll<HTMLButtonElement>('[part="open-button"]')[2]!;
  await focusByKeyboard(denseAction);
  const inline = new KeyboardEvent('keydown', { key: 'ArrowRight', cancelable: true });
  denseAction.dispatchEvent(inline);
  expect(inline.defaultPrevented).to.equal(false);

  el.chunks = [chunks[0]!];
  el.size = 'm';
  await el.updateComplete;
  const single = [...root.querySelectorAll<HTMLButtonElement>('[part="open-button"], [part="toggle"]')];
  expect(single.map((action) => action.tabIndex)).to.deep.equal([0, 0]);
  const down = new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true });
  single[0]!.dispatchEvent(down);
  expect(down.defaultPrevented).to.equal(false);
});

it('moves keyboard focus across the virtual render window', async () => {
  const many = Array.from({ length: 120 }, (_, index) => ({ ...chunks[0]!, id: String(index) }));
  const el = await fixture<LyraChunkInspector>(html`<lr-chunk-inspector .chunks=${many}></lr-chunk-inspector>`);
  const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
  await list.updateComplete;
  const root = list.shadowRoot!;
  const action = (index: number) => root.querySelector<HTMLButtonElement>(`[data-row-index="${index}"] [part="open-button"]`);
  expect(action(many.length - 1) === null).to.equal(true);
  await focusByKeyboard(action(0)!);
  await sendKeys({ press: 'End' });
  await waitUntil(() => action(many.length - 1) !== null && root.activeElement === action(many.length - 1),
    'End reaches the last chunk outside the initial window');
  expect(root.querySelectorAll('button[tabindex="0"]').length).to.equal(1);
  await sendKeys({ press: 'Home' });
  await waitUntil(() => action(0) !== null && root.activeElement === action(0), 'Home returns to the first chunk');
});

it('moves the virtual row Tab stop into the viewport after the focused row loses focus', async () => {
  const many = Array.from({ length: 120 }, (_, index) => ({ ...chunks[0]!, id: String(index) }));
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <lr-chunk-inspector .chunks=${many}></lr-chunk-inspector>
    <button type="button">After chunks</button>
  </div>`);
  const el = wrapper.querySelector('lr-chunk-inspector')!;
  await el.updateComplete;
  const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
  await list.updateComplete;
  const root = list.shadowRoot!;
  const first = root.querySelector<HTMLButtonElement>('[part="open-button"]')!;
  await focusByKeyboard(first);
  list.scrollToIndex(65, { align: 'start', behavior: 'auto' });
  await waitUntil(() => root.querySelector('[data-row-index="65"]') !== null, 'a later window is rendered');
  expect(root.activeElement === first).to.equal(true);
  expect(first.tabIndex).to.equal(0);
  const after = wrapper.querySelector('button')!;
  await sendKeys({ press: 'Tab' });
  await waitUntil(() => document.activeElement === after, 'Tab leaves the virtual list');
  await waitUntil(() => {
    const current = root.querySelector('button[tabindex="0"]');
    return current !== null && current !== first;
  }, 'a visible row becomes the action Tab stop');
});

it('does not reclaim focus when a virtual jump is superseded by leaving the inspector', async () => {
  const many = Array.from({ length: 120 }, (_, index) => ({ ...chunks[0]!, id: String(index) }));
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <lr-chunk-inspector .chunks=${many}></lr-chunk-inspector>
    <button type="button">After chunks</button>
  </div>`);
  const el = wrapper.querySelector('lr-chunk-inspector')!;
  await el.updateComplete;
  const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
  await list.updateComplete;
  const first = list.shadowRoot!.querySelector<HTMLButtonElement>('[part="open-button"]')!;
  const after = wrapper.querySelector('button')!;
  await focusByKeyboard(first);
  const scrollToIndex = list.scrollToIndex;
  list.scrollToIndex = () => scrollToIndex.call(list, 65, { behavior: 'auto' });
  try {
    first.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', cancelable: true }));
    await waitUntil(() => list.shadowRoot!.querySelector('[data-row-index="65"]') !== null, 'an intermediate row is mounted');
    expect(list.shadowRoot!.activeElement === first).to.equal(true);
  } finally {
    list.scrollToIndex = scrollToIndex;
  }
  list.scrollToIndex(119, { behavior: 'auto' });
  await focusByKeyboard(after);
  await waitUntil(() => list.shadowRoot!.querySelector('[data-row-index="119"]') !== null, 'the last row is mounted');
  expect(document.activeElement === after).to.equal(true);
});

it('keeps both actions tabbable for a single virtualized chunk', async () => {
  const el = await fixture<LyraChunkInspector>(html`<lr-chunk-inspector
    virtualize-at="0" .chunks=${[chunks[0]!]}
  ></lr-chunk-inspector>`);
  const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
  await list.updateComplete;
  const actions = [...list.shadowRoot!.querySelectorAll<HTMLButtonElement>('button')];
  expect(actions.map((action) => action.tabIndex)).to.deep.equal([0, 0]);
});

it('renders score as visible percent text and a tone-mapped fill', async () => {
  const el = (await fixture(html`<lr-chunk-inspector></lr-chunk-inspector>`)) as LyraChunkInspector;
  el.chunks = [chunks[0]!];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part~="score"]')!.textContent).to.include('92%');
  const fill = el.shadowRoot!.querySelector('[part~="score-fill"]') as HTMLElement;
  expect(fill.getAttribute('data-tone')).to.equal('success');
  expect(el.shadowRoot!.querySelector('[part="score-bar"]')!.getAttribute('aria-hidden')).to.equal('true');
});

it('clamps hostile scores to the documented 0-100 display range and keeps sorting finite', async () => {
  const el = (await fixture(html`<lr-chunk-inspector sort="score"></lr-chunk-inspector>`)) as LyraChunkInspector;
  el.chunks = [
    { id: 'nan', text: 'nan', score: Number.NaN, sourceId: 's1', title: 'nan' },
    { id: 'high', text: 'high', score: 2, sourceId: 's1', title: 'high' },
    { id: 'low', text: 'low', score: -1, sourceId: 's1', title: 'low' },
  ];
  await el.updateComplete;

  const rows = [...el.shadowRoot!.querySelectorAll('[part~="chunk"]')];
  expect(rows.map((row) => row.querySelector('[part~="title"]')!.textContent?.trim())).to.deep.equal(['high', 'nan', 'low']);
  expect(el.shadowRoot!.querySelector('[part~="score"]')!.textContent).to.include('100%');
  expect((el.shadowRoot!.querySelectorAll('[part~="score-fill"]')[2] as HTMLElement).style.getPropertyValue('inline-size')).to.equal('0%');
});

it('maps score tiers per thresholds: high >= 0.75 success, medium >= 0.5 warning, else low danger', async () => {
  const el = (await fixture(html`<lr-chunk-inspector></lr-chunk-inspector>`)) as LyraChunkInspector;
  el.chunks = chunks;
  await el.updateComplete;
  const fills = [...el.shadowRoot!.querySelectorAll('[part~="score-fill"]')];
  expect(fills.map((f) => f.getAttribute('data-tone'))).to.deep.equal(['success', 'warning', 'danger']);
});

it('emits lr-chunk-open with chunkId/sourceId/anchor when a chunk title is activated', async () => {
  const el = (await fixture(html`<lr-chunk-inspector></lr-chunk-inspector>`)) as LyraChunkInspector;
  el.chunks = [{ ...chunks[0]!, anchor: { kind: 'page', page: 3 } }];
  await el.updateComplete;
  const listener = oneEvent(el, 'lr-chunk-open');
  (el.shadowRoot!.querySelector('[part="open-button"]') as HTMLButtonElement).click();
  const event = await listener;
  expect(event.detail).to.deep.equal({ chunkId: 'c1', sourceId: 's1', anchor: { kind: 'page', page: 3 } });
});

it('toggles per-chunk text expand state, keyed by id, surviving a chunks reassignment', async () => {
  const el = (await fixture(html`<lr-chunk-inspector></lr-chunk-inspector>`)) as LyraChunkInspector;
  el.chunks = chunks;
  await el.updateComplete;
  const toggle = el.shadowRoot!.querySelector('[part="toggle"]') as HTMLButtonElement;
  const toggles: unknown[] = [];
  el.addEventListener('lr-toggle', (event) => toggles.push((event as CustomEvent).detail));
  toggle.click();
  expect(toggles).to.deep.equal([{ itemId: chunks[0]!.id, expanded: true }]);
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="toggle"]')!.getAttribute('aria-expanded')).to.equal('true');

  el.chunks = [...chunks];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="toggle"]')!.getAttribute('aria-expanded')).to.equal('true');
});

it('size="s" rows have no text preview and no expand toggle', async () => {
  const el = (await fixture(html`<lr-chunk-inspector size="s"></lr-chunk-inspector>`)) as LyraChunkInspector;
  el.chunks = chunks;
  await el.updateComplete;
  expect((el.shadowRoot!.querySelector('[part="text"]')) == null).to.be.true;
  expect((el.shadowRoot!.querySelector('[part="toggle"]')) == null).to.be.true;
});

it('renders through the internal virtual-list once chunks exceeds virtualizeAt', async () => {
  const many: LyraChunk[] = Array.from({ length: 5 }, (_, i) => ({ id: `c${i}`, text: `chunk ${i}`, score: 0.5, sourceId: 's1' }));
  const el = (await fixture(html`<lr-chunk-inspector virtualize-at="3"></lr-chunk-inspector>`)) as LyraChunkInspector;
  el.chunks = many;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('lr-virtual-list')).to.exist;
});

it('hands the virtual list a stable items array and key function across unrelated re-renders', async () => {
  const many: LyraChunk[] = Array.from({ length: 5 }, (_, i) => ({ id: `c${i}`, text: `chunk ${i}`, score: i / 5, sourceId: 's1' }));
  const el = (await fixture(html`<lr-chunk-inspector virtualize-at="3"></lr-chunk-inspector>`)) as LyraChunkInspector;
  el.chunks = many;
  await el.updateComplete;
  const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
  const firstItems = list.items;
  const firstKeyFunction = list.keyFunction;

  // An update that touches neither `chunks` nor `sort` must not force the list to rebuild its
  // O(n) offsets/identities, which it keys on the reference identity of both of these.
  el.activeChunkId = 'c2';
  await el.updateComplete;
  expect(list.items === firstItems, 'the sorted items array keeps its identity').to.equal(true);
  expect(list.keyFunction === firstKeyFunction, 'the key function keeps its identity').to.equal(true);

  el.size = 's';
  await el.updateComplete;
  expect(list.items === firstItems).to.equal(true);
  expect(list.keyFunction === firstKeyFunction).to.equal(true);

  // A genuine input change still produces a fresh sorted view.
  el.chunks = [...many].reverse();
  await el.updateComplete;
  expect(list.items === firstItems, 'a new chunks array recomputes the sort').to.equal(false);
  expect(list.keyFunction === firstKeyFunction, 'but the key function is still the same one').to.equal(true);
  expect((list.items as LyraChunk[]).map((c) => c.id)).to.deep.equal(['c4', 'c3', 'c2', 'c1', 'c0']);

  el.sort = 'none';
  const beforeSortChange = list.items;
  await el.updateComplete;
  expect(list.items === beforeSortChange, 'a sort change recomputes too').to.equal(false);
});

it('normalizes a NaN virtualizeAt to the default (50) instead of silently disabling virtualization', async () => {
  // A small chunk count (3, well below the real default of 50) -- proves the NaN falls back to a
  // real, non-negative default rather than an always-false comparison letting virtualization run
  // at any size: with the guard in place, 3 chunks stay in the plain (non-virtualized) list.
  const el = (await fixture(html`<lr-chunk-inspector virtualize-at="not-a-number"></lr-chunk-inspector>`)) as LyraChunkInspector;
  expect(Number.isNaN(el.virtualizeAt)).to.be.true;
  el.chunks = chunks;
  await el.updateComplete;
  expect((el.shadowRoot!.querySelector('lr-virtual-list')) == null).to.be.true;
  expect(el.shadowRoot!.querySelectorAll('[part="chunk"]').length).to.equal(chunks.length);
});

it('shows chunkInspectorEmpty when chunks is empty', async () => {
  const el = (await fixture(html`<lr-chunk-inspector></lr-chunk-inspector>`)) as LyraChunkInspector;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="empty"]')!.getAttribute('heading')).to.equal('No chunks retrieved');
});

it('routes every localized string through this.localize(), provable via a .strings override reaching the rendered DOM', async () => {
  // .chunks is supplied in the initial template, not assigned after mount: the empty-state
  // branch calls this.localize('chunkInspectorEmpty'), a key this test's .strings override
  // deliberately omits (it is not what this test asserts), so a transient empty first render
  // under locale="fr" would otherwise fall through to the unregistered 'fr' catalog and warn.
  const el = (await fixture(
    html`<lr-chunk-inspector
      locale="fr"
      .chunks=${[{ id: 'c1', text: 'texte', score: 0.92, sourceId: 's1' }]}
      .strings=${{
        chunkInspectorLabel: 'Extraits récupérés',
        chunkInspectorOpenOrdinal: 'Extrait {index} sur {total}',
        chunkScore: 'Pertinence {percent}%',
        scoreTierHigh: 'Pertinence élevée',
        showMore: 'Voir plus',
        retrievalShowMoreWithContext: 'Voir plus : {label}',
        retrievalShowLessWithContext: 'Voir moins : {label}',
        showLess: 'Voir moins',
        untitledSource: 'Source sans titre',
      }}
    ></lr-chunk-inspector>`,
  )) as LyraChunkInspector;
  await el.updateComplete;

  expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Extraits récupérés');
  expect(el.shadowRoot!.querySelector('[part~="score"]')!.textContent).to.include('Pertinence 92%');
  expect(el.shadowRoot!.querySelector('[part="title"]')!.textContent).to.equal('Source sans titre');
  expect(el.shadowRoot!.querySelector('[part="open-button"]')!.getAttribute('aria-label')).to.equal(
    new Intl.ListFormat('fr', { style: 'short', type: 'conjunction' }).format([
      'Extrait 1 sur 1',
      'Source sans titre',
      'Pertinence élevée',
    ]),
  );
  expect(el.shadowRoot!.querySelector('[part="toggle"]')!.textContent!.trim()).to.equal('Voir plus');

  (el.shadowRoot!.querySelector('[part="toggle"]') as HTMLButtonElement).click();
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="toggle"]')!.textContent!.trim()).to.equal('Voir moins');
});

it('localizes the empty-state message via a .strings override, not a hardcoded English string', async () => {
  const el = (await fixture(
    html`<lr-chunk-inspector .strings=${{ chunkInspectorEmpty: 'Aucun extrait récupéré' }}></lr-chunk-inspector>`,
  )) as LyraChunkInspector;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="empty"]')!.getAttribute('heading')).to.equal('Aucun extrait récupéré');
});

it('keeps one populated owner across explicit-empty and dynamic host naming', async () => {
  const el = (await fixture(
    html`<lr-chunk-inspector
      label="Chunk fallback"
      aria-label="Author chunks"
      .chunks=${chunks}
    ></lr-chunk-inspector>`,
  )) as LyraChunkInspector;
  const base = el.shadowRoot!.querySelector('[part="base"]')!;
  expect(base.getAttribute('role')).to.equal(null);
  expect(el.getAttribute('aria-label')).to.equal('Author chunks');
  expect(base.getAttribute('aria-label')).to.equal(null);
  el.setAttribute('aria-label', '');
  await el.updateComplete;
  expect(el.getAttribute('aria-label')).to.equal('');
  expect(base.getAttribute('aria-label')).to.equal('');
  expect(base.getAttribute('role')).to.equal('group');
  el.setAttribute('aria-label', 'Revised chunks');
  await el.updateComplete;
  expect(el.getAttribute('aria-label')).to.equal('Revised chunks');
  expect(base.getAttribute('aria-label')).to.equal(null);
  expect(base.getAttribute('role')).to.equal(null);
});

it('is accessible with mixed-tier chunks', async () => {
  const el = (await fixture(html`<lr-chunk-inspector></lr-chunk-inspector>`)) as LyraChunkInspector;
  el.chunks = chunks;
  await el.updateComplete;
  await expect(el).to.be.accessible();
});

it('renders explicit true and false aria-current values for the stateful chunk set', async () => {
  const el = (await fixture(
    html`<lr-chunk-inspector active-chunk-id="c2" .chunks=${chunks}></lr-chunk-inspector>`,
  )) as LyraChunkInspector;
  const rows = [...el.shadowRoot!.querySelectorAll('[part~="chunk"]')];
  expect(rows.map((row) => row.getAttribute('aria-current'))).to.deep.equal([
    'false',
    'true',
    'false',
  ]);
});

describe('current-chunk cssprop escape hatch', () => {
  async function current(style = ''): Promise<{ el: LyraChunkInspector; chunk: HTMLElement }> {
    const wrapper = (await fixture(
      html`<div style=${style}><lr-chunk-inspector active-chunk-id="c1"></lr-chunk-inspector></div>`,
    )) as HTMLElement;
    const el = wrapper.querySelector('lr-chunk-inspector') as LyraChunkInspector;
    el.chunks = chunks;
    await el.updateComplete;
    const chunk = el.shadowRoot!.querySelector('[part~="chunk"][aria-current="true"]') as HTMLElement;
    return { el, chunk };
  }

  it('recolors the current chunk background from an ancestor via --lr-chunk-inspector-current-bg', async () => {
    const { chunk } = await current('--lr-chunk-inspector-current-bg: rgb(0, 51, 102)');
    expect(getComputedStyle(chunk).backgroundColor).to.equal('rgb(0, 51, 102)');
  });

  it('restores the current chunk score color from an ancestor via --lr-chunk-inspector-current-color', async () => {
    const { chunk } = await current('--lr-chunk-inspector-current-color: rgb(51, 25, 0)');
    const score = chunk.querySelector('[part~="score"]') as HTMLElement;
    expect(getComputedStyle(score).color).to.equal('rgb(51, 25, 0)');
  });

  it('renders byte-identical to the brand-quiet token when unset', async () => {
    const { el, chunk } = await current();
    expect(getComputedStyle(chunk).backgroundColor).to.equal(
      resolvedInShadow(el, 'background: var(--lr-color-brand-quiet)', 'background-color'),
    );
  });

  // The current chunk's score line is deliberately NOT text-quiet: that token only reaches 4.24:1
  // against brand-quiet, under the WCAG AA floor. A non-current chunk keeps the quiet treatment.
  it('lifts the current chunk score to full-strength text, leaving non-current rows quiet', async () => {
    const { el, chunk } = await current();
    const currentScore = chunk.querySelector('[part~="score"]') as HTMLElement;
    expect(getComputedStyle(currentScore).color).to.equal(resolvedInShadow(el, 'color: var(--lr-color-text)', 'color'));
    const otherScore = el.shadowRoot!.querySelector('[part~="chunk"][aria-current="false"] [part~="score"]') as HTMLElement;
    expect(getComputedStyle(otherScore).color).to.equal(
      resolvedInShadow(el, 'color: var(--lr-color-text-quiet)', 'color'),
    );
  });

  // Axe runs against the DEFAULT current-chunk rendering: the chunk's own title/score/text keep the
  // library text tokens, so contrast is only guaranteed against the brand-quiet default this hatch
  // falls back to. Picking the override color is the consumer's contrast responsibility, exactly as
  // for any other bg-only cssprop.
  it('is accessible in the current-chunk state', async () => {
    const { el } = await current();
    await expect(el).to.be.accessible();
  });
});

// Both rendering paths have to present identically. Below `virtualize-at` a chunk row is committed
// into this component's own shadow root; above it the identical row template becomes
// `<lr-virtual-list>`'s `renderItem` and is committed inside *that* component's shadow root, one
// boundary further in. Every assertion below runs against both.
describe('row styling across both rendering paths', () => {
  // v0 scores 0.2 (low -> danger tone) and is the current chunk; the rest score 0.9 (high ->
  // success). `sort="none"` keeps v0 first so the current row is always the rendered one.
  function manyChunks(n: number): LyraChunk[] {
    return Array.from({ length: n }, (_, i) => ({
      id: `v${i}`,
      text: `Chunk ${i} body text, long enough that the collapsed preview genuinely needs clamping to three lines rather than fitting on one.`,
      score: i === 0 ? 0.2 : 0.9,
      sourceId: 's1',
      title: `doc-${i}.pdf`,
    }));
  }

  async function render(path: 'flat' | 'virtualized'): Promise<{ el: LyraChunkInspector; root: ParentNode }> {
    const el = (await fixture(
      html`<lr-chunk-inspector
        virtualize-at=${path === 'virtualized' ? '2' : '500'}
        sort="none"
        active-chunk-id="v0"
      ></lr-chunk-inspector>`,
    )) as LyraChunkInspector;
    el.chunks = manyChunks(5);
    await el.updateComplete;
    await nextFrame();
    const list = el.shadowRoot!.querySelector('lr-virtual-list');
    expect(!!list, `${path}: virtual-list presence`).to.equal(path === 'virtualized');
    if (list) {
      await waitUntil(() => {
        const boxes = [...list.shadowRoot!.querySelectorAll('[part~="chunk"]')].map(row => row.getBoundingClientRect());
        return boxes.length > 1 && boxes.every((box, index) => index === 0 || box.top >= boxes[index - 1]!.bottom - 0.5);
      }, 'measured virtual rows must stop overlapping before styling and accessibility checks');
    }
    return { el, root: list ? list.shadowRoot! : el.shadowRoot! };
  }

  for (const path of ['flat', 'virtualized'] as const) {
    describe(path, () => {
      it('lays the chunk row out as a bordered column', async () => {
        const { root } = await render(path);
        const chunk = root.querySelector('[part~="chunk"]') as HTMLElement;
        const style = getComputedStyle(chunk);
        expect(style.display).to.equal('flex');
        expect(style.flexDirection).to.equal('column');
        expect(parseFloat(style.borderBottomWidth)).to.be.greaterThan(0);
      });

      it('tints the current chunk and lifts its score line to full-strength text', async () => {
        const { el, root } = await render(path);
        const current = root.querySelector('[part~="chunk-current"]') as HTMLElement;
        expect(getComputedStyle(current).backgroundColor).to.equal(
          resolvedInShadow(el, 'background: var(--lr-color-brand-quiet)', 'background-color'),
        );
        const currentScore = current.querySelector('[part~="score"]') as HTMLElement;
        expect(getComputedStyle(currentScore).color).to.equal(resolvedInShadow(el, 'color: var(--lr-color-text)', 'color'));

        const otherScore = root.querySelector('[part~="chunk"][aria-current="false"] [part~="score"]') as HTMLElement;
        expect(getComputedStyle(otherScore).color).to.equal(
          resolvedInShadow(el, 'color: var(--lr-color-text-quiet)', 'color'),
        );
      });

      it('tone-maps the score fill and sizes the score bar track', async () => {
        const { el, root } = await render(path);
        const danger = root.querySelector('[part~="score-fill-danger"]') as HTMLElement;
        expect(getComputedStyle(danger).backgroundColor).to.equal(
          resolvedInShadow(el, 'background: var(--lr-color-danger)', 'background-color'),
        );
        const success = root.querySelector('[part~="score-fill-success"]') as HTMLElement;
        expect(getComputedStyle(success).backgroundColor).to.equal(
          resolvedInShadow(el, 'background: var(--lr-color-success)', 'background-color'),
        );
        const bar = root.querySelector('[part~="score-bar"]') as HTMLElement;
        expect(getComputedStyle(bar).overflow).to.equal('hidden');
        expect(parseFloat(getComputedStyle(bar).height)).to.be.greaterThan(0);
      });

      it('clamps the collapsed text preview and unclamps it once expanded', async () => {
        const { el, root } = await render(path);
        // Chromium reports `display: -webkit-box` as `flow-root` in computed style, so the clamp
        // itself (which is what the rule exists for) is the assertion that actually means anything.
        const clamped = root.querySelector('[part~="text-clamped"]') as HTMLElement;
        expect(getComputedStyle(clamped).webkitLineClamp).to.equal('3');
        expect(getComputedStyle(clamped).overflow).to.equal('hidden');

        (root.querySelector('[part~="toggle"]') as HTMLButtonElement).click();
        await el.updateComplete;
        await nextFrame();
        const expanded = root.querySelector('[part~="chunk"] [part~="text"]') as HTMLElement;
        expect(expanded.hasAttribute('data-clamped')).to.be.false;
        expect(getComputedStyle(expanded).webkitLineClamp).to.equal('none');
        expect(getComputedStyle(expanded).overflow).to.equal('visible');
      });

      it('renders open-button as a borderless brand-colored text button', async () => {
        const { el, root } = await render(path);
        const button = root.querySelector('[part~="open-button"]') as HTMLElement;
        const style = getComputedStyle(button);
        expect(style.color).to.equal(resolvedInShadow(el, 'color: var(--lr-color-brand)', 'color'));
        expect(style.borderTopStyle).to.equal('none');
        expect(style.paddingTop).to.equal('0px');
        expect(style.cursor).to.equal('pointer');
      });

      it('renders toggle as a borderless brand-colored text button', async () => {
        const { el, root } = await render(path);
        const toggle = root.querySelector('[part~="toggle"]') as HTMLElement;
        const style = getComputedStyle(toggle);
        expect(style.color).to.equal(resolvedInShadow(el, 'color: var(--lr-color-brand)', 'color'));
        expect(style.borderTopStyle).to.equal('none');
      });

      it('is accessible', async () => {
        const { el } = await render(path);
        await expect(el).to.be.accessible();
      });
    });
  }

  it('exposes every row part to a consumer stylesheet while virtualized', async () => {
    const sheet = document.createElement('style');
    sheet.textContent = `
      lr-chunk-inspector::part(chunk) { outline-color: rgb(1, 2, 3); }
      lr-chunk-inspector::part(chunk-current) { outline-color: rgb(4, 5, 6); }
      lr-chunk-inspector::part(score) { letter-spacing: 3px; }
      lr-chunk-inspector::part(score-current) { letter-spacing: 4px; }
      lr-chunk-inspector::part(score-bar) { outline-color: rgb(7, 8, 9); }
      lr-chunk-inspector::part(score-fill-danger) { background: rgb(10, 11, 12); }
      lr-chunk-inspector::part(open-button) { letter-spacing: 5px; }
      lr-chunk-inspector::part(title) { letter-spacing: 6px; }
      lr-chunk-inspector::part(text) { letter-spacing: 7px; }
      lr-chunk-inspector::part(text-clamped) { letter-spacing: 8px; }
      lr-chunk-inspector::part(toggle) { letter-spacing: 9px; }
    `;
    document.head.appendChild(sheet);
    try {
      const { root } = await render('virtualized');
      const current = root.querySelector('[part~="chunk-current"]') as HTMLElement;
      expect(getComputedStyle(current).outlineColor).to.equal('rgb(4, 5, 6)');
      const other = root.querySelector('[part~="chunk"][aria-current="false"]') as HTMLElement;
      expect(getComputedStyle(other).outlineColor).to.equal('rgb(1, 2, 3)');
      expect(getComputedStyle(current.querySelector('[part~="score"]') as HTMLElement).letterSpacing).to.equal('4px');
      expect(getComputedStyle(other.querySelector('[part~="score"]') as HTMLElement).letterSpacing).to.equal('3px');
      expect(getComputedStyle(root.querySelector('[part~="score-bar"]') as HTMLElement).outlineColor).to.equal('rgb(7, 8, 9)');
      expect(getComputedStyle(root.querySelector('[part~="score-fill-danger"]') as HTMLElement).backgroundColor).to.equal(
        'rgb(10, 11, 12)',
      );
      expect(getComputedStyle(root.querySelector('[part~="open-button"]') as HTMLElement).letterSpacing).to.equal('5px');
      expect(getComputedStyle(root.querySelector('[part~="title"]') as HTMLElement).letterSpacing).to.equal('6px');
      expect(getComputedStyle(root.querySelector('[part~="text-clamped"]') as HTMLElement).letterSpacing).to.equal('8px');
      expect(getComputedStyle(root.querySelector('[part~="toggle"]') as HTMLElement).letterSpacing).to.equal('9px');
    } finally {
      sheet.remove();
    }
  });
});

it('renders open-button and toggle hover/focus-visible feedback', async () => {
  const el = await fixture<LyraChunkInspector>(html`
    <lr-chunk-inspector data-lr-theme-scope
      style="--lr-focus-ring-width: 6px; --lr-focus-ring-color: rgb(4, 5, 6)"
      .chunks=${[chunks[0]!]}
    ></lr-chunk-inspector>
  `);
  const targets = ['open-button', 'toggle'].map(
    (part) => el.shadowRoot!.querySelector<HTMLElement>(`[part~="${part}"]`)!
  );

  try {
    for (const target of targets) {
      await hoverUntilMatched(
        target,
        `${target.getAttribute('part')} never received hover`
      );
      await waitUntil(
        () => getComputedStyle(target).textDecorationLine.includes('underline'),
        `${target.getAttribute('part')} never painted its hover underline`
      );

      await sendKeys({ press: 'Tab' });
      target.focus();
      await waitUntil(() => {
        const computed = getComputedStyle(target);
        return computed.outlineWidth === '6px' && computed.outlineColor === 'rgb(4, 5, 6)';
      }, `${target.getAttribute('part')} never painted its keyboard focus ring`);
    }
  } finally {
    await resetMouse();
  }
});

it('formats visible score percentages with the effective locale', async () => {
  const el = (await fixture(
    html`<lr-chunk-inspector lang="ar-EG" .chunks=${[chunks[0]!]}></lr-chunk-inspector>`,
  )) as LyraChunkInspector;
  expect(el.shadowRoot!.querySelector('[part~="score"]')!.textContent)
    .to.include(new Intl.NumberFormat('ar-EG').format(92));
});

it('isolates chunk text bidi under dir="rtl" so trailing punctuation does not jump to the front', async () => {
  const wrapper = await fixture(html`<div dir="rtl"><lr-chunk-inspector></lr-chunk-inspector></div>`);
  const el = wrapper.querySelector('lr-chunk-inspector') as LyraChunkInspector;
  el.chunks = [chunks[0]!];
  await el.updateComplete;
  const text = el.shadowRoot!.querySelector('[part~="text"]') as HTMLElement;
  expect(getComputedStyle(text).unicodeBidi).to.equal('isolate');
});

it('formats finite numeric page locators with the effective locale while retaining string locators verbatim', async () => {
  const locale = 'ar-u-nu-arab';
  const numericPage = new Intl.NumberFormat(locale).format(3);
  // This test isolates digit formatting (the {page} placeholder), not the sourcePageSuffix
  // template wording, so it pins the template text explicitly rather than depending on which
  // locale happens to be registered -- the real 'ar' catalog's own translation would otherwise
  // satisfy the assertions below just as well, but implicitly and in a different language.
  const el = (await fixture(
    html`<lr-chunk-inspector
      lang=${locale}
      sort="none"
      .strings=${{ sourcePageSuffix: '{base} — p. {page}' }}
    ></lr-chunk-inspector>`,
  )) as LyraChunkInspector;
  el.chunks = [
    { id: 'numeric-page', text: 'numeric', score: 0.9, sourceId: 's1', title: 'Report', page: 3 },
    { id: 'string-page', text: 'string', score: 0.8, sourceId: 's2', title: 'Appendix', page: '3' },
  ];
  await el.updateComplete;

  const titles = [...el.shadowRoot!.querySelectorAll('[part="title"]')].map((title) => title.textContent?.trim());
  const names = [...el.shadowRoot!.querySelectorAll('[part="open-button"]')].map((button) => button.getAttribute('aria-label'));
  expect(titles).to.deep.equal([`Report — p. ${numericPage}`, 'Appendix — p. 3']);
  expect(names[0]).to.include(`Report — p. ${numericPage}`);
  expect(names[1]).to.include('Appendix — p. 3');
});

describe('lr-chunk-inspector disclosure events', () => {
  it('fires lr-toggle in both directions, and never the removed lr-chunk-toggle or lr-expand', async () => {
    const el = await fixture<LyraChunkInspector>(html`<lr-chunk-inspector .chunks=${chunks}></lr-chunk-inspector>`);
    const seen: { type: string; detail: unknown; cancelable: boolean }[] = [];
    for (const type of ['lr-toggle', 'lr-chunk-toggle', 'lr-expand']) {
      el.addEventListener(type, (event) => {
        const custom = event as CustomEvent;
        seen.push({ type, detail: { ...custom.detail }, cancelable: custom.cancelable });
      });
    }
    const toggle = el.shadowRoot!.querySelector('[part="toggle"]') as HTMLButtonElement;
    toggle.click();
    await el.updateComplete;
    toggle.click();
    await el.updateComplete;
    const id = chunks[0]!.id;
    expect(seen).to.deep.equal([
      { type: 'lr-toggle', detail: { itemId: id, expanded: true }, cancelable: false },
      { type: 'lr-toggle', detail: { itemId: id, expanded: false }, cancelable: false },
    ]);
  });
});

describe('lr-chunk-inspector size and the retired compact alias', () => {
  const observe = (el: LyraChunkInspector): string =>
    ['text', 'toggle', 'open-button']
      .map((part) => el.shadowRoot!.querySelectorAll(`[part~="${part}"]`).length)
      .join('|');
  const mount = (markup: ReturnType<typeof html>) => fixture<LyraChunkInspector>(markup);

  it('renders dense rows for size="s" with canonical defaults', async () => {
    let dense = '';
    let regular = '';
    dense = observe(await mount(html`<lr-chunk-inspector size="s" .chunks=${chunks}></lr-chunk-inspector>`));
    regular = observe(await mount(html`<lr-chunk-inspector .chunks=${chunks}></lr-chunk-inspector>`));
    expect(dense).to.equal('0|0|3');
    expect(regular).to.equal('3|3|3');
  });
});

it('keeps the virtual list scroll and range events inside', async () => {
  const leaked: string[] = [];
  const onLeak = (event: Event): void => {
    leaked.push(event.type);
  };
  const names = ['lr-virtual-scroll', 'lr-visible-range-change'];
  for (const name of names) document.addEventListener(name, onLeak);
  try {
    const many = Array.from({ length: 12 }, (_, index) => ({ id: `m${index}`, text: 'x', score: 0.5, sourceId: 's', title: `T${index}` }));
    const el = (await fixture(html`<lr-chunk-inspector virtualize-at="3" .chunks=${many}></lr-chunk-inspector>`)) as LyraChunkInspector;
    const list = el.shadowRoot!.querySelector('lr-virtual-list') as HTMLElement & { updateComplete: Promise<unknown>; scrollToIndex(index: number, options?: { align?: 'start'; behavior?: 'auto' }): void };
    await list.updateComplete;
    list.scrollToIndex(8, { align: 'start', behavior: 'auto' });
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  } finally {
    for (const name of names) document.removeEventListener(name, onLeak);
  }
  expect(leaked).to.deep.equal([]);
});

it('expands the chunks named by expandedChunkIds and keeps that property in step with the toggle', async () => {
  const el = (await fixture(html`<lr-chunk-inspector .chunks=${chunks} .expandedChunkIds=${['c2']}></lr-chunk-inspector>`)) as LyraChunkInspector;
  const toggles = (): HTMLElement[] => [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="toggle"]')];
  expect(toggles().map((toggle) => toggle.getAttribute('aria-expanded'))).to.deep.equal(['false', 'true', 'false']);
  const toggled = oneEvent(el, 'lr-toggle');
  toggles()[0]!.click();
  expect((await toggled).detail).to.deep.equal({ itemId: 'c1', expanded: true });
  expect(el.expandedChunkIds).to.deep.equal(['c2', 'c1']);
  toggles()[1]!.click();
  expect(el.expandedChunkIds).to.deep.equal(['c1']);
});

it('keeps an explicitly empty label empty and uses the localized name only when label is omitted', async () => {
  const empty = (await fixture(html`<lr-chunk-inspector label="" .chunks=${chunks}></lr-chunk-inspector>`)) as LyraChunkInspector;
  expect(empty.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('');
  const omitted = (await fixture(html`<lr-chunk-inspector .chunks=${chunks}></lr-chunk-inspector>`)) as LyraChunkInspector;
  expect(omitted.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Retrieved chunks');
});

it('falls back to the default tiers when thresholds is not an object', async () => {
  const el = (await fixture(html`<lr-chunk-inspector .chunks=${chunks}></lr-chunk-inspector>`)) as LyraChunkInspector;
  (el as unknown as { thresholds: unknown }).thresholds = undefined;
  await el.updateComplete;
  const tones = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="score-fill"]')].map((fill) => fill.dataset['tone']);
  expect(tones).to.deep.equal(['success', 'warning', 'danger']);
});

it('treats inverted thresholds like the same pair in order', async () => {
  const tones = async (thresholds: { high: number; medium: number }): Promise<(string | undefined)[]> => {
    const el = (await fixture(html`<lr-chunk-inspector .thresholds=${thresholds} .chunks=${chunks}></lr-chunk-inspector>`)) as LyraChunkInspector;
    return [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="score-fill"]')].map((fill) => fill.dataset['tone']);
  };
  expect(await tones({ high: 0.3, medium: 0.95 })).to.deep.equal(await tones({ high: 0.95, medium: 0.3 }));
});

it('marks the current row with an outline under forced colors', async () => {
  const el = (await fixture(html`<lr-chunk-inspector active-chunk-id="c2" .chunks=${chunks}></lr-chunk-inspector>`)) as LyraChunkInspector;
  const current = el.shadowRoot!.querySelector('[part~="chunk-current"]')!;
  expect(getComputedStyle(current).outlineStyle).to.equal('none');
  try {
    await setForcedColors('active');
    expect(getComputedStyle(current).outlineStyle).to.equal('solid');
  } finally {
    await setForcedColors('none');
  }
});

it('names each per-chunk expand toggle with its visible text first and the chunk title', async () => {
  const el = (await fixture(html`<lr-chunk-inspector .chunks=${chunks}></lr-chunk-inspector>`)) as LyraChunkInspector;
  await el.updateComplete;
  const names = [...el.shadowRoot!.querySelectorAll('[part="toggle"]')].map((t) => t.getAttribute('aria-label'));
  expect(names.length).to.be.greaterThan(1);
  expect(new Set(names).size, names.join('|')).to.equal(names.length);
  for (const name of names) expect(name!.startsWith('Show more')).to.equal(true);
});

it('draws the open-button and toggle focus rings inside the chunk row', async () => {
  const el = (await fixture(html`<lr-chunk-inspector .chunks=${chunks}></lr-chunk-inspector>`)) as LyraChunkInspector;
  await el.updateComplete;
  for (const part of ['open-button', 'toggle']) {
    const control = el.shadowRoot!.querySelector(`[part~="${part}"]`) as HTMLElement;
    await focusByKeyboard(control);
    expect(parseFloat(getComputedStyle(control).outlineOffset), part).to.be.lessThan(0);
  }
});

it('isolates only the caller title inside the localized page suffix under RTL', async () => {
  const el = (await fixture(html`<lr-chunk-inspector dir="rtl" .chunks=${[chunks[0]!]}></lr-chunk-inspector>`)) as LyraChunkInspector;
  await waitUntil(() => el.shadowRoot!.querySelector('[part="title"]') !== null);
  const title = el.shadowRoot!.querySelector('[part="title"]')!;
  const node = title.querySelector('bdi');
  expect(node ? `${node.getAttribute('dir')}:${node.textContent}` : null).to.equal('auto:curie-bio.pdf');
  expect(title.textContent!.includes('3')).to.equal(true);
});
