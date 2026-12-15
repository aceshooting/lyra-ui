import { expectLabelInName, reviewComponentLabels } from '../../../../test/reviewed-labels.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-trace-tree.js';
import type { LyraTraceTree, TraceTreeSource } from '../../lr-trace-tree.js';
import type { LyraHierarchyRow } from '../../../data-sources.js';
import { recordInlineStyleWrites } from '../../../../test/inline-style-writes.js';
import { MAX_RENDERED_LYRA_SPANS, normalizeLyraSpans, type LyraSpan } from './span.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';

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

const motionMatchMedia = (matches: boolean): typeof window.matchMedia =>
  ((query: string) =>
    ({
      matches,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => true,
    }) satisfies MediaQueryList);

// One root-level row per status tone, so every active-row color rule has something to apply to.
const STATUS_SPANS: LyraSpan[] = [
  {
    id: 'ok',
    name: 'ok_span',
    kind: 'tool',
    startMs: 0,
    endMs: 100,
    status: 'success',
    detail: 'finished cleanly',
    tokensIn: 12,
    tokensOut: 340,
    costText: '$0.0021',
  },
  { id: 'ok2', name: 'ok_span_2', kind: 'tool', startMs: 100, endMs: 200, status: 'success', detail: 'also fine' },
  { id: 'bad', name: 'bad_span', kind: 'tool', startMs: 200, endMs: 300, status: 'error', detail: 'threw' },
  { id: 'nope', name: 'denied_span', kind: 'tool', startMs: 300, endMs: 400, status: 'denied', detail: 'blocked' },
  { id: 'run', name: 'running_span', kind: 'llm', startMs: 400, status: 'running', detail: 'streaming' },
  { id: 'wait', name: 'pending_span', kind: 'other', startMs: 500, status: 'pending', detail: 'queued' },
];

/** Resolve a color expression against the component's own token scope, as rendered. */
const probeColor = (el: LyraTraceTree, value: string): string => {
  const probe = document.createElement('span');
  probe.style.color = value;
  el.shadowRoot!.appendChild(probe);
  const resolved = getComputedStyle(probe).color;
  probe.remove();
  return resolved;
};

const partColor = (el: LyraTraceTree, id: string, part: string): string =>
  getComputedStyle(el.shadowRoot!.querySelector(`[data-id="${id}"] [part="${part}"]`) as HTMLElement).color;

/**
 * 8-bit RGB channels of a computed color. Chromium serializes a `color-mix(in srgb, ...)` result as
 * `color(srgb r g b)` with 0..1 floats and a plain token as `rgb(r, g, b)` with 0..255 integers, so
 * the two have to be normalized before they can be compared numerically.
 */
const channels = (color: string): [number, number, number] => {
  const nums = (color.match(/[\d.]+/g) ?? []).map(Number).slice(0, 3);
  const normalized = color.startsWith('color(') ? nums.map((n) => Math.round(n * 255)) : nums;
  const [red, green, blue] = normalized;
  if (red === undefined || green === undefined || blue === undefined) {
    throw new Error(`Expected three color channels in ${color}.`);
  }
  return [red, green, blue];
};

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
describe('lr-trace-tree', () => {
  describe('span projection foreign-data failures', () => {
    const span = (id: string, endMs = 10) => ({
      id,
      name: id,
      kind: 'tool',
      status: 'success',
      startMs: 0,
      endMs,
    });

    it('omits a revoked row without losing valid neighboring spans', () => {
      const revoked = Proxy.revocable(span('revoked', 100), {});
      revoked.revoke();
      const result = normalizeLyraSpans([span('first'), revoked.proxy, span('last', 20)]);

      expect(result.spans.map(value => value.id)).to.deep.equal(['first', 'last']);
      expect([...result.byId.keys()]).to.deep.equal(['first', 'last']);
      expect(result.byId.has('revoked')).to.equal(false);
      expect(result.extentEndMs).to.equal(20);
      expect(result.truncated).to.equal(false);
    });

    it('discards partially iterated input and admits a later complete snapshot', () => {
      const values = [span('first'), span('last', 20)];
      Object.defineProperty(values, Symbol.iterator, {
        configurable: true,
        value: function* () {
          yield values[0];
          throw new Error('The provider stopped yielding spans');
        },
      });

      const interrupted = normalizeLyraSpans(values);
      expect(interrupted.spans.length).to.equal(0);
      expect(interrupted.byId.size).to.equal(0);
      expect(interrupted.extentEndMs).to.equal(0);
      expect(interrupted.truncated).to.equal(false);

      Reflect.deleteProperty(values, Symbol.iterator);
      const recovered = normalizeLyraSpans(values);
      expect(recovered.spans.map(value => value.id)).to.deep.equal(['first', 'last']);
      expect([...recovered.byId.keys()]).to.deep.equal(['first', 'last']);
      expect(recovered.extentEndMs).to.equal(20);
    });

    it('fails closed when input immutability cannot be inspected and recovers on retry', () => {
      let unavailable = true;
      const values = new Proxy([span('available', 20)], {
        isExtensible(target) {
          if (unavailable) throw new Error('The provider cannot expose its object state');
          return Reflect.isExtensible(target);
        },
      });

      const rejected = normalizeLyraSpans(values);
      expect(rejected.spans.length).to.equal(0);
      expect(rejected.byId.size).to.equal(0);
      expect(rejected.extentEndMs).to.equal(0);
      expect(rejected.truncated).to.equal(false);

      unavailable = false;
      const recovered = normalizeLyraSpans(values);
      expect(recovered.spans.map(value => value.id)).to.deep.equal(['available']);
      expect([...recovered.byId.keys()]).to.deep.equal(['available']);
      expect(recovered.extentEndMs).to.equal(20);
    });
  });

  it('projects admitted span fields once from own data descriptors without invoking accessors', () => {
    let unsafeReads = 0;
    const accessorBacked = Object.create(null) as LyraSpan;
    Object.defineProperties(accessorBacked, {
      id: {
        configurable: true,
        enumerable: true,
        get: () => {
          unsafeReads += 1;
          throw new Error('trace projection must not invoke source accessors');
        },
      },
      startMs: { configurable: true, enumerable: true, value: 0 },
    });
    const source: LyraSpan = {
      id: 'safe',
      parentId: 'parent',
      name: 'Safe span',
      kind: 'tool',
      startMs: 12,
      endMs: 24,
      status: 'success',
      tokensIn: 4,
      tokensOut: 8,
      costText: '$0.01',
      detail: 'Projected once',
    };
    const reads = new Map<string, number>();
    const originalGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
    Object.getOwnPropertyDescriptor = ((target: object, key: PropertyKey) => {
      if (target === source && typeof key === 'string') {
        reads.set(key, (reads.get(key) ?? 0) + 1);
      }
      return originalGetOwnPropertyDescriptor.call(Object, target, key);
    }) as typeof Object.getOwnPropertyDescriptor;
    try {
      const projection = normalizeLyraSpans([accessorBacked, source]);
      expect(unsafeReads).to.equal(0);
      expect(projection.spans.map((span) => span.id)).to.deep.equal(['safe']);
      expect(projection.spans[0]).to.deep.equal(source);
    } finally {
      Object.getOwnPropertyDescriptor = originalGetOwnPropertyDescriptor;
    }
    for (const field of [
      'id',
      'parentId',
      'name',
      'kind',
      'startMs',
      'endMs',
      'status',
      'tokensIn',
      'tokensOut',
      'costText',
      'detail',
    ]) {
      expect(reads.get(field), field).to.equal(1);
    }
  });

  it('inherits the host font into its native toggle and one-em glyph', async () => {
    const el = await fixture<LyraTraceTree>(html`
      <lr-trace-tree style="font: 20px/1 monospace" .spans=${SPANS}></lr-trace-tree>
    `);
    const toggle = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="toggle"]')!;
    const glyph = toggle.querySelector<SVGElement>('svg')!;
    expect(getComputedStyle(toggle).fontSize).to.equal('20px');
    expect(getComputedStyle(toggle).fontFamily).to.include('monospace');
    expect(getComputedStyle(glyph).width).to.equal('20px');
    expect(getComputedStyle(glyph).height).to.equal('20px');
  });

  it('never scrolls vertically -- overflow-x:auto alone lets the y axis compute to auto too, which can show a phantom scrollbar', async () => {
    const el = (await fixture(html`<lr-trace-tree .spans=${SPANS}></lr-trace-tree>`)) as LyraTraceTree;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(getComputedStyle(base).overflowY).to.equal('hidden');
  });

  it('renders spans as a flattened tree with computed aria-level/posinset/setsize', async () => {
    const el = (await fixture(html`<lr-trace-tree .spans=${SPANS}></lr-trace-tree>`)) as LyraTraceTree;
    await el.updateComplete;
    const rows = el.shadowRoot!.querySelectorAll('[part="row"]');
    expect(rows.length).to.equal(3);
    const root = el.shadowRoot!.querySelector('[data-id="root"]') as HTMLElement;
    expect(root.getAttribute('aria-level')).to.equal('1');
    expect(root.getAttribute('aria-posinset')).to.equal('1');
    expect(root.getAttribute('aria-setsize')).to.equal('1');
    const search = el.shadowRoot!.querySelector('[data-id="search"]') as HTMLElement;
    expect(search.getAttribute('aria-level')).to.equal('2');
    expect(search.getAttribute('aria-posinset')).to.equal('1');
    expect(search.getAttribute('aria-setsize')).to.equal('2');
  });

  it('refreshes the hierarchy only when a new span array is assigned', async () => {
    const spans: LyraSpan[] = [{ id: 'root', name: 'Before', kind: 'agent', startMs: 0, status: 'running' }];
    const el = await fixture<LyraTraceTree>(html`<lr-trace-tree .spans=${spans}></lr-trace-tree>`);
    expect(el.shadowRoot!.querySelector('[part="name"]')?.textContent).to.equal('Before');
    spans[0]!.name = 'After';
    el.spans = spans;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="name"]')?.textContent).to.equal('Before');
    el.spans = [...spans];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="name"]')?.textContent).to.equal('After');
  });

  it('keeps an absent provider status pending while an explicit foreign status is unknown', () => {
    const projection = normalizeLyraSpans([
      { id: 'missing', name: 'Missing', kind: 'tool', startMs: 0 },
      { id: 'foreign', name: 'Foreign', kind: 'tool', startMs: 1, status: 'provider-specific' },
    ]);
    expect(projection.spans.map((span) => span.status)).to.deep.equal(['pending', 'unknown']);
  });

  it('treats a span with an unresolvable parentId as a root instead of dropping it', async () => {
    const orphan: LyraSpan[] = [{ id: 'x', parentId: 'missing', name: 'orphan', kind: 'other', startMs: 0, status: 'pending' }];
    const el = (await fixture(html`<lr-trace-tree .spans=${orphan}></lr-trace-tree>`)) as LyraTraceTree;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="row"]').length).to.equal(1);
  });

  it('emits lr-span-toggle and hides children when a parent row is collapsed', async () => {
    const el = (await fixture(html`<lr-trace-tree .spans=${SPANS}></lr-trace-tree>`)) as LyraTraceTree;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="row"]').length).to.equal(3);
    const toggle = el.shadowRoot!.querySelector('[data-id="root"] [part="toggle"]') as HTMLElement;
    setTimeout(() => toggle.click());
    const ev = await oneEvent(el, 'lr-span-toggle');
    expect(ev.detail).to.deep.equal({ spanId: 'root', expanded: false });
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="row"]').length).to.equal(1);
  });

  it('emits lr-span-select on row click and on Enter', async () => {
    const el = (await fixture(html`<lr-trace-tree .spans=${SPANS}></lr-trace-tree>`)) as LyraTraceTree;
    await el.updateComplete;
    const row = el.shadowRoot!.querySelector('[data-id="search"]') as HTMLElement;
    setTimeout(() => row.click());
    const ev = await oneEvent(el, 'lr-span-select');
    expect(ev.detail).to.deep.equal({ spanId: 'search' });
  });

  it('moves roving tabindex with ArrowDown/ArrowUp', async () => {
    const el = (await fixture(html`<lr-trace-tree .spans=${SPANS}></lr-trace-tree>`)) as LyraTraceTree;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const root = el.shadowRoot!.querySelector('[data-id="root"]') as HTMLElement;
    expect(root.getAttribute('tabindex')).to.equal('0');
    base.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true }));
    await el.updateComplete;
    const search = el.shadowRoot!.querySelector('[data-id="search"]') as HTMLElement;
    expect(search.getAttribute('tabindex')).to.equal('0');
    expect(root.getAttribute('tabindex')).to.equal('-1');
  });

  it('marks the row matching activeSpanId with aria-current and data-active', async () => {
    const el = (await fixture(
      html`<lr-trace-tree .spans=${SPANS} active-span-id="llm"></lr-trace-tree>`,
    )) as LyraTraceTree;
    await el.updateComplete;
    const llmRow = el.shadowRoot!.querySelector('[data-id="llm"]') as HTMLElement;
    expect(llmRow.getAttribute('aria-current')).to.equal('true');
    expect(llmRow.hasAttribute('data-active')).to.be.true;
    expect(el.shadowRoot!.querySelector('[data-id="root"]')!.getAttribute('aria-current')).to.equal('false');
  });

  it('uses adopted owner motion/CSS realms and falls back to an exact id scan without owner CSS.escape', async () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const ownerDocument = frame.contentDocument!;
    const ownerWindow = frame.contentWindow!;
    const originalTopMatchMedia = window.matchMedia;
    const originalOwnerMatchMedia = ownerWindow.matchMedia;
    const originalTopEscape = window.CSS.escape;
    const originalOwnerEscape = ownerWindow.CSS.escape;
    const specialId = 'trace\" ] owner';
    const childSpecialId = 'trace child\" ] owner';
    const el = document.createElement('lr-trace-tree') as LyraTraceTree;
    try {
      window.matchMedia = motionMatchMedia(false);
      ownerWindow.matchMedia = motionMatchMedia(true);
      window.CSS.escape = () => {
        throw new Error('ambient CSS.escape must not be used');
      };
      el.spans = [
        { ...SPANS[0]!, id: specialId },
        { ...SPANS[1]!, id: childSpecialId, parentId: specialId },
      ];
      document.body.append(el);
      await el.updateComplete;
      ownerDocument.body.append(ownerDocument.adoptNode(el));
      await el.updateComplete;

      let behavior: ScrollBehavior | undefined;
      const row = el.shadowRoot!.querySelector('[part="row"]') as HTMLElement;
      row.scrollIntoView = ((options?: ScrollIntoViewOptions) => {
        behavior = options?.behavior;
      }) as typeof row.scrollIntoView;
      el.activeSpanId = specialId;
      await el.updateComplete;
      expect(behavior).to.equal('instant');

      const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
      base.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, composed: true }));
      await el.updateComplete;
      expect((el.shadowRoot!.activeElement as HTMLElement | null)?.dataset['id']).to.equal(childSpecialId);

      base.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, composed: true }));
      await el.updateComplete;
      expect((el.shadowRoot!.activeElement as HTMLElement | null)?.dataset['id']).to.equal(specialId);

      base.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, composed: true }));
      await el.updateComplete;
      expect((el.shadowRoot!.activeElement as HTMLElement | null)?.dataset['id']).to.equal(specialId);
      expect(el.shadowRoot!.querySelectorAll('[part="row"]').length).to.equal(1);

      await el.expandAll();
      base.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, composed: true }));
      await el.updateComplete;
      expect((el.shadowRoot!.activeElement as HTMLElement | null)?.dataset['id']).to.equal(childSpecialId);
      el.collapseAll();
      await el.updateComplete;
      expect((el.shadowRoot!.activeElement as HTMLElement | null)?.dataset['id']).to.equal(specialId);

      el.activeSpanId = '';
      await el.updateComplete;
      (ownerWindow.CSS as unknown as { escape?: typeof CSS.escape }).escape = undefined;
      behavior = undefined;
      el.activeSpanId = specialId;
      await el.updateComplete;
      expect(behavior).to.equal('instant');
    } finally {
      el.remove();
      window.matchMedia = originalTopMatchMedia;
      ownerWindow.matchMedia = originalOwnerMatchMedia;
      window.CSS.escape = originalTopEscape;
      ownerWindow.CSS.escape = originalOwnerEscape;
      frame.remove();
    }
  });

  it('includes visible token and cost metadata in each explicit row name', async () => {
    const el = (await fixture(
      html`<lr-trace-tree .spans=${SPANS} with-tokens with-cost></lr-trace-tree>`,
    )) as LyraTraceTree;
    const label = el.shadowRoot!.querySelector('[data-id="search"]')!.getAttribute('aria-label')!;
    expect(label).to.include('Tokens in: 12');
    expect(label).to.include('Tokens out: 340');
    expect(label).to.include('Cost: $0.0021');
  });

  it('includes visible detail in the row name and synchronizes it after a spans update', async () => {
    const el = (await fixture(
      html`<lr-trace-tree .spans=${SPANS}></lr-trace-tree>`,
    )) as LyraTraceTree;
    const row = el.shadowRoot!.querySelector('[data-id="search"]')!;
    expect(row.getAttribute('aria-label')).to.include('Searching flights');

    el.spans = SPANS.map((span) =>
      span.id === 'search' ? { ...span, detail: 'Comparing fares' } : span,
    );
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[data-id="search"]')!.getAttribute('aria-label')).to.include(
      'Comparing fares',
    );
  });

  it('omits negative and non-finite token metrics from the DOM and accessible name', async () => {
    const invalid: LyraSpan[] = [
      {
        id: 'invalid',
        name: 'Invalid metrics',
        kind: 'llm',
        status: 'success',
        startMs: 0,
        endMs: 1,
        tokensIn: -1,
        tokensOut: Number.POSITIVE_INFINITY,
      },
    ];
    const el = (await fixture(
      html`<lr-trace-tree .spans=${invalid} with-tokens></lr-trace-tree>`,
    )) as LyraTraceTree;
    const row = el.shadowRoot!.querySelector('[data-id="invalid"]')!;
    expect(row.querySelector('[part="tokens-in"]')!.textContent).to.equal('');
    expect(row.querySelector('[part="tokens-out"]')!.textContent).to.equal('');
    expect(row.getAttribute('aria-label') ?? '').not.to.include('-1');
    expect(row.getAttribute('aria-label') ?? '').not.to.include('∞');
  });

  it('formats duration numbers with the effective locale', async () => {
    const el = (await fixture(
      html`<lr-trace-tree
        lang="de-DE"
        .spans=${[{ id: 'one', name: 'One', kind: 'agent', status: 'success', startMs: 0, endMs: 1500 }]}
      ></lr-trace-tree>`,
    )) as LyraTraceTree;
    expect(el.shadowRoot!.querySelector('[part="duration"]')!.textContent).to.equal('1,5s');
  });

  it('moves actual focus to the surviving ancestor before collapse removes a focused child', async () => {
    const el = (await fixture(html`<lr-trace-tree .spans=${SPANS}></lr-trace-tree>`)) as LyraTraceTree;
    const child = el.shadowRoot!.querySelector('[data-id="search"]') as HTMLElement;
    child.focus();
    (el.shadowRoot!.querySelector('[data-id="root"] [part="toggle"]') as HTMLButtonElement).click();
    await el.updateComplete;
    expect((el.shadowRoot!.activeElement) === (el.shadowRoot!.querySelector('[data-id="root"]'))).to.equal(true);
  });

  it('moves the roving cursor to the visible ancestor when the controlled active span is collapsed', async () => {
    const el = await fixture<LyraTraceTree>(html`
      <lr-trace-tree .spans=${SPANS} active-span-id="search"></lr-trace-tree>
    `);
    expect(el.shadowRoot!.querySelector('[data-id="search"]')?.getAttribute('tabindex')).to.equal('0');

    (el.shadowRoot!.querySelector('[data-id="root"] [part="toggle"]') as HTMLButtonElement).click();
    await el.updateComplete;

    expect(el.shadowRoot!.querySelectorAll('[part="row"]')).to.have.lengthOf(1);
    expect(el.shadowRoot!.querySelector('[data-id="root"]')?.getAttribute('tabindex')).to.equal('0');
  });

  it('announces when a later controlled update first crosses the span projection limit', async () => {
    const el = await fixture<LyraTraceTree>(html`
      <lr-trace-tree
        .spans=${SPANS.slice(0, 1)}
        .strings=${{ spanProjectionLimit: 'Limited to {count} spans' }}
      ></lr-trace-tree>
    `);
    el.spans = Array.from({ length: 501 }, (_, index) => ({
      id: `span-${index}`,
      name: `Span ${index}`,
      kind: 'tool' as const,
      status: 'success' as const,
      startMs: index,
    }));
    await el.updateComplete;

    const sink = document.querySelector<HTMLElement>(
      `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`,
    );
    expect(sink?.lastElementChild?.textContent).to.equal('Limited to 500 spans');
  });

  it('formats the projection-limit count in the effective numbering system', async () => {
    const el = await fixture<LyraTraceTree>(html`
      <lr-trace-tree
        lang="ar-EG"
        .spans=${Array.from({ length: 501 }, (_, index) => ({
          id: `span-${index}`,
          name: `Span ${index}`,
          kind: 'tool' as const,
          status: 'success' as const,
          startMs: index,
          endMs: index + 1,
        }))}
        .strings=${{ spanProjectionLimit: 'Limited to {count} spans' }}
      ></lr-trace-tree>
    `);
    const formatted = new Intl.NumberFormat('ar-EG').format(500);
    expect(el.shadowRoot!.querySelector('[part="limit"]')!.textContent).to.equal(`Limited to ${formatted} spans`);
  });

  it('normalizes duplicate/cyclic/non-finite data and bounds deep rendering', async () => {
    const deep = Array.from({ length: 2_000 }, (_, index) => ({
      id: `deep-${index}`,
      parentId: index === 0 ? undefined : `deep-${index - 1}`,
      name: `Deep ${index}`,
      kind: 'agent' as const,
      status: 'success' as const,
      startMs: index,
      endMs: index + 1,
    }));
    deep.push({ ...deep[0]!, name: 'duplicate' });
    deep.push({ ...deep[0]!, id: 'invalid', startMs: Number.NaN });
    const container = document.createElement('div');
    container.style.inlineSize = '320px';
    const el = (await fixture(html`
      <lr-trace-tree
        style="--lr-trace-tree-max-indent: 37px"
        .spans=${deep}
        .strings=${{ spanProjectionLimit: 'Showing at most {count} spans' }}
      ></lr-trace-tree>
    `, { parentNode: container })) as LyraTraceTree;
    const rows = el.shadowRoot!.querySelectorAll('[part="row"]');
    expect(rows.length).to.be.at.most(500);
    expect(el.shadowRoot!.querySelectorAll('[data-id="deep-0"]')).to.have.lengthOf(1);
    expect((el.shadowRoot!.querySelector('[data-id="invalid"]')) == null).to.be.true;
    expect(el.shadowRoot!.querySelector('[part="limit"]')!.textContent).to.equal('Showing at most 500 spans');
    const deepestName = rows[rows.length - 1]!.querySelector<HTMLElement>('[part="name"]')!;
    expect(getComputedStyle(deepestName).paddingInlineStart).to.equal('37px');
    expect(el.getBoundingClientRect().width).to.be.at.most(320);

    el.spans = [
      { id: 'a', parentId: 'b', name: 'A', kind: 'agent', status: 'success', startMs: 0 },
      { id: 'b', parentId: 'a', name: 'B', kind: 'agent', status: 'success', startMs: 1 },
    ];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="row"]')).to.have.lengthOf(2);
  });

  it('reserves an active span and its ancestor path beyond the 500-row projection boundary', async () => {
    const fillers: LyraSpan[] = Array.from({ length: 500 }, (_, index) => ({
      id: `filler-${index}`,
      name: `Filler ${index}`,
      kind: 'tool',
      status: 'success',
      startMs: index,
      endMs: index + 1,
    }));
    const el = await fixture<LyraTraceTree>(html`
      <lr-trace-tree
        .spans=${[
          ...fillers,
          { id: 'reserved-parent', name: 'Reserved parent', kind: 'agent', status: 'success', startMs: 501 },
          {
            id: 'reserved-active',
            parentId: 'reserved-parent',
            name: 'Reserved active',
            kind: 'tool',
            status: 'running',
            startMs: 502,
          },
        ]}
        .activeSpanId=${'reserved-active'}
      ></lr-trace-tree>
    `);

    const rows = el.shadowRoot!.querySelectorAll('[part="row"]');
    const parent = el.shadowRoot!.querySelector<HTMLElement>('[data-id="reserved-parent"]');
    const active = el.shadowRoot!.querySelector<HTMLElement>('[data-id="reserved-active"]');
    expect(rows.length).to.equal(500);
    expect(parent !== null).to.equal(true);
    expect(active?.getAttribute('aria-current')).to.equal('true');
    expect(active?.getAttribute('aria-level')).to.equal('2');
    expect(parent?.getAttribute('aria-expanded')).to.equal('true');
  });

  it('normalizes foreign runtime enum values before rendering or announcing a span update', async () => {
    const el = (await fixture(html`<lr-trace-tree .spans=${SPANS}></lr-trace-tree>`)) as LyraTraceTree;
    const live = el.shadowRoot!.querySelector('lr-live-region')!;
    live.throttleMs = 0;
    await live.updateComplete;

    // TypeScript's closed LyraSpan unions protect typed callers, but provider SDK enums and plain
    // JSON can still assign a foreign numeric value directly at runtime.
    el.spans = SPANS.map((span) =>
      span.id === 'llm'
        ? ({ ...span, kind: 99, status: 42 } as unknown as LyraSpan)
        : span,
    );
    await el.updateComplete;
    await waitUntil(() => live.shadowRoot!.querySelector('[part="region"]')!.textContent!.includes('Unknown'), 'live region announced');

    const row = el.shadowRoot!.querySelector('[data-id="llm"]') as HTMLElement;
    expect(row.querySelector('[part="icon"] svg') !== null).to.equal(true);
    expect(row.querySelector('[part="status-text"]')!.getAttribute('data-status')).to.equal('unknown');
    expect(row.querySelector('[part="status-text"]')!.textContent).to.equal('Unknown');
    expect(row.getAttribute('aria-label')).to.include('Other');
    expect(live.shadowRoot!.querySelector('[part="region"]')!.textContent).to.include('Unknown');
  });

  it('shows and announces an incomplete span as Incomplete, not Pending', async () => {
    const running: LyraSpan[] = [{ id: 't', name: 'search', kind: 'tool', startMs: 0, endMs: 40, status: 'running' }];
    const el = (await fixture(html`<lr-trace-tree .spans=${running}></lr-trace-tree>`)) as LyraTraceTree;
    const live = el.shadowRoot!.querySelector('lr-live-region')!;
    live.throttleMs = 0;
    await live.updateComplete;
    el.spans = [{ ...running[0]!, status: 'incomplete' }];
    await el.updateComplete;
    await waitUntil(() => live.shadowRoot!.querySelector('[part="region"]')!.textContent!.includes('Incomplete'), 'live region announced');
    const row = el.shadowRoot!.querySelector('[data-id="t"]') as HTMLElement;
    const text = row.querySelector('[part="status-text"]') as HTMLElement;
    expect(text.getAttribute('data-status')).to.equal('incomplete');
    expect(text.textContent).to.equal('Incomplete');
    expect(row.getAttribute('aria-label')).to.include('Incomplete');
    expect(live.shadowRoot!.querySelector('[part="region"]')!.textContent).to.include('Incomplete');
    const bar = row.querySelector('[part="bar"]') as HTMLElement;
    expect(bar.getAttribute('data-status')).to.equal('incomplete');
    expect(getComputedStyle(bar).backgroundColor).to.equal(
      getComputedStyle(text).color,
    );
    el.strings = { statusIncomplete: 'Inachevé' };
    await el.updateComplete;
    expect(text.textContent).to.equal('Inachevé');
    expect(row.getAttribute('aria-label')).to.include('Inachevé');
  });

  it('reveals and scrolls a controlled active row when data arrives under a collapsed ancestor', async () => {
    const el = (await fixture(html`<lr-trace-tree .spans=${SPANS}></lr-trace-tree>`)) as LyraTraceTree;
    (el.shadowRoot!.querySelector('[data-id="root"] [part="toggle"]') as HTMLButtonElement).click();
    await el.updateComplete;
    el.activeSpanId = 'search';
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[data-id="search"]')).to.exist;
    expect(el.shadowRoot!.querySelector('[data-id="search"]')!.hasAttribute('data-active')).to.be.true;
  });

  it('keeps a newest running span visibly nonzero on the duration scale', async () => {
    const el = (await fixture(
      html`<lr-trace-tree
        .spans=${[{ id: 'run', name: 'Run', kind: 'agent', status: 'running', startMs: 100 }]}
      ></lr-trace-tree>`,
    )) as LyraTraceTree;
    expect((el.shadowRoot!.querySelector('[part="bar"]') as HTMLElement).style.inlineSize).to.equal('1%');
  });

  it('shows tokens/cost columns only when with-tokens/with-cost are set', async () => {
    const el = (await fixture(html`<lr-trace-tree .spans=${SPANS}></lr-trace-tree>`)) as LyraTraceTree;
    await el.updateComplete;
    expect((el.shadowRoot!.querySelector('[part="tokens-in"]')) == null).to.be.true;
    el.withTokens = true;
    el.withCost = true;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="tokens-in"]')).to.exist;
    expect(el.shadowRoot!.querySelector('[part="cost"]')).to.exist;
  });

  it('keeps duration, token, and cost headers on the same grid tracks as row values', async () => {
    const container = document.createElement('div');
    container.style.inlineSize = '900px';
    const el = (await fixture(
      html`<lr-trace-tree .spans=${SPANS} with-tokens with-cost></lr-trace-tree>`,
      { parentNode: container },
    )) as LyraTraceTree;
    const pairs = [
      ['.col-duration', '[part="duration"]'],
      ['.col-tokens', '[part="tokens-in"]'],
      ['.col-cost', '[part="cost"]'],
    ] as const;
    for (const [headerSelector, rowSelector] of pairs) {
      const header = el.shadowRoot!.querySelector(headerSelector) as HTMLElement;
      const row = el.shadowRoot!.querySelector(`[data-id="root"] ${rowSelector}`) as HTMLElement;
      expect(Math.abs(header.getBoundingClientRect().left - row.getBoundingClientRect().left)).to.be.lessThan(1);
    }
  });

  it('expandAll() and collapseAll() control every collapsible row', async () => {
    const el = (await fixture(html`<lr-trace-tree .spans=${SPANS}></lr-trace-tree>`)) as LyraTraceTree;
    await el.updateComplete;
    el.collapseAll();
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="row"]').length).to.equal(1);
    await el.expandAll();
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="row"]').length).to.equal(3);
  });

  it('keeps a roving tabindex when a different row is toggled than the focused one (regression)', async () => {
    const el = (await fixture(html`<lr-trace-tree .spans=${SPANS}></lr-trace-tree>`)) as LyraTraceTree;
    await el.updateComplete;
    const search = el.shadowRoot!.querySelector('[data-id="search"]') as HTMLElement;
    search.click();
    await el.updateComplete;
    const toggle = el.shadowRoot!.querySelector('[data-id="root"] [part="toggle"]') as HTMLElement;
    setTimeout(() => toggle.click());
    await oneEvent(el, 'lr-span-toggle');
    await el.updateComplete;
    const rows = [...el.shadowRoot!.querySelectorAll('[part="row"]')];
    expect(rows).to.have.length(1);
    const zeroTab = rows.filter((r) => r.getAttribute('tabindex') === '0');
    expect(zeroTab).to.have.length(1);
    expect(zeroTab[0]!.getAttribute('data-id')).to.equal('root');
  });

  it('keeps a roving tabindex after collapseAll() hides the focused row (regression)', async () => {
    const el = (await fixture(html`<lr-trace-tree .spans=${SPANS}></lr-trace-tree>`)) as LyraTraceTree;
    await el.updateComplete;
    const search = el.shadowRoot!.querySelector('[data-id="search"]') as HTMLElement;
    search.click();
    await el.updateComplete;
    el.collapseAll();
    await el.updateComplete;
    const rows = [...el.shadowRoot!.querySelectorAll('[part="row"]')];
    expect(rows).to.have.length(1);
    const zeroTab = rows.filter((r) => r.getAttribute('tabindex') === '0');
    expect(zeroTab).to.have.length(1);
    expect(zeroTab[0]!.getAttribute('data-id')).to.equal('root');
  });

  it('renders lr-empty when spans is empty', async () => {
    const el = (await fixture(html`<lr-trace-tree></lr-trace-tree>`)) as LyraTraceTree;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('lr-empty')).to.exist;
  });

  it('registers lr-live-region and lr-empty as a side effect of importing lr-trace-tree.js (regression)', async () => {
    // Importing the *.class.js module alone never calls defineElement -- only the barrel (*.js)
    // does. A component that imports its dependencies via the .class.js path renders an
    // un-upgraded, plain HTMLElement for them, silently breaking anything that calls a method on
    // that dependency (e.g. announce()).
    expect(customElements.get('lr-live-region')).to.exist;
    expect(customElements.get('lr-empty')).to.exist;
  });

  it('falls back to the built-in English label and honors a strings override', async () => {
    const el = (await fixture(html`<lr-trace-tree></lr-trace-tree>`)) as LyraTraceTree;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Trace tree');
    el.strings = { traceTree: 'Arbre de trace' };
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Arbre de trace');
  });

  it('defaults label to undefined and keeps an explicit empty override verbatim', async () => {
    const unset = (await fixture(html`<lr-trace-tree></lr-trace-tree>`)) as LyraTraceTree;
    expect(unset.label).to.be.undefined;
    expect(unset.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Trace tree');

    const empty = (await fixture(html`<lr-trace-tree label=""></lr-trace-tree>`)) as LyraTraceTree;
    expect(empty.label).to.equal('');
    expect(empty.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('');
  });

  it('builds status-change announcements from the traceTreeSpanStatus template, so a locale controls name/status order', async () => {
    const el = (await fixture(html`<lr-trace-tree .spans=${SPANS}></lr-trace-tree>`)) as LyraTraceTree;
    await el.updateComplete;
    // reorder the placeholders to prove the announcement is interpolated,
    // not the span name concatenated with the localized status
    el.strings = { traceTreeSpanStatus: 'Status {status} for {name}' };
    const live = el.shadowRoot!.querySelector('lr-live-region')!;
    live.throttleMs = 0;
    await el.updateComplete;
    await live.updateComplete;
    el.spans = SPANS.map((s) => (s.id === 'llm' ? { ...s, status: 'success' as const } : s));
    await el.updateComplete;
    // the live region's announcer flushes on a (zero-length) timeout
    await waitUntil(() => live.shadowRoot!.querySelector('[part="region"]')!.textContent === 'Status Success for gpt-turbo', 'live region announced');
    const region = live.shadowRoot!.querySelector('[part="region"]')!;
    expect(region.textContent).to.equal('Status Success for gpt-turbo');
  });

  it('does not let a hidden descendant status overwrite the visible tree announcement channel', async () => {
    const el = (await fixture(html`<lr-trace-tree .spans=${SPANS}></lr-trace-tree>`)) as LyraTraceTree;
    const live = el.shadowRoot!.querySelector('lr-live-region')!;
    live.throttleMs = 0;
    (el.shadowRoot!.querySelector('[data-id="root"] [part="toggle"]') as HTMLButtonElement).click();
    await el.updateComplete;
    el.spans = SPANS.map((span) =>
      span.id === 'search' ? { ...span, status: 'error' as const } : span,
    );
    await el.updateComplete;
    // wait-reason: asserting the hidden-descendant status is never announced; the zero-length flush timer must have had time to run
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(live.shadowRoot!.querySelector('[part="region"]')!.textContent).to.equal('');
  });

  it('is accessible', async () => {
    const el = (await fixture(html`<lr-trace-tree .spans=${SPANS} with-tokens with-cost></lr-trace-tree>`)) as LyraTraceTree;
    await el.updateComplete;
    await expect(el).to.be.accessible({ ignoredRules: ['label-content-name-mismatch'] });
    await expectLabelInName(el, reviewComponentLabels(el, 'lr-trace-tree', '[part="row"]', '[part="name"]',
      'The span name labels the action; kind, status, duration and token metrics describe the span.'));
  });

  it('gives the expand/collapse toggle the shared minimum tappable size without inflating the chevron glyph', async () => {
    const el = (await fixture(html`<lr-trace-tree .spans=${SPANS}></lr-trace-tree>`)) as LyraTraceTree;
    await el.updateComplete;
    const toggle = el.shadowRoot!.querySelector('[data-id="root"] [part="toggle"]') as HTMLElement;
    expect(getComputedStyle(toggle).minInlineSize).to.equal('36px');
    expect(getComputedStyle(toggle).minBlockSize).to.equal('36px');
  });

  it('renders the embedding- and retriever-kind icons, and formats a >=1s duration in seconds', async () => {
    const spans: LyraSpan[] = [
      { id: 'emb', name: 'embed_docs', kind: 'embedding', startMs: 0, endMs: 1500, status: 'success' },
      { id: 'retr', name: 'vector_lookup', kind: 'retriever', startMs: 0, endMs: 40, status: 'success' },
    ];
    const el = (await fixture(html`<lr-trace-tree .spans=${spans}></lr-trace-tree>`)) as LyraTraceTree;
    await el.updateComplete;
    const embRow = el.shadowRoot!.querySelector('[data-id="emb"]') as HTMLElement;
    // embeddingIcon() is the only kind icon built from five <circle>s -- this distinguishes it
    // from the other five kind icons rather than merely asserting "an svg exists".
    expect(embRow.querySelectorAll('[part="icon"] circle').length).to.equal(5);
    expect(embRow.querySelector('[part="duration"]')!.textContent).to.equal('1.5s');
    const retrRow = el.shadowRoot!.querySelector('[data-id="retr"]') as HTMLElement;
    // retrieverIcon() is the only kind icon built from exactly one <circle> plus one <line>.
    expect(retrRow.querySelectorAll('[part="icon"] circle').length).to.equal(1);
    expect(retrRow.querySelectorAll('[part="icon"] line').length).to.equal(1);
  });

  it('moves roving tabindex with Home/End', async () => {
    const el = (await fixture(html`<lr-trace-tree .spans=${SPANS}></lr-trace-tree>`)) as LyraTraceTree;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    base.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, composed: true }));
    await el.updateComplete;
    expect((el.shadowRoot!.querySelector('[data-id="llm"]') as HTMLElement).getAttribute('tabindex')).to.equal('0');
    base.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true, composed: true }));
    await el.updateComplete;
    expect((el.shadowRoot!.querySelector('[data-id="root"]') as HTMLElement).getAttribute('tabindex')).to.equal('0');
    expect((el.shadowRoot!.querySelector('[data-id="llm"]') as HTMLElement).getAttribute('tabindex')).to.equal('-1');
  });

  it('moves roving tabindex with ArrowUp', async () => {
    const el = (await fixture(html`<lr-trace-tree .spans=${SPANS}></lr-trace-tree>`)) as LyraTraceTree;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    base.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true }));
    await el.updateComplete;
    expect((el.shadowRoot!.querySelector('[data-id="search"]') as HTMLElement).getAttribute('tabindex')).to.equal('0');
    base.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, composed: true }));
    await el.updateComplete;
    expect((el.shadowRoot!.querySelector('[data-id="root"]') as HTMLElement).getAttribute('tabindex')).to.equal('0');
  });

  it('expands or moves focus into a child with ArrowRight, and no-ops on a leaf', async () => {
    const el = (await fixture(html`<lr-trace-tree .spans=${SPANS}></lr-trace-tree>`)) as LyraTraceTree;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;

    // "root" starts expanded -> ArrowRight moves focus into its first child.
    base.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, composed: true }));
    await el.updateComplete;
    expect((el.shadowRoot!.querySelector('[data-id="search"]') as HTMLElement).getAttribute('tabindex')).to.equal('0');

    // "search" is a leaf -> ArrowRight is a no-op.
    base.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, composed: true }));
    await el.updateComplete;
    expect((el.shadowRoot!.querySelector('[data-id="search"]') as HTMLElement).getAttribute('tabindex')).to.equal('0');

    // Collapse everything (focus re-points to "root"), then ArrowRight re-expands it.
    el.collapseAll();
    await el.updateComplete;
    expect((el.shadowRoot!.querySelector('[data-id="root"]') as HTMLElement).getAttribute('tabindex')).to.equal('0');
    setTimeout(() => base.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, composed: true })));
    const ev = await oneEvent(el, 'lr-span-toggle');
    expect(ev.detail).to.deep.equal({ spanId: 'root', expanded: true });
  });

  it('collapses with ArrowLeft, and walks up to the nearest shallower ancestor from a leaf', async () => {
    const el = (await fixture(html`<lr-trace-tree .spans=${SPANS}></lr-trace-tree>`)) as LyraTraceTree;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    (el.shadowRoot!.querySelector('[data-id="search"]') as HTMLElement).click();
    await el.updateComplete;

    // "search" has no children -> ArrowLeft walks back to the nearest shallower ancestor ("root").
    base.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, composed: true }));
    await el.updateComplete;
    expect((el.shadowRoot!.querySelector('[data-id="root"]') as HTMLElement).getAttribute('tabindex')).to.equal('0');

    // "root" has children and is expanded -> ArrowLeft collapses it.
    setTimeout(() => base.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, composed: true })));
    const ev = await oneEvent(el, 'lr-span-toggle');
    expect(ev.detail).to.deep.equal({ spanId: 'root', expanded: false });
  });

  it('emits lr-span-select on Enter and on Space (keyboard activation)', async () => {
    const el = (await fixture(html`<lr-trace-tree .spans=${SPANS}></lr-trace-tree>`)) as LyraTraceTree;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    setTimeout(() => base.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true })));
    const enterEv = await oneEvent(el, 'lr-span-select');
    expect(enterEv.detail).to.deep.equal({ spanId: 'root' });

    setTimeout(() => base.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, composed: true })));
    const spaceEv = await oneEvent(el, 'lr-span-select');
    expect(spaceEv.detail).to.deep.equal({ spanId: 'root' });
  });

  it('ignores unhandled keys', async () => {
    const el = (await fixture(html`<lr-trace-tree .spans=${SPANS}></lr-trace-tree>`)) as LyraTraceTree;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const root = el.shadowRoot!.querySelector('[data-id="root"]') as HTMLElement;
    expect(root.getAttribute('tabindex')).to.equal('0');
    base.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }));
    await el.updateComplete;
    expect(root.getAttribute('tabindex')).to.equal('0');
  });

  it('prunes collapsed ids that disappear from a spans update, falling back to the first row when activeSpanId is unset', async () => {
    const el = (await fixture(html`<lr-trace-tree .spans=${SPANS}></lr-trace-tree>`)) as LyraTraceTree;
    await el.updateComplete;
    const toggle = el.shadowRoot!.querySelector('[data-id="root"] [part="toggle"]') as HTMLElement;
    setTimeout(() => toggle.click());
    await oneEvent(el, 'lr-span-toggle');
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="row"]').length).to.equal(1);

    const newSpans: LyraSpan[] = [{ id: 'other', name: 'other_root', kind: 'other', startMs: 0, endMs: 50, status: 'success' }];
    el.spans = newSpans;
    await el.updateComplete;
    expect((el.shadowRoot!.querySelector('[data-id="other"]') as HTMLElement).getAttribute('tabindex')).to.equal('0');

    // The stale "root" collapsed id was pruned rather than lingering -- bringing spans back
    // renders fully expanded instead of silently honoring a collapse for an id that no longer exists.
    el.spans = [...SPANS];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="row"]').length).to.equal(3);
  });

  it('falls back to activeSpanId (not just the first row) when the focused row disappears but activeSpanId is still present', async () => {
    const el = (await fixture(
      html`<lr-trace-tree .spans=${SPANS} active-span-id="llm"></lr-trace-tree>`,
    )) as LyraTraceTree;
    await el.updateComplete;
    (el.shadowRoot!.querySelector('[data-id="search"]') as HTMLElement).click();
    await el.updateComplete;
    expect((el.shadowRoot!.querySelector('[data-id="search"]') as HTMLElement).getAttribute('tabindex')).to.equal('0');

    el.spans = SPANS.filter((s) => s.id !== 'search');
    await el.updateComplete;
    expect((el.shadowRoot!.querySelector('[data-id="llm"]') as HTMLElement).getAttribute('tabindex')).to.equal('0');
  });

  it('does not throw when activeSpanId does not match any rendered row', async () => {
    const el = (await fixture(
      html`<lr-trace-tree .spans=${SPANS} active-span-id="missing"></lr-trace-tree>`,
    )) as LyraTraceTree;
    await el.updateComplete;
    expect((el.shadowRoot!.querySelector('[data-active]')) == null).to.be.true;
  });

  it('shows only the tokens columns, or only the cost column, in the header row', async () => {
    const el = (await fixture(html`<lr-trace-tree .spans=${SPANS} with-tokens></lr-trace-tree>`)) as LyraTraceTree;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('.col-tokens')).to.exist;
    expect((el.shadowRoot!.querySelector('.col-cost')) == null).to.be.true;

    el.withTokens = false;
    el.withCost = true;
    await el.updateComplete;
    expect((el.shadowRoot!.querySelector('.col-tokens')) == null).to.be.true;
    expect(el.shadowRoot!.querySelector('.col-cost')).to.exist;
  });

  it('ignores keydown when there are no rows to navigate', async () => {
    const el = (await fixture(html`<lr-trace-tree></lr-trace-tree>`)) as LyraTraceTree;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    // Should not throw despite there being no rows for onKeyDown to index into.
    base.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true }));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('lr-empty')).to.exist;
  });

  it('suppresses the duration bar (both header and rows) when without-bars is set', async () => {
    const el = (await fixture(
      html`<lr-trace-tree .spans=${SPANS} with-tokens without-bars></lr-trace-tree>`,
    )) as LyraTraceTree;
    await el.updateComplete;
    expect((el.shadowRoot!.querySelector('.col-bar')) == null).to.be.true;
    expect((el.shadowRoot!.querySelector('[part="bar-track"]')) == null).to.be.true;
  });

  it('swaps ArrowLeft/ArrowRight for expand/collapse under RTL', async () => {
    const el = (await fixture(
      html`<lr-trace-tree dir="rtl" .spans=${SPANS}></lr-trace-tree>`,
    )) as LyraTraceTree;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    // Under RTL, ArrowLeft is the expand key: "root" starts expanded, so it moves focus into
    // its first child rather than toggling -- the mirror image of the LTR ArrowRight test.
    base.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, composed: true }));
    await el.updateComplete;
    expect((el.shadowRoot!.querySelector('[data-id="search"]') as HTMLElement).getAttribute('tabindex')).to.equal('0');

    // ArrowRight is the collapse key under RTL: "search" is a leaf, so it walks up to "root".
    base.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, composed: true }));
    await el.updateComplete;
    expect((el.shadowRoot!.querySelector('[data-id="root"]') as HTMLElement).getAttribute('tabindex')).to.equal('0');
  });

  describe('--lr-trace-tree-row-active-bg', () => {
    // The row background transitions, so a synchronous read after a retint would see the start
    // of the fade; pin the shared transition off to read the settled paint.
    const activeFixture = async (): Promise<LyraTraceTree> => {
      const el = (await fixture(
        html`<lr-trace-tree style="--lr-transition-interactive: none" .spans=${SPANS} .activeSpanId=${'root'}></lr-trace-tree>`,
      )) as LyraTraceTree;
      await el.updateComplete;
      return el;
    };

    it('retints only the active row via the cssprop', async () => {
      const el = await activeFixture();
      el.style.setProperty('--lr-trace-tree-row-active-bg', 'rgb(10, 20, 30)');
      const active = el.shadowRoot!.querySelector('[part="row"][data-active]') as HTMLElement;
      const inactive = el.shadowRoot!.querySelector('[part="row"]:not([data-active])') as HTMLElement;
      expect((active) != null).to.equal(true);
      expect(getComputedStyle(active).backgroundColor).to.equal('rgb(10, 20, 30)');
      expect(getComputedStyle(inactive).backgroundColor).to.not.equal('rgb(10, 20, 30)');
    });

    it('renders byte-identically to the brand-quiet token default when unset', async () => {
      const el = await activeFixture();
      const active = el.shadowRoot!.querySelector('[part="row"][data-active]') as HTMLElement;
      const unset = getComputedStyle(active).backgroundColor;
      el.style.setProperty('--lr-trace-tree-row-active-bg', 'var(--lr-color-brand-quiet)');
      expect(getComputedStyle(active).backgroundColor).to.equal(unset);
    });

  });

  describe('active-row contrast', () => {
    // Row text transitions with the row tint, so these synchronous color reads pin the shared
    // transition off; the axe case below keeps it on to cover the mid-fade pairing.
    const statusFixture = async (activeId: string): Promise<LyraTraceTree> => {
      const el = (await fixture(
        html`<lr-trace-tree style="--lr-transition-interactive: none" .spans=${STATUS_SPANS} .activeSpanId=${activeId} with-tokens with-cost></lr-trace-tree>`,
      )) as LyraTraceTree;
      await el.updateComplete;
      return el;
    };

    it('raises the active row quiet neutrals to the full-strength text color', async () => {
      const el = await statusFixture('ok');
      // [part='name'] declares no color of its own, so it renders whatever --lr-color-text
      // currently resolves to -- an in-DOM reference for "full-strength text" that stays correct
      // in either color scheme.
      const full = partColor(el, 'ok', 'name');
      const quiet = probeColor(el, 'var(--lr-color-text-quiet)');
      expect(full).to.not.equal(quiet);
      for (const part of ['detail', 'duration', 'tokens-in', 'tokens-out', 'cost']) {
        expect(partColor(el, 'ok', part), part).to.equal(full);
      }
      // regression: the identical parts on an inactive row stay quiet
      for (const part of ['detail', 'duration']) {
        expect(partColor(el, 'ok2', part), part).to.equal(quiet);
      }
    });

    it('raises the active row pending status label to the full-strength text color', async () => {
      const el = await statusFixture('wait');
      const full = partColor(el, 'wait', 'name');
      expect(partColor(el, 'wait', 'status-text')).to.equal(full);

      // regression: the same row, inactive, keeps the quiet token
      el.activeSpanId = 'ok';
      await el.updateComplete;
      expect(partColor(el, 'wait', 'status-text')).to.equal(probeColor(el, 'var(--lr-color-text-quiet)'));
    });

    it('retunes only the active row neutrals via --lr-trace-tree-row-active-color', async () => {
      const el = await statusFixture('ok');
      el.style.setProperty('--lr-trace-tree-row-active-color', 'rgb(7, 8, 9)');
      for (const part of ['detail', 'duration', 'tokens-in', 'tokens-out', 'cost']) {
        expect(partColor(el, 'ok', part), part).to.equal('rgb(7, 8, 9)');
      }
      expect(partColor(el, 'ok2', 'duration')).to.not.equal('rgb(7, 8, 9)');
    });

    // The semantic status labels are mixed toward the same override, not toward --lr-color-text
    // directly. Without this, a consumer who moves the active tint across the lightness midpoint
    // could correct the neutrals but would leave every status label stranded at a contrast the
    // override cannot reach.
    it('re-aims the active row status mix at --lr-trace-tree-row-active-color too', async () => {
      const el = await statusFixture('ok');
      const before = partColor(el, 'ok', 'status-text');
      el.style.setProperty('--lr-trace-tree-row-active-color', 'rgb(255, 255, 255)');
      const after = partColor(el, 'ok', 'status-text');
      expect(after).to.not.equal(before);
      // mixed toward white => every channel moves up, and the hue is still not flattened to it
      const [br, bg, bb] = channels(before);
      const [ar, ag, ab] = channels(after);
      expect(ar).to.be.greaterThan(br);
      expect(ag).to.be.greaterThan(bg);
      expect(ab).to.be.greaterThan(bb);
      expect(after).to.not.equal('rgb(255, 255, 255)');
      // regression: an inactive row's status label is untouched by the override
      expect(partColor(el, 'ok2', 'status-text')).to.equal(probeColor(el, 'var(--lr-color-success)'));
    });

    it('mixes the active row status label toward the text color instead of flattening its hue', async () => {
      const el = await statusFixture('ok');
      const raw = probeColor(el, 'var(--lr-color-success)');
      const full = partColor(el, 'ok', 'name');
      const mixed = partColor(el, 'ok', 'status-text');
      // neither the raw semantic token nor the plain text color
      expect(mixed).to.not.equal(raw);
      expect(mixed).to.not.equal(full);
      // ...but strictly between them per channel, i.e. the hue is preserved and pulled toward the
      // text color. --lr-color-text flips with the color scheme, so this darkens in light mode and
      // lightens in dark mode -- the correct direction in both.
      const [mr, mg, mb] = channels(mixed);
      const [rr, rg, rb] = channels(raw);
      const [fr, fg, fb] = channels(full);
      const between = (m: number, a: number, b: number): boolean => m >= Math.min(a, b) && m <= Math.max(a, b);
      expect(between(mr, rr, fr), `r ${mr} between ${rr} and ${fr}`).to.be.true;
      expect(between(mg, rg, fg), `g ${mg} between ${rg} and ${fg}`).to.be.true;
      expect(between(mb, rb, fb), `b ${mb} between ${rb} and ${fb}`).to.be.true;
    });

    it('flips the mix direction with the color scheme: darkens in light mode, lightens in dark', async () => {
      const el = await statusFixture('ok');
      const brightness = (color: string): number => {
        const [r, g, b] = channels(color);
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      // Light mode (the shipped defaults): the mix pulls the label toward a dark text color.
      expect(brightness(partColor(el, 'ok', 'status-text'))).to.be.lessThan(
        brightness(probeColor(el, 'var(--lr-color-success)')),
      );
      // The `prefers-color-scheme: dark` media query is not forceable from this harness, so drive
      // the same two token inputs that block sets -- which is also exactly how a consumer rethemes.
      el.setAttribute('data-lr-theme-scope', '');
      el.style.setProperty('--lr-theme-color-text-normal', '#f2f2f2');
      el.style.setProperty('--lr-theme-color-success-fill-loud', '#3fb950');
      expect(brightness(partColor(el, 'ok', 'status-text'))).to.be.greaterThan(
        brightness(probeColor(el, 'var(--lr-color-success)')),
      );
    });

    it('leaves every inactive row status label at its raw semantic token (regression)', async () => {
      const el = await statusFixture('ok');
      const expected: Array<[string, string]> = [
        ['ok2', 'var(--lr-color-success)'],
        ['bad', 'var(--lr-color-danger)'],
        ['nope', 'var(--lr-color-warning)'],
        ['run', 'var(--lr-color-brand)'],
        ['wait', 'var(--lr-color-text-quiet)'],
      ];
      for (const [id, token] of expected) {
        expect(partColor(el, id, 'status-text'), id).to.equal(probeColor(el, token));
      }
    });

    it('mixes every semantic status tone, not only the two that fail today', async () => {
      const el = await statusFixture('ok');
      const tones: Array<[string, string]> = [
        ['ok', 'var(--lr-color-success)'],
        ['bad', 'var(--lr-color-danger)'],
        ['nope', 'var(--lr-color-warning)'],
        ['run', 'var(--lr-color-brand)'],
      ];
      for (const [id, token] of tones) {
        el.activeSpanId = id;
        await el.updateComplete;
        expect(partColor(el, id, 'status-text'), id).to.not.equal(probeColor(el, token));
      }
    });

    it('leaves [part=bar] identical on active and inactive rows', async () => {
      const el = await statusFixture('ok');
      const barBg = (id: string): string =>
        getComputedStyle(el.shadowRoot!.querySelector(`[data-id="${id}"] [part="bar"]`) as HTMLElement).backgroundColor;
      // 'ok' is active, 'ok2' is not, and both are success spans -- the duration bar is a non-text
      // graphic on a 3:1 floor that it already passes, so the mix is scoped to [part='status-text']
      // and must not reach it.
      expect(barBg('ok')).to.equal(barBg('ok2'));
      expect(barBg('ok')).to.equal(probeColor(el, 'var(--lr-color-success)'));
      expect(barBg('bad')).to.equal(probeColor(el, 'var(--lr-color-danger)'));
      expect(barBg('nope')).to.equal(probeColor(el, 'var(--lr-color-warning)'));
      expect(barBg('wait')).to.equal(probeColor(el, 'var(--lr-color-text-quiet)'));
    });

    it('is accessible with an active row, for every status tone', async () => {
      const el = (await fixture(
        html`<lr-trace-tree .spans=${STATUS_SPANS} with-tokens with-cost></lr-trace-tree>`,
      )) as LyraTraceTree;
      await el.updateComplete;
      for (const span of STATUS_SPANS) {
        el.activeSpanId = span.id;
        await el.updateComplete;
        // Prove the fixture actually reached the active state before asserting on it -- an axe run
        // against a row that never rendered [data-active] would pass vacuously and say nothing
        // about the tinted-row contrast this test exists for.
        const active = el.shadowRoot!.querySelector('[part="row"][data-active]') as HTMLElement;
        expect(active.getAttribute('data-id'), span.id).to.equal(span.id);
        expect(active.querySelector('[part="status-text"]')!.getAttribute('data-status')).to.equal(span.status);
        await expect(el).to.be.accessible({ ignoredRules: ['label-content-name-mismatch'] });
    await expectLabelInName(el, reviewComponentLabels(el, 'lr-trace-tree', '[part="row"]', '[part="name"]',
      'The span name labels the action; kind, status, duration and token metrics describe the span.'));
      }
    });
  });
  it('keeps a hover tint on the active row, not only on the inactive ones', async () => {
    const el = (await fixture(
      html`<lr-trace-tree active-span-id="search" .spans=${SPANS}></lr-trace-tree>`,
    )) as LyraTraceTree;
    await el.updateComplete;
    const active = el.shadowRoot!.querySelector<HTMLElement>('[part="row"][data-active]')!;
    const inactive = el.shadowRoot!.querySelector<HTMLElement>('[part="row"]:not([data-active])')!;
    expect(active.getAttribute('data-id')).to.equal('search');
    const centre = (element: HTMLElement): [number, number] => {
      const rect = element.getBoundingClientRect();
      return [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)];
    };
    await resetMouse();
    const activeRest = getComputedStyle(active).backgroundColor;
    const inactiveRest = getComputedStyle(inactive).backgroundColor;
    try {
      await sendMouse({ type: 'move', position: centre(inactive) });
      await waitUntil(
        () => getComputedStyle(inactive).backgroundColor !== inactiveRest,
        'an inactive row never picked up a hover tint',
      );
      await sendMouse({ type: 'move', position: centre(active) });
      await waitUntil(
        () => getComputedStyle(active).backgroundColor !== activeRest,
        'the selected row stayed on its active fill under the pointer, so the row a user is most ' +
          'likely to hover next is the one row that acknowledges nothing',
      );
    } finally {
      await resetMouse();
    }
  });
});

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
