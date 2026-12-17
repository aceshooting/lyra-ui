import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-trace-tree.js';
import type { LyraTraceTree, TraceTreeSource } from '../../lr-trace-tree.js';
import type { LyraHierarchyRow } from '../../../data-sources.js';
import { recordInlineStyleWrites } from '../../../../test/inline-style-writes.js';
import { MAX_RENDERED_LYRA_SPANS, type LyraSpan } from './span.js';

const SPANS: LyraSpan[] = [
  { id: 'root', name: 'Plan trip', kind: 'agent', startMs: 0, endMs: 400, status: 'success' },
  {
    id: 'search',
    parentId: 'root',
    name: 'web_search',
    kind: 'tool',
    startMs: 10,
    endMs: 120,
    status: 'success',
    tokensIn: 12,
    tokensOut: 340,
    costText: '$0.0021',
    detail: 'Searching flights',
  },
  { id: 'llm', parentId: 'root', name: 'gpt-turbo', kind: 'llm', startMs: 130, endMs: 390, status: 'running' },
];

it('keeps a visible tab stop when a browsed span moves under a collapsed branch without stealing outside focus', async () => {
  const spans: LyraSpan[] = [
    { id: 'root', name: 'Root', kind: 'agent', startMs: 0, endMs: 100, status: 'success' },
    { id: 'left', parentId: 'root', name: 'Left', kind: 'tool', startMs: 1, endMs: 40, status: 'success' },
    { id: 'leaf', parentId: 'left', name: 'Moved span', kind: 'tool', startMs: 2, endMs: 20, status: 'success' },
    { id: 'right', parentId: 'root', name: 'Right', kind: 'tool', startMs: 41, endMs: 90, status: 'success' },
    { id: 'other', parentId: 'right', name: 'Other span', kind: 'tool', startMs: 42, endMs: 80, status: 'success' },
  ];
  const container = await fixture<HTMLElement>(html`<div><lr-trace-tree .spans=${spans}></lr-trace-tree><button>Outside</button></div>`);
  const tree = container.querySelector('lr-trace-tree')!;
  const outside = container.querySelector('button')!;
  const row = (id: string) => tree.shadowRoot!.querySelector<HTMLElement>(`[part="row"][data-id="${id}"]`)!;
  row('right').querySelector<HTMLButtonElement>('[part="toggle"]')!.click();
  await tree.updateComplete;
  expect(row('right').getAttribute('aria-expanded')).to.equal('false');
  await focusByKeyboard(row('leaf'));
  await tree.updateComplete;
  expect(tree.shadowRoot!.activeElement?.getAttribute('data-id')).to.equal('leaf');
  await focusByKeyboard(outside);
  tree.spans = spans.map(span => span.id === 'leaf' ? { ...span, parentId: 'right' } : span);
  await tree.updateComplete;
  const stops = tree.shadowRoot!.querySelectorAll('[part="row"][tabindex="0"]');
  expect(stops.length).to.equal(1);
  expect(stops[0]!.getAttribute('data-id')).to.equal('right');
  expect(tree.shadowRoot!.querySelectorAll('[data-id="leaf"]').length).to.equal(0);
  expect(document.activeElement === outside).to.equal(true);
  await focusByKeyboard(row('right'));
  await sendKeys({ press: 'ArrowRight' });
  await tree.updateComplete;
  expect(row('right').getAttribute('aria-expanded')).to.equal('true');
  expect(row('leaf').getAttribute('aria-level')).to.equal('3');
  await sendKeys({ press: 'ArrowDown' });
  await tree.updateComplete;
  expect(tree.shadowRoot!.activeElement?.getAttribute('data-id')).to.equal('leaf');
});

// These locale-formatting fixtures intentionally retain English messages.
expectLocaleFallback('de-DE', [
  'traceTree',
  'durationSeconds',
  'spanKindAgent',
  'statusSuccess',
  'accessibleLabelSeparator',
]);

expectLocaleFallback('ar-EG', [
  'traceTree',
  'durationMilliseconds',
  'spanKindTool',
  'statusSuccess',
  'accessibleLabelSeparator',
]);

describe('lr-trace-tree remediation', () => {
  const BRANCHES: LyraSpan[] = [
    { id: 'root', name: 'Root', kind: 'agent', startMs: 0, endMs: 400, status: 'success' },
    { id: 'a', parentId: 'root', name: 'A', kind: 'tool', startMs: 10, endMs: 100, status: 'success' },
    { id: 'a1', parentId: 'a', name: 'A1', kind: 'tool', startMs: 20, endMs: 90, status: 'success' },
    { id: 'b', parentId: 'root', name: 'B', kind: 'tool', startMs: 110, endMs: 200, status: 'success' },
    { id: 'b1', parentId: 'b', name: 'B1', kind: 'tool', startMs: 120, endMs: 190, status: 'success' },
  ];
  const tabbable = (el: LyraTraceTree): string | null =>
    el.shadowRoot!.querySelector('[part="row"][tabindex="0"]')!.getAttribute('data-id');

  it('keeps the browsed row, and does not re-scroll, when an unrelated row collapses or spans are re-bound', async () => {
    const el = await fixture<LyraTraceTree>(html`<lr-trace-tree .spans=${BRANCHES} active-span-id="a1"></lr-trace-tree>`);
    let scrolls = 0;
    el.shadowRoot!.querySelector<HTMLElement>('[data-id="a1"]')!.scrollIntoView = () => { scrolls++; };
    el.shadowRoot!.querySelector<HTMLElement>('[data-id="b"]')!.click();
    await el.updateComplete;
    el.shadowRoot!.querySelector('[part="base"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, composed: true }));
    await el.updateComplete;
    expect(tabbable(el)).to.equal('b');
    el.spans = [...BRANCHES];
    await el.updateComplete;
    expect(tabbable(el)).to.equal('b');
    expect(scrolls).to.equal(0);
  });

  it('keeps every span of a large trace whose records carry opaque provider metadata', async () => {
    const spans = Array.from({ length: 6000 }, (_, index) => ({
      id: `s-${index}`, parentId: index === 0 ? undefined : 's-0', name: `Span ${index}`, kind: 'tool' as const,
      startMs: index, endMs: index + 5, status: 'success' as const, tokensIn: 1, tokensOut: 2, costText: '$0', detail: 'd',
      attributes: index === 1 ? new Uint8Array(2) : { a: 1 },
    }));
    const el = await fixture<LyraTraceTree>(html`<lr-trace-tree .spans=${spans}></lr-trace-tree>`);
    expect(el.spans).to.have.lengthOf(6000);
  });

  it('keeps durations in their own column under without-bars and drops the header bar placeholder on a narrow container', async () => {
    const wide = await fixture<HTMLDivElement>(html`<div style="inline-size: 900px"><lr-trace-tree .spans=${SPANS} with-tokens without-bars></lr-trace-tree></div>`);
    const tree = wide.querySelector('lr-trace-tree') as LyraTraceTree;
    const row = tree.shadowRoot!.querySelector('[data-id="root"]')!;
    const duration = row.querySelector('[part="duration"]')!.getBoundingClientRect();
    const tokens = row.querySelector('[part="tokens-in"]')!.getBoundingClientRect();
    expect(duration.width).to.be.greaterThan(20);
    expect(duration.right).to.be.at.most(tokens.left + 1);
    const narrow = await fixture<HTMLDivElement>(html`<div style="inline-size: 300px"><lr-trace-tree .spans=${SPANS} with-tokens></lr-trace-tree></div>`);
    const placeholder = narrow.querySelector('lr-trace-tree')!.shadowRoot!.querySelector('.col-bar') as HTMLElement;
    expect(getComputedStyle(placeholder).display).to.equal('none');
  });

  it('keeps million-scale token counts and long cost text inside their own columns', async () => {
    const spans: LyraSpan[] = [{
      id: 'big', name: 'long-context call', kind: 'llm', startMs: 0, endMs: 3_600_500, status: 'success',
      tokensIn: 1_048_576, tokensOut: 2_500_000, costText: '$12.3456 USD per long-context request',
    }];
    const host = await fixture<HTMLDivElement>(html`<div style="inline-size: 900px"><lr-trace-tree .spans=${spans} with-tokens with-cost></lr-trace-tree></div>`);
    const row = host.querySelector('lr-trace-tree')!.shadowRoot!.querySelector('[data-id="big"]')!;
    const cell = (part: string) => row.querySelector<HTMLElement>(`[part="${part}"]`)!;
    expect(cell('tokens-in').textContent).to.equal('1M');
    expect(cell('tokens-in').title).to.equal('1M');
    expect(row.getAttribute('aria-label')).to.contain('1,048,576');
    for (const part of ['tokens-in', 'tokens-out']) {
      expect(cell(part).scrollWidth, `${part} overflows its track`).to.be.at.most(cell(part).clientWidth);
    }
    for (const part of ['duration', 'cost']) {
      expect(getComputedStyle(cell(part)).overflowX, `${part} paints past its track`).to.equal('hidden');
      expect(getComputedStyle(cell(part)).textOverflow).to.equal('ellipsis');
    }
    expect(cell('cost').title).to.equal('$12.3456 USD per long-context request');
    expect(cell('tokens-in').getBoundingClientRect().right).to.be.at.most(cell('tokens-out').getBoundingClientRect().left + 1);
  });

  it('builds the hierarchy once per update and not at all per key press', async () => {
    const el = await fixture<LyraTraceTree>(html`<lr-trace-tree .spans=${BRANCHES}></lr-trace-tree>`);
    const internals = el as unknown as { buildHierarchy: () => unknown };
    const original = internals.buildHierarchy.bind(el);
    let builds = 0;
    internals.buildHierarchy = () => { builds++; return original(); };
    el.spans = [...BRANCHES];
    await el.updateComplete;
    expect(builds).to.equal(1);
    builds = 0;
    el.shadowRoot!.querySelector('[part="base"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true }));
    await el.updateComplete;
    expect(builds).to.equal(0);
  });

  it('keeps a row on its own span when an earlier sibling is inserted', async () => {
    const el = await fixture<LyraTraceTree>(html`<lr-trace-tree .spans=${BRANCHES}></lr-trace-tree>`);
    const before = el.shadowRoot!.querySelector('[data-id="b"]');
    el.spans = [...BRANCHES, { id: 'early', parentId: 'root', name: 'Early', kind: 'tool', startMs: 5, endMs: 6, status: 'success' }];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[data-id="b"]') === before).to.equal(true);
  });

  it('hides kinds without rescaling the bars or losing the limit notice', async () => {
    const spans: LyraSpan[] = [
      ...Array.from({ length: MAX_RENDERED_LYRA_SPANS }, (_unused, index) => ({
        id: `early-${index}`, name: `Early ${index}`, kind: index === 0 ? ('llm' as const) : ('tool' as const),
        startMs: 0, endMs: 1000, status: 'success' as const,
      })),
      { id: 'late', name: 'Late', kind: 'tool', startMs: 9000, endMs: 10_000, status: 'success' },
    ];
    const el = await fixture<LyraTraceTree>(html`<lr-trace-tree .spans=${spans} .hiddenKinds=${['llm']}></lr-trace-tree>`);
    expect(el.shadowRoot!.querySelectorAll('[part="row"]')).to.have.lengthOf(MAX_RENDERED_LYRA_SPANS - 1);
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="bar"]')!.style.getPropertyValue('inline-size')).to.equal('10%');
    expect(el.shadowRoot!.querySelector('[part="limit"]') !== null).to.equal(true);
  });
});

describe('lr-trace-tree trace extent past the render cap', () => {
  it('scales the duration bars to the whole trace, not just the rows that fit under the cap', async () => {
    const spans: LyraSpan[] = [
      ...Array.from({ length: MAX_RENDERED_LYRA_SPANS }, (_unused, index) => ({
        id: `early-${index}`,
        name: `Early ${index}`,
        kind: 'tool' as const,
        startMs: 0,
        endMs: 1000,
        status: 'success' as const,
      })),
      // Dropped by the 500-span cap, but it still happened: the trace really is 10s long.
      { id: 'late', name: 'Late', kind: 'tool', startMs: 9000, endMs: 10_000, status: 'success' },
    ];
    const el = (await fixture(html`<lr-trace-tree .spans=${spans}></lr-trace-tree>`)) as LyraTraceTree;
    await el.updateComplete;

    const bars = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="bar"]')];
    expect(bars.length, 'the row projection stays capped').to.equal(MAX_RENDERED_LYRA_SPANS);
    expect(
      bars[0]!.style.getPropertyValue('inline-size'),
      'a 1s span in a 10s trace occupies a tenth of the track, not all of it',
    ).to.equal('10%');
  });
});

// Pressing the active row fell to the plain press rule, mixed from the unselected surface, so the
// selected row looked deselected mid-click. The press now mixes from the active fill.
describe('lr-trace-tree active-row press', () => {
  it('mixes the pressed active row from --lr-trace-tree-row-active-bg', async () => {
    const el = (await fixture(
      html`<lr-trace-tree
        style="--lr-trace-tree-row-active-bg: rgb(200, 0, 0)"
        active-span-id="search"
        .spans=${SPANS}
      ></lr-trace-tree>`,
    )) as LyraTraceTree;
    await el.updateComplete;
    const active = el.shadowRoot!.querySelector<HTMLElement>('[part="row"][data-active]')!;
    const probe = document.createElement('span');
    probe.style.backgroundColor =
      'color-mix(in oklab, rgb(200, 0, 0), var(--lr-color-mix-partner) var(--lr-color-mix-active))';
    el.shadowRoot!.append(probe);
    const expected = getComputedStyle(probe).backgroundColor;
    probe.remove();
    try {
      await hoverUntilMatched(active, 'the active row never reported :hover');
      await sendMouse({ type: 'down' });
      await waitUntil(
        () => active.matches(':active') && getComputedStyle(active).backgroundColor === expected,
        'pressing the active row did not mix from its active fill',
      );
    } finally {
      await sendMouse({ type: 'up' });
      await resetMouse();
    }
  });
});

it('crawls the running stripe linearly and exposes its duration hook', async () => {
  const running: LyraSpan[] = [{ id: 't', name: 'search', kind: 'tool', startMs: 0, status: 'running' }];
  const el = (await fixture(html`<lr-trace-tree .spans=${running}></lr-trace-tree>`)) as LyraTraceTree;
  await el.updateComplete;
  const bar = el.shadowRoot!.querySelector<HTMLElement>('[data-id="t"] [part="bar"]')!;
  expect(getComputedStyle(bar).animationTimingFunction).to.equal('linear');
  expect(getComputedStyle(bar).animationDuration).to.equal('1.8s');
  el.style.setProperty('--lr-trace-tree-stripe-speed', '3s');
  expect(getComputedStyle(bar).animationDuration).to.equal('3s');
  expect(getComputedStyle(bar).animationTimingFunction).to.equal('linear');
});

describe('lr-trace-tree style-src CSP', () => {
  it('indents rows and places bars without inline style attribute writes (style-src CSP)', async () => {
    let el!: LyraTraceTree;
    const writes = await recordInlineStyleWrites(async () => {
      el = await fixture<LyraTraceTree>(html`<lr-trace-tree .spans=${SPANS.slice(0, 1)}></lr-trace-tree>`);
      await el.updateComplete;
      el.spans = SPANS;
      await el.updateComplete;
    });
    expect(writes).to.deep.equal([]);
    const rows = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="row"]')];
    expect(rows.map((row) => row.style.getPropertyValue('--_lr-trace-tree-depth')).slice(0, 2)).to.deep.equal(['0', '1']);
    const bar = el.shadowRoot!.querySelector<HTMLElement>('[part="bar"]')!;
    expect([bar.style.getPropertyValue('--_lr-trace-tree-bar-start'), bar.style.getPropertyValue('inline-size')]).to.deep.equal(['0%', '100%']);
  });
});

it('keeps legacy row clicks and toggles responsive after redundant undefined treeSource writes', async () => {
  const el = await fixture<LyraTraceTree>(html`<lr-trace-tree .spans=${SPANS}></lr-trace-tree>`);
  await el.updateComplete;
  el.treeSource = undefined;
  await el.updateComplete;

  const selected = oneEvent(el, 'lr-span-select');
  el.shadowRoot!.querySelector<HTMLElement>('[data-id="search"]')!.click();
  expect((await selected).detail).to.deep.equal({ spanId: 'search' });

  const toggled = oneEvent(el, 'lr-span-toggle');
  el.shadowRoot!.querySelector<HTMLButtonElement>('[data-id="root"] [part="toggle"]')!.click();
  expect((await toggled).detail).to.deep.equal({ spanId: 'root', expanded: false });
});

it('treats non-array hiddenKinds values as empty without throwing in legacy mode', async () => {
  const el = await fixture<LyraTraceTree>(html`<lr-trace-tree .spans=${SPANS}></lr-trace-tree>`);
  for (const invalid of [null, undefined, 'tool', { length: 1 }]) {
    (el as unknown as { hiddenKinds: unknown }).hiddenKinds = invalid;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="row"]').length).to.equal(SPANS.length);
  }
  el.hiddenKinds = ['tool'];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="row"]').length).to.equal(SPANS.length - 1);
  expect(el.shadowRoot!.querySelector('[data-id="search"]') === null).to.equal(true);
});

it('keeps the truncation limit note outside role="tree" and passes axe when truncated', async () => {
  const el = await fixture<LyraTraceTree>(html`<lr-trace-tree max-nodes="2" .spans=${SPANS}></lr-trace-tree>`);
  await el.updateComplete;
  const limit = el.shadowRoot!.querySelector<HTMLElement>('[part="limit"]');
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  expect(limit !== null).to.equal(true);
  expect(limit!.getAttribute('role')).to.equal('note');
  expect(base.contains(limit)).to.equal(false);
  await expect(el).to.be.accessible({ ignoredRules: ['label-content-name-mismatch'] });
});

it('restores focus to the surviving tabbable row when the focused row is removed via spans or hiddenKinds', async () => {
  const el = await fixture<LyraTraceTree>(html`<lr-trace-tree .spans=${SPANS}></lr-trace-tree>`);
  const row = (id: string) => el.shadowRoot!.querySelector<HTMLElement>(`[data-id="${id}"]`)!;

  await focusByKeyboard(row('search'));
  expect(el.shadowRoot!.activeElement?.getAttribute('data-id')).to.equal('search');
  el.spans = SPANS.filter((span) => span.id !== 'search');
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement?.getAttribute('data-id')).to.equal('root');

  await focusByKeyboard(row('llm'));
  expect(el.shadowRoot!.activeElement?.getAttribute('data-id')).to.equal('llm');
  el.hiddenKinds = ['llm'];
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement?.getAttribute('data-id')).to.equal('root');
});

it('ignores repeated Enter and Space activations while still preventing default scrolling on repeated Space', async () => {
  const el = await fixture<LyraTraceTree>(html`<lr-trace-tree .spans=${SPANS}></lr-trace-tree>`);
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  const selected: string[] = [];
  el.addEventListener('lr-span-select', (event) => selected.push(event.detail.spanId));

  const repeatedEnter = new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true, composed: true, cancelable: true });
  base.dispatchEvent(repeatedEnter);
  expect(repeatedEnter.defaultPrevented).to.equal(true);
  expect(selected).to.deep.equal([]);

  const repeatedSpace = new KeyboardEvent('keydown', { key: ' ', repeat: true, bubbles: true, composed: true, cancelable: true });
  base.dispatchEvent(repeatedSpace);
  expect(repeatedSpace.defaultPrevented).to.equal(true);
  expect(selected).to.deep.equal([]);

  const freshEnter = new KeyboardEvent('keydown', { key: 'Enter', repeat: false, bubbles: true, composed: true, cancelable: true });
  base.dispatchEvent(freshEnter);
  expect(selected).to.deep.equal(['root']);
});

it('skips stale async focusRow callbacks after disconnect or superseded navigation before updateComplete', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div>
      <button type="button" id="outside">Outside</button>
      <lr-trace-tree .spans=${SPANS}></lr-trace-tree>
    </div>
  `);
  const outside = wrapper.querySelector<HTMLButtonElement>('#outside')!;
  const el = wrapper.querySelector<LyraTraceTree>('lr-trace-tree')!;
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  await focusByKeyboard(el.shadowRoot!.querySelector<HTMLElement>('[data-id="root"]')!);

  base.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true }));
  base.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true }));
  await el.updateComplete;
  await Promise.resolve();
  expect(el.shadowRoot!.activeElement?.getAttribute('data-id')).to.equal('llm');

  base.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, composed: true }));
  el.remove();
  outside.focus();
  wrapper.append(el);
  await el.updateComplete;
  await Promise.resolve();
  expect(document.activeElement === outside).to.equal(true);
});

it('sets data-active and aria-current declaratively on newly scrolled provider rows while row 0 stays pinned', async () => {
  const total = 100;
  let projects = 0;
  const makeRow = (index: number): LyraHierarchyRow<LyraSpan> => {
    const key = `span-${index}`;
    return {
      key,
      value: { id: key, name: `Span ${index}`, kind: 'tool', status: 'success', startMs: index * 10, endMs: index * 10 + 5 },
      parentKey: null,
      level: 1,
      position: index + 1,
      setSize: total,
      childCount: 0,
      expanded: false,
      selected: false,
    };
  };
  const source: TraceTreeSource = {
    revision: 1,
    async project() {
      projects += 1;
      return {
        state: String(projects),
        total,
        summary: { startMs: 0, endMs: 1000 },
        rows: {
          count: total,
          keyAt: (index: number) => `span-${index}`,
          indexOfKey: (key: string | number) => (/^span-\d+$/.test(String(key)) ? Number(String(key).slice(5)) : -1),
          itemAt: (index: number) => makeRow(index),
        },
      };
    },
  };
  const el = await fixture<LyraTraceTree>(
    html`<lr-trace-tree active-span-id="span-30" .treeSource=${source}></lr-trace-tree>`,
  );
  await waitUntil(
    () => projects >= 2
      && el.shadowRoot!.querySelector('[role="tree"]')?.getAttribute('aria-busy') === 'false'
      && el.shadowRoot!.querySelector('[data-source-key="span-0"]') !== null,
    'initial provider window mounts and reveal settles',
  );
  const firstRow = el.shadowRoot!.querySelector<HTMLElement>('[part="source-row"][data-source-key="span-0"]')!;
  await focusByKeyboard(firstRow);
  expect(firstRow.getAttribute('aria-current')).to.equal('false');
  expect(firstRow.hasAttribute('data-active')).to.equal(false);
  expect(el.shadowRoot!.querySelector('[data-source-key="span-30"]') === null).to.equal(true);

  const list = el.shadowRoot!.querySelector<
    HTMLElement & { scrollToIndex(index: number, options?: { align?: 'start' | 'end' | 'auto'; behavior?: ScrollBehavior }): void }
  >('lr-virtual-list')!;
  list.scrollToIndex(30, { align: 'start', behavior: 'instant' });
  await waitUntil(
    () => el.shadowRoot!.querySelector('[data-source-key="span-29"]') !== null
      && el.shadowRoot!.querySelector('[data-source-key="span-30"]') !== null
      && el.shadowRoot!.querySelector('[data-source-key="span-31"]') !== null,
    'scrolled provider rows around span-30 mount',
  );

  expect(el.shadowRoot!.querySelector('[data-source-key="span-0"]') !== null, 'focused row 0 stays pinned').to.equal(true);
  const activeRow = el.shadowRoot!.querySelector<HTMLElement>('[part="source-row"][data-source-key="span-30"]')!;
  const prevRow = el.shadowRoot!.querySelector<HTMLElement>('[part="source-row"][data-source-key="span-29"]')!;
  const nextRow = el.shadowRoot!.querySelector<HTMLElement>('[part="source-row"][data-source-key="span-31"]')!;
  expect(activeRow.hasAttribute('data-active')).to.equal(true);
  expect(activeRow.getAttribute('aria-current')).to.equal('true');
  expect(prevRow.hasAttribute('data-active')).to.equal(false);
  expect(prevRow.getAttribute('aria-current')).to.equal('false');
  expect(nextRow.hasAttribute('data-active')).to.equal(false);
  expect(nextRow.getAttribute('aria-current')).to.equal('false');

  el.activeSpanId = 'span-31';
  await el.updateComplete;
  await waitUntil(
    () => el.shadowRoot!.querySelector('[data-source-key="span-31"]')?.getAttribute('aria-current') === 'true'
      && el.shadowRoot!.querySelector('[role="tree"]')?.getAttribute('aria-busy') === 'false',
    'updating activeSpanId repaints mounted provider rows declaratively',
  );
  expect(el.shadowRoot!.querySelector('[data-source-key="span-31"]')!.hasAttribute('data-active')).to.equal(true);
  expect(el.shadowRoot!.querySelector('[data-source-key="span-30"]')!.getAttribute('aria-current')).to.equal('false');
  expect(el.shadowRoot!.querySelector('[data-source-key="span-30"]')!.hasAttribute('data-active')).to.equal(false);
});

it('mixes hovered and pressed active provider rows from --lr-trace-tree-row-active-bg even when row hover and press tokens are set', async () => {
  const spans: LyraSpan[] = [
    { id: 'active', name: 'Active span', kind: 'tool', status: 'success', startMs: 0, endMs: 50 },
    { id: 'plain', name: 'Plain span', kind: 'tool', status: 'success', startMs: 50, endMs: 100 },
  ];
  const rows: LyraHierarchyRow<LyraSpan>[] = spans.map((value, index) => ({
    key: value.id,
    value,
    parentKey: null,
    level: 1,
    position: index + 1,
    setSize: spans.length,
    childCount: 0,
    expanded: false,
    selected: false,
  }));
  const source: TraceTreeSource = {
    revision: 1,
    async project() {
      return {
        state: 'active-provider-hover',
        total: rows.length,
        summary: { startMs: 0, endMs: 100 },
        rows: {
          count: rows.length,
          keyAt: (index: number) => rows[index]!.key,
          itemAt: (index: number) => rows[index]!,
          indexOfKey: (key: string | number) => rows.findIndex((entry) => entry.key === key),
        },
      };
    },
  };
  const el = await fixture<LyraTraceTree>(html`
    <lr-trace-tree
      active-span-id="active"
      style="
        --lr-trace-tree-row-active-bg: rgb(200, 0, 0);
        --lr-trace-tree-row-hover-bg: rgb(0, 200, 0);
        --lr-trace-tree-row-pressed-bg: rgb(0, 0, 200);
      "
      .treeSource=${source}
    ></lr-trace-tree>
  `);
  await waitUntil(
    () => el.shadowRoot!.querySelector('[part~="source-row"][data-source-key="active"][data-active]') !== null,
    'active provider row renders',
  );
  const active = el.shadowRoot!.querySelector<HTMLElement>('[part~="source-row"][data-source-key="active"]')!;
  const probeBg = (value: string): string => {
    const probe = document.createElement('span');
    probe.style.backgroundColor = value;
    el.shadowRoot!.append(probe);
    const resolved = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return resolved;
  };
  const expectedHover = probeBg('color-mix(in oklab, rgb(200, 0, 0), var(--lr-color-mix-partner) var(--lr-color-mix-hover))');
  const expectedPress = probeBg('color-mix(in oklab, rgb(200, 0, 0), var(--lr-color-mix-partner) var(--lr-color-mix-active))');
  try {
    await hoverUntilMatched(active, 'active provider row never matched :hover');
    await waitUntil(
      () => getComputedStyle(active).backgroundColor === expectedHover,
      'hovered active provider row did not mix from --lr-trace-tree-row-active-bg',
    );
    await sendMouse({ type: 'down' });
    await waitUntil(
      () => active.matches(':active') && getComputedStyle(active).backgroundColor === expectedPress,
      'pressed active provider row did not mix from --lr-trace-tree-row-active-bg',
    );
  } finally {
    await sendMouse({ type: 'up' });
    await resetMouse();
  }
});
