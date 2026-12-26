import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import { layoutPassDone } from '../../../../test/layout-pass.js';
import '../../lr-span-waterfall.js';
import type { LyraSpanWaterfall, TraceTreeSource } from '../../lr-span-waterfall.js';
import { recordInlineStyleWrites } from '../../../../test/inline-style-writes.js';
import { MAX_RENDERED_LYRA_SPANS, type LyraSpan } from '../trace-tree/span.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import type { LyraHierarchyRow } from '../../../data-sources.js';

const SPANS: LyraSpan[] = [
  { id: 'root', name: 'Plan trip', kind: 'agent', startMs: 0, endMs: 400, status: 'success' },
  { id: 'search', parentId: 'root', name: 'web_search', kind: 'tool', startMs: 10, endMs: 120, status: 'success' },
  { id: 'llm', parentId: 'root', name: 'gpt-turbo', kind: 'llm', startMs: 130, endMs: 390, status: 'running' },
];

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

// These locale-formatting fixtures intentionally retain English messages.
expectLocaleFallback('ar-EG', [
  'spanWaterfall',
  'spanStartedAtOffset',
  'durationMilliseconds',
  'spanKindTool',
  'statusSuccess',
  'accessibleLabelSeparator',
]);
expectLocaleFallback('de-DE', [
  'spanWaterfall',
  'spanStartedAtOffset',
  'durationMilliseconds',
  'durationSeconds',
  'spanKindTool',
  'statusSuccess',
  'accessibleLabelSeparator',
]);
describe('lr-span-waterfall', () => {
  it('renders one row per span in start order, regardless of hierarchy', async () => {
    const el = (await fixture(html`<lr-span-waterfall .spans=${SPANS}></lr-span-waterfall>`)) as LyraSpanWaterfall;
    await el.updateComplete;
    const bars = [...el.shadowRoot!.querySelectorAll('[part="bar"]')].map((b) => b.getAttribute('data-id'));
    expect(bars).to.deep.equal(['root', 'search', 'llm']);
  });

  it('keeps opaque span sources while projecting every rendered field once and omitting hostile siblings', async () => {
    let unsafeReads = 0;
    const hostile = Object.create(null) as LyraSpan;
    Object.defineProperties(hostile, {
      id: {
        configurable: true,
        enumerable: true,
        get: () => {
          unsafeReads += 1;
          throw new Error('span projection must not invoke source accessors');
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
    Object.defineProperty(source, 'providerMetadata', {
      configurable: true,
      enumerable: true,
      get: () => {
        throw new Error('opaque provider metadata must not be projected');
      },
    });
    const reads = new Map<string, number>();
    const originalGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
    Object.getOwnPropertyDescriptor = ((target: object, key: PropertyKey) => {
      if (target === source && typeof key === 'string') {
        reads.set(key, (reads.get(key) ?? 0) + 1);
      }
      return originalGetOwnPropertyDescriptor.call(Object, target, key);
    }) as typeof Object.getOwnPropertyDescriptor;
    let el: LyraSpanWaterfall;
    try {
      el = await fixture<LyraSpanWaterfall>(html`<lr-span-waterfall .spans=${[hostile, source]}></lr-span-waterfall>`);
      await el.updateComplete;
    } finally {
      Object.getOwnPropertyDescriptor = originalGetOwnPropertyDescriptor;
    }

    expect(unsafeReads).to.equal(0);
    expect(el!.spans[1]).to.equal(source);
    expect([...el!.shadowRoot!.querySelectorAll('[part="bar"]')].map((bar) => bar.getAttribute('data-id'))).to.deep.equal([
      'safe',
    ]);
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
    expect(reads.get('providerMetadata') ?? 0).to.equal(0);

    let rereads = 0;
    Object.defineProperty(source, 'name', {
      configurable: true,
      enumerable: true,
      get: () => {
        rereads += 1;
        throw new Error('cached projection must not reread source rows');
      },
    });
    el!.label = 'Safe trace';
    await el!.updateComplete;
    expect(rereads).to.equal(0);
    expect(el!.shadowRoot!.querySelector('[data-id="safe"]') == null).to.equal(false);
  });

  it('positions each bar from the shared time scale using inline-start/inline-size', async () => {
    const el = (await fixture(html`<lr-span-waterfall .spans=${SPANS}></lr-span-waterfall>`)) as LyraSpanWaterfall;
    await el.updateComplete;
    const bar = el.shadowRoot!.querySelector('[data-id="search"]') as HTMLElement;
    expect(bar.style.getPropertyValue('--_lr-span-waterfall-start')).to.equal('2.5%');
    expect(bar.style.getPropertyValue('--_lr-span-waterfall-width')).to.equal('27.5%');
  });

  it('refreshes a projected bar only when a new source array is assigned', async () => {
    const spans: LyraSpan[] = [{ id: 'run', name: 'Before', kind: 'tool', startMs: 0, endMs: 10, status: 'success' }];
    const el = await fixture<LyraSpanWaterfall>(html`<lr-span-waterfall .spans=${spans}></lr-span-waterfall>`);
    expect(el.shadowRoot!.querySelector('[part="name"]')?.textContent).to.equal('Before');
    spans[0]!.name = 'After';
    el.spans = spans;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="name"]')?.textContent).to.equal('Before');
    el.spans = [...spans];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="name"]')?.textContent).to.equal('After');
  });

  it('clips bars to viewStartMs/viewEndMs when set', async () => {
    const el = (await fixture(
      html`<lr-span-waterfall .spans=${SPANS} .viewStartMs=${100} .viewEndMs=${300}></lr-span-waterfall>`,
    )) as LyraSpanWaterfall;
    await el.updateComplete;
    const bar = el.shadowRoot!.querySelector('[data-id="search"]') as HTMLElement;
    expect(bar.style.getPropertyValue('--_lr-span-waterfall-start')).to.equal('0%');
  });

  it('normalizes a NaN viewStartMs/viewEndMs the same as unset (fits the whole trace)', async () => {
    const baseline = (await fixture(
      html`<lr-span-waterfall .spans=${SPANS} .viewStartMs=${0} .viewEndMs=${400}></lr-span-waterfall>`,
    )) as LyraSpanWaterfall;
    await baseline.updateComplete;
    const expectedStart = (baseline.shadowRoot!.querySelector('[data-id="search"]') as HTMLElement).style
      .getPropertyValue('--_lr-span-waterfall-start');

    const el = (await fixture(
      html`<lr-span-waterfall .spans=${SPANS} .viewStartMs=${NaN} .viewEndMs=${NaN}></lr-span-waterfall>`,
    )) as LyraSpanWaterfall;
    await el.updateComplete;
    const bar = el.shadowRoot!.querySelector('[data-id="search"]') as HTMLElement;
    expect(bar.style.getPropertyValue('--_lr-span-waterfall-start')).to.not.include('NaN');
    expect(bar.style.getPropertyValue('--_lr-span-waterfall-start')).to.equal(expectedStart);
  });

  it('clamps a negative viewStartMs to 0 (trace-relative ms is never negative)', async () => {
    const el = (await fixture(
      html`<lr-span-waterfall .spans=${SPANS} .viewStartMs=${-50} .viewEndMs=${400}></lr-span-waterfall>`,
    )) as LyraSpanWaterfall;
    await el.updateComplete;
    // root spans startMs=0..endMs=400 -- the same as the clamped [0, 400] view window, so it
    // should fill the bar track completely.
    const bar = el.shadowRoot!.querySelector('[data-id="root"]') as HTMLElement;
    expect(bar.style.getPropertyValue('--_lr-span-waterfall-start')).to.equal('0%');
    expect(bar.style.getPropertyValue('--_lr-span-waterfall-width')).to.equal('100%');
  });

  it('widens an inverted/degenerate view window (viewEndMs <= viewStartMs) to a minimal span instead of a negative-width window', async () => {
    const el = (await fixture(
      html`<lr-span-waterfall .spans=${SPANS} .viewStartMs=${300} .viewEndMs=${100}></lr-span-waterfall>`,
    )) as LyraSpanWaterfall;
    await el.updateComplete;
    const bars = [...el.shadowRoot!.querySelectorAll('[part="bar"]')] as HTMLElement[];
    expect(bars.length).to.be.greaterThan(0);
    for (const bar of bars) {
      expect(bar.style.getPropertyValue('--_lr-span-waterfall-width')).to.not.include('NaN');
      expect(bar.style.getPropertyValue('--_lr-span-waterfall-width')).to.not.include('-');
      expect(bar.style.getPropertyValue('--_lr-span-waterfall-start')).to.not.include('NaN');
    }
  });

  it('emits lr-span-select on bar click and on Enter', async () => {
    const el = (await fixture(html`<lr-span-waterfall .spans=${SPANS}></lr-span-waterfall>`)) as LyraSpanWaterfall;
    await el.updateComplete;
    const bar = el.shadowRoot!.querySelector('[data-id="llm"]') as HTMLElement;
    setTimeout(() => bar.click());
    const ev = await oneEvent(el, 'lr-span-select');
    expect(ev.detail).to.deep.equal({ spanId: 'llm' });

    const keyboardSelection = oneEvent(el, 'lr-span-select');
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    base.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true }));
    expect((await keyboardSelection).detail).to.deep.equal({ spanId: 'llm' });
  });

  it('tints bar on hover, and further again while pressed', async () => {
    const el = (await fixture(html`<lr-span-waterfall .spans=${SPANS}></lr-span-waterfall>`)) as LyraSpanWaterfall;
    await el.updateComplete;
    const bar = el.shadowRoot!.querySelector('[data-id="llm"]') as HTMLElement;
    // The tint lives on a ::after veil rather than the bar's own background, because a bar's fill is
    // one of five different things (four solid tones, a striped gradient, a transparent dashed box)
    // and no single background declaration tints all of them.
    const veil = (): string => getComputedStyle(bar, '::after').backgroundColor;
    const rest = veil();
    try {
      // sendMouse() resolves once the synthesized command completes, not once the browser has
      // finished processing the resulting pointer event / repaint -- land the pointer with
      // hoverUntilMatched() and poll the RENDERED result with waitUntil, rather than reading a
      // hover-dependent computed style straight after a single move (see test/wtr-mouse.ts).
      await hoverUntilMatched(bar, 'the llm bar receives hover');
      await waitUntil(() => veil() !== rest, 'hover must move the veil off its resting colour');
      const hovered = veil();
      await sendMouse({ type: 'down' });
      await waitUntil(
        () => veil() !== hovered,
        'pressed must be visibly stronger than hover, not identical to it',
      );
      const pressed = veil();
      await sendMouse({ type: 'up' });
      expect(pressed).to.not.equal(rest);
    } finally {
      await resetMouse();
    }
  });

  it('moves roving tabindex among bars with ArrowDown/ArrowUp', async () => {
    const el = (await fixture(html`<lr-span-waterfall .spans=${SPANS}></lr-span-waterfall>`)) as LyraSpanWaterfall;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const first = el.shadowRoot!.querySelector('[data-id="root"]') as HTMLElement;
    expect(first.getAttribute('tabindex')).to.equal('0');
    base.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true }));
    await el.updateComplete;
    const second = el.shadowRoot!.querySelector('[data-id="search"]') as HTMLElement;
    expect(second.getAttribute('tabindex')).to.equal('0');
    expect(first.getAttribute('tabindex')).to.equal('-1');

    base.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, composed: true }));
    await el.updateComplete;
    expect(first.getAttribute('tabindex')).to.equal('0');
    expect(second.getAttribute('tabindex')).to.equal('-1');

    const unrelated = new KeyboardEvent('keydown', {
      key: 'F2',
      bubbles: true,
      cancelable: true,
      composed: true,
    });
    base.dispatchEvent(unrelated);
    expect(unrelated.defaultPrevented).to.equal(false);
  });

  it('jumps the roving tabindex to the last and first bar with End and Home', async () => {
    const el = (await fixture(html`<lr-span-waterfall .spans=${SPANS}></lr-span-waterfall>`)) as LyraSpanWaterfall;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const tabStop = () => el.shadowRoot!.querySelector('[data-id][tabindex="0"]')?.getAttribute('data-id');
    expect(tabStop()).to.equal('root');

    for (const [key, expected] of [['End', 'llm'], ['Home', 'root']] as const) {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, composed: true });
      base.dispatchEvent(event);
      await el.updateComplete;
      expect(event.defaultPrevented, key).to.equal(true);
      expect(tabStop(), key).to.equal(expected);
    }
  });

  it('repairs roving focus when a changed view hides the first sorted span', async () => {
    const spans: LyraSpan[] = [
      { id: 'early', name: 'Early', kind: 'tool', startMs: 0, endMs: 10, status: 'success' },
      { id: 'visible', name: 'Visible', kind: 'tool', startMs: 100, endMs: 120, status: 'success' },
    ];
    const el = (await fixture(html`
      <lr-span-waterfall .spans=${spans} .viewStartMs=${0} .viewEndMs=${120}></lr-span-waterfall>
    `)) as LyraSpanWaterfall;
    expect(el.shadowRoot!.querySelector('[data-id="early"]')!.getAttribute('tabindex')).to.equal('0');

    el.viewStartMs = 100;
    await el.updateComplete;

    expect(el.shadowRoot!.querySelector('[data-id="visible"]')!.getAttribute('tabindex')).to.equal('0');
    expect(el.shadowRoot!.querySelector('[data-id="early"]')!.getAttribute('tabindex')).to.equal('-1');
  });

  it('paints a tiny-duration bar to scale and keeps a 36px pointer target in both axes', async () => {
    const spans: LyraSpan[] = [
      { id: 'tiny', name: 'Tiny span', kind: 'tool', startMs: 10, endMs: 11, status: 'success' },
    ];
    const el = (await fixture(html`
      <lr-span-waterfall
        style="inline-size: 320px"
        .spans=${spans}
        .viewStartMs=${0}
        .viewEndMs=${10_000}
      ></lr-span-waterfall>
    `)) as LyraSpanWaterfall;
    await el.updateComplete;
    const bars = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="bar"]')];
    expect(bars.length).to.be.greaterThan(0);
    for (const bar of bars) {
      const rect = bar.getBoundingClientRect();
      expect(rect.width, 'painted width').to.be.within(0.01, 1);
      const track = bar.parentElement!.getBoundingClientRect();
      const hit = el.shadowRoot!.elementFromPoint(track.left + 34, rect.top + rect.height / 2);
      expect(hit === bar, 'hit beyond the painted duration').to.equal(true);
      expect(parseFloat(getComputedStyle(bar, '::before').width)).to.be.at.least(36);
      expect(rect.height, `${bar.dataset['id'] ?? ''} height`).to.be.at.least(36);
    }
  });

  it('keeps 36px first and last targets inside a 320px track in LTR and RTL without changing activation', async () => {
    for (const dir of ['ltr', 'rtl'] as const) {
      const container = document.createElement('div');
      container.dir = dir;
      container.style.inlineSize = '320px';
      document.body.append(container);
      try {
        const el = document.createElement('lr-span-waterfall') as LyraSpanWaterfall;
        el.spans = [
          { id: 'first', name: 'First', kind: 'tool', startMs: 0, endMs: 1, status: 'success' },
          { id: 'last', name: 'Last', kind: 'tool', startMs: 999, endMs: 1000, status: 'success' },
        ];
        el.viewStartMs = 0;
        el.viewEndMs = 1000;
        container.append(el);
        await el.updateComplete;
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

        for (const id of ['first', 'last']) {
          const bar = el.shadowRoot!.querySelector<HTMLElement>(`[data-id="${id}"]`)!;
          const track = bar.parentElement as HTMLElement;
          const barRect = bar.getBoundingClientRect();
          const trackRect = track.getBoundingClientRect();
          expect(barRect.width, `${dir} ${id} painted width`).to.be.within(0.01, 1);
          const hitLeft = (dir === 'ltr') === (id === 'first');
          const x = hitLeft ? trackRect.left + 35 : trackRect.right - 35;
          expect(el.shadowRoot!.elementFromPoint(x, barRect.top + barRect.height / 2) === bar).to.equal(true);
          expect(parseFloat(getComputedStyle(bar, '::before').width)).to.be.at.least(36);
          expect(barRect.left, `${dir} ${id} left edge`).to.be.at.least(trackRect.left - 1);
          expect(barRect.right, `${dir} ${id} right edge`).to.be.at.most(trackRect.right + 1);

          const selected = oneEvent(el, 'lr-span-select');
          bar.click();
          const event = (await selected) as CustomEvent<{ spanId: string }>;
          expect(event.detail).to.deep.equal({ spanId: id });
        }
      } finally {
        container.remove();
      }
    }
  });

  it('marks the bar matching activeSpanId with aria-current', async () => {
    const el = (await fixture(
      html`<lr-span-waterfall .spans=${SPANS} active-span-id="llm"></lr-span-waterfall>`,
    )) as LyraSpanWaterfall;
    await el.updateComplete;
    const bar = el.shadowRoot!.querySelector('[data-id="llm"]') as HTMLElement;
    expect(bar.getAttribute('aria-current')).to.equal('true');
    const inactive = el.shadowRoot!.querySelector('[data-id="root"]') as HTMLElement;
    expect(inactive.getAttribute('aria-current')).to.equal('false');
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
    const specialId = 'span\" ] owner';
    const secondSpecialId = 'span two\" ] owner';
    const el = document.createElement('lr-span-waterfall') as LyraSpanWaterfall;
    try {
      window.matchMedia = motionMatchMedia(false);
      ownerWindow.matchMedia = motionMatchMedia(true);
      window.CSS.escape = () => {
        throw new Error('ambient CSS.escape must not be used');
      };
      el.spans = [
        { ...SPANS[0]!, id: specialId },
        { ...SPANS[1]!, id: secondSpecialId },
      ];
      document.body.append(el);
      await el.updateComplete;
      ownerDocument.body.append(ownerDocument.adoptNode(el));
      await el.updateComplete;

      let behavior: ScrollBehavior | undefined;
      const bar = el.shadowRoot!.querySelector('[part="bar"]') as HTMLElement;
      bar.scrollIntoView = ((options?: ScrollIntoViewOptions) => {
        behavior = options?.behavior;
      }) as typeof bar.scrollIntoView;
      el.activeSpanId = specialId;
      await el.updateComplete;
      expect(behavior).to.equal('instant');

      const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
      base.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, composed: true }));
      await el.updateComplete;
      expect((el.shadowRoot!.activeElement as HTMLElement | null)?.dataset['id']).to.equal(secondSpecialId);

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

  it('hides the axis when without-axis is set', async () => {
    const el = (await fixture(html`<lr-span-waterfall .spans=${SPANS} without-axis></lr-span-waterfall>`)) as LyraSpanWaterfall;
    await el.updateComplete;
    expect((el.shadowRoot!.querySelector('[part="axis"]')) == null).to.be.true;
  });

  it('keeps the terminal axis label inside a 256px allocation', async () => {
    const container = document.createElement('div');
    container.style.inlineSize = '256px';
    const el = (await fixture(
      html`<lr-span-waterfall .spans=${SPANS}></lr-span-waterfall>`,
      { parentNode: container },
    )) as LyraSpanWaterfall;
    await el.updateComplete;
    await layoutPassDone();
    const axis = el.shadowRoot!.querySelector<HTMLElement>('[part="axis"]')!;
    const labels = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="tick-label"]')];
    const terminal = labels[labels.length - 1]!;
    const axisRect = axis.getBoundingClientRect();
    const labelRect = terminal.getBoundingClientRect();
    expect(labelRect.right).to.be.at.most(axisRect.right + 1);
    expect(labelRect.left).to.be.at.least(axisRect.left - 1);
  });

  for (const endMs of [1_230_000, 1_330_000]) {
    it(`never paints overlapping or clipped axis labels on a 480px chart spanning ${endMs}ms`, async () => {
      const container = document.createElement('div');
      container.style.inlineSize = '480px';
      const spans: LyraSpan[] = [
        { id: 'a', name: 'long run', kind: 'agent', startMs: 0, endMs, status: 'success' },
      ];
      const el = (await fixture(html`<lr-span-waterfall .spans=${spans}></lr-span-waterfall>`, {
        parentNode: container,
      })) as LyraSpanWaterfall;
      await el.updateComplete;
      await layoutPassDone();
      const axisRect = el.shadowRoot!.querySelector<HTMLElement>('[part="axis"]')!.getBoundingClientRect();
      const shown = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="tick-label"]')]
        .filter((label) => getComputedStyle(label).visibility !== 'hidden')
        .map((label) => label.getBoundingClientRect())
        .sort((a, b) => a.left - b.left);
      expect(shown.length).to.be.greaterThan(1);
      for (let i = 0; i < shown.length; i++) {
        expect(shown[i]!.left).to.be.at.least(axisRect.left - 0.5);
        expect(shown[i]!.right).to.be.at.most(axisRect.right + 0.5);
        if (i > 0) expect(shown[i]!.left).to.be.at.least(shown[i - 1]!.right);
      }
    });
  }

  it('keeps axis labels inside the chart and unoverlapped under dir=rtl', async () => {
    const container = document.createElement('div');
    container.style.inlineSize = '480px';
    container.dir = 'rtl';
    const spans: LyraSpan[] = [
      { id: 'a', name: 'long run', kind: 'agent', startMs: 0, endMs: 1_230_000, status: 'success' },
    ];
    const el = (await fixture(html`<lr-span-waterfall .spans=${spans}></lr-span-waterfall>`, {
      parentNode: container,
    })) as LyraSpanWaterfall;
    await el.updateComplete;
    await layoutPassDone();
    const axisRect = el.shadowRoot!.querySelector<HTMLElement>('[part="axis"]')!.getBoundingClientRect();
    const shown = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="tick-label"]')]
      .filter((label) => getComputedStyle(label).visibility !== 'hidden')
      .map((label) => label.getBoundingClientRect())
      .sort((a, b) => b.right - a.right);
    expect(shown.length).to.be.greaterThan(1);
    for (let i = 0; i < shown.length; i++) {
      expect(shown[i]!.left).to.be.at.least(axisRect.left - 0.5);
      expect(shown[i]!.right).to.be.at.most(axisRect.right + 0.5);
      if (i > 0) expect(shown[i]!.right).to.be.at.most(shown[i - 1]!.left + 0.5);
    }
  });

  for (const dir of ['ltr', 'rtl'] as const) {
    it(`collapses crowded interior tick labels beside an edge-clamped terminal label at 320px (${dir})`, async () => {
      const container = document.createElement('div');
      container.style.inlineSize = '320px';
      container.dir = dir;
      const spans: LyraSpan[] = [
        { id: 'start', name: 'Start', kind: 'tool', startMs: 0, endMs: 1, status: 'success' },
        { id: 'end', name: 'End', kind: 'tool', startMs: 999, endMs: 1000, status: 'success' },
      ];
      const el = (await fixture(
        html`<lr-span-waterfall .spans=${spans} .viewStartMs=${0} .viewEndMs=${1000}></lr-span-waterfall>`,
        { parentNode: container },
      )) as LyraSpanWaterfall;
      await el.updateComplete;
      await layoutPassDone();
      const axisRect = el.shadowRoot!.querySelector<HTMLElement>('[part="axis"]')!.getBoundingClientRect();
      const visible = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="tick-label"]')]
        .filter((label) => !label.hasAttribute('data-collapsed') && getComputedStyle(label).visibility !== 'hidden');
      const texts = visible.map((label) => label.textContent?.trim());
      expect(texts).to.include('0ms');
      expect(texts).to.include('1s');
      expect(texts, '800ms collapses instead of colliding into 1s').to.not.include('800ms');
      const boxes = visible.map((label) => label.getBoundingClientRect()).sort((a, b) => a.left - b.left);
      const fontSize = Number.parseFloat(getComputedStyle(visible[0]!).fontSize);
      for (let index = 0; index < boxes.length; index++) {
        expect(boxes[index]!.left).to.be.at.least(axisRect.left - 0.5);
        expect(boxes[index]!.right).to.be.at.most(axisRect.right + 0.5);
        if (index > 0) {
          expect(boxes[index]!.left - boxes[index - 1]!.right, 'minimum separation gap').to.be.at.least(fontSize);
        }
      }
    });
  }

  it('refits tick labels when their styled width grows without resizing the axis', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="width:480px">
      <style>lr-span-waterfall.large-labels::part(tick-label) { font-size: 32px; }</style>
      <lr-span-waterfall view-end-ms="1230000" .spans=${SPANS}></lr-span-waterfall>
    </div>`);
    const el = wrapper.querySelector('lr-span-waterfall')!;
    const axis = el.shadowRoot!.querySelector<HTMLElement>('[part="axis"]')!;
    const labels = [...axis.querySelectorAll<HTMLElement>('[part="tick-label"]')];
    const visible = () => labels.filter(label => getComputedStyle(label).visibility !== 'hidden');
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    const before = visible().length;
    const axisWidth = axis.getBoundingClientRect().width;
    el.classList.add('large-labels');
    await waitUntil(() => visible().length < before, 'grown labels must trigger fitting');
    expect(axis.getBoundingClientRect().width).to.equal(axisWidth);
    const shown = visible().map(label => label.getBoundingClientRect()).sort((a, b) => a.left - b.left);
    expect(shown.every((label, index) => index === 0 || shown[index - 1]!.right <= label.left + 0.5)).to.equal(true);
  });

  it('shares one bar projection across range repair, rendering, and keyboard navigation', async () => {
    const el = await fixture<LyraSpanWaterfall>(html`<lr-span-waterfall .spans=${SPANS}></lr-span-waterfall>`);
    const runtime = el as unknown as { barGeometry(...args: unknown[]): unknown };
    const geometry = runtime.barGeometry.bind(el);
    let calls = 0;
    runtime.barGeometry = (...args) => { calls++; return geometry(...args); };
    el.viewEndMs = 120;
    await el.updateComplete;
    expect(calls).to.equal(SPANS.length);

    const list = el.shadowRoot!.querySelector('[role="list"]')!;
    list.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    expect(el.shadowRoot!.activeElement?.getAttribute('data-id')).to.equal('search');
    expect(calls).to.equal(SPANS.length);
  });

  it('re-arms the axis observer after a disconnect and reconnect', async () => {
    const container = document.createElement('div');
    container.style.inlineSize = '480px';
    const spans: LyraSpan[] = [
      { id: 'a', name: 'long run', kind: 'agent', startMs: 0, endMs: 1_230_000, status: 'success' },
    ];
    const el = (await fixture(html`<lr-span-waterfall .spans=${spans}></lr-span-waterfall>`, {
      parentNode: container,
    })) as LyraSpanWaterfall;
    await el.updateComplete;
    const host = el.parentNode as HTMLElement;
    host.removeChild(el);
    host.appendChild(el);
    await el.updateComplete;
    const observed = (el as unknown as { observedAxis?: Element }).observedAxis;
    expect(observed === el.shadowRoot!.querySelector('[part="axis"]')).to.equal(true);
    host.style.inlineSize = '300px';
    await waitUntil(() => {
      const axisRect = el.shadowRoot!.querySelector<HTMLElement>('[part="axis"]')!.getBoundingClientRect();
      return [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="tick-label"]')].every(
        (label) => label.getBoundingClientRect().right <= axisRect.right + 0.5
      );
    });
  });

  it('renders lr-empty when spans is empty', async () => {
    const el = (await fixture(html`<lr-span-waterfall></lr-span-waterfall>`)) as LyraSpanWaterfall;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('lr-empty')).to.exist;
  });

  it('registers lr-empty as a side effect of importing lr-span-waterfall.js (regression)', async () => {
    // Importing the *.class.js module alone never calls defineElement -- only the barrel (*.js)
    // does. Rendering an un-registered dependency silently produces a plain, un-upgraded
    // HTMLElement instead of the real component.
    expect(customElements.get('lr-empty')).to.exist;
  });

  it('falls back to the built-in English label and honors a strings override', async () => {
    const el = (await fixture(html`<lr-span-waterfall></lr-span-waterfall>`)) as LyraSpanWaterfall;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Span timeline');
    el.strings = { spanWaterfall: 'Ligne du temps' };
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Ligne du temps');
  });

  it('reverses the running-bar stripe crawl under dir="rtl"', async () => {
    const ltr = (await fixture(html`<lr-span-waterfall .spans=${SPANS}></lr-span-waterfall>`)) as LyraSpanWaterfall;
    await ltr.updateComplete;
    const ltrBar = ltr.shadowRoot!.querySelector('[data-id="llm"]') as HTMLElement; // running -> accent
    expect(getComputedStyle(ltrBar).animationDirection).to.equal('normal');

    // background-position keyframes are physical, so the RTL variant plays the same stripe
    // animation backwards instead of always crawling in the LTR direction.
    const rtl = (await fixture(
      html`<lr-span-waterfall dir="rtl" .spans=${SPANS}></lr-span-waterfall>`,
    )) as LyraSpanWaterfall;
    await rtl.updateComplete;
    const rtlBar = rtl.shadowRoot!.querySelector('[data-id="llm"]') as HTMLElement;
    expect(getComputedStyle(rtlBar).animationDirection).to.equal('reverse');
  });

  it('is accessible', async () => {
    const el = (await fixture(html`<lr-span-waterfall .spans=${SPANS}></lr-span-waterfall>`)) as LyraSpanWaterfall;
    await el.updateComplete;
    await expect(el).to.be.accessible();
  });

  it('keeps the truncation note outside the owned role=list children and passes axe when populated past the limit', async function () {
    this.timeout(30000); // Budget for a heavily loaded multi-browser host; the asserted bounds are unchanged.
    const spans: LyraSpan[] = Array.from({ length: 501 }, (_, index) => ({
      id: `span-${index}`,
      name: `Span ${index}`,
      kind: 'tool',
      startMs: index,
      endMs: index + 1,
      status: 'success',
    }));
    const el = await fixture<LyraSpanWaterfall>(html`
      <lr-span-waterfall .spans=${spans}></lr-span-waterfall>
    `);
    const list = el.shadowRoot!.querySelector('[role="list"]')!;
    const limit = el.shadowRoot!.querySelector('[part="limit"]')!;
    expect(limit.parentElement === list).to.equal(false);
    await expect(el).to.be.accessible();
  });

  it('honors a programmatic accessibleLabel binding on the owned list', async () => {
    const el = await fixture<LyraSpanWaterfall>(html`
      <lr-span-waterfall .accessibleLabel=${'Deployment trace'}></lr-span-waterfall>
    `);
    expect(el.shadowRoot!.querySelector('[role="list"]')!.getAttribute('aria-label')).to.equal('Deployment trace');
  });

  describe('--lr-span-waterfall-row-active-bg', () => {
    const activeFixture = async (): Promise<LyraSpanWaterfall> => {
      const el = (await fixture(
        html`<lr-span-waterfall .spans=${SPANS} .activeSpanId=${'root'}></lr-span-waterfall>`,
      )) as LyraSpanWaterfall;
      await el.updateComplete;
      return el;
    };

    it('retints only the active row via the cssprop', async () => {
      const el = await activeFixture();
      el.style.setProperty('--lr-span-waterfall-row-active-bg', 'rgb(10, 20, 30)');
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
      el.style.setProperty('--lr-span-waterfall-row-active-bg', 'var(--lr-color-brand-quiet)');
      expect(getComputedStyle(active).backgroundColor).to.equal(unset);
    });

    it('is accessible with an active row', async () => {
      const el = await activeFixture();
      await expect(el).to.be.accessible();
    });
  });

  it('exposes component-scoped hooks for every status bar tone', async () => {
    const statusSpans: LyraSpan[] = [
      { id: 'ok', name: 'ok', kind: 'tool', status: 'success', startMs: 0, endMs: 1 },
      { id: 'bad', name: 'bad', kind: 'tool', status: 'error', startMs: 1, endMs: 2 },
      { id: 'deny', name: 'deny', kind: 'tool', status: 'denied', startMs: 2, endMs: 3 },
      { id: 'wait', name: 'wait', kind: 'tool', status: 'pending', startMs: 3, endMs: 4 },
    ];
    const el = (await fixture(html`
      <lr-span-waterfall
        style="
          --lr-span-waterfall-success-color: rgb(1, 2, 3);
          --lr-span-waterfall-error-color: rgb(4, 5, 6);
          --lr-span-waterfall-denied-color: rgb(7, 8, 9);
          --lr-span-waterfall-pending-border-color: rgb(10, 11, 12);
        "
        .spans=${statusSpans}
      ></lr-span-waterfall>
    `)) as LyraSpanWaterfall;
    expect(getComputedStyle(el.shadowRoot!.querySelector('[data-id="ok"]')!).backgroundColor).to.equal('rgb(1, 2, 3)');
    expect(getComputedStyle(el.shadowRoot!.querySelector('[data-id="bad"]')!).backgroundColor).to.equal('rgb(4, 5, 6)');
    expect(getComputedStyle(el.shadowRoot!.querySelector('[data-id="deny"]')!).backgroundColor).to.equal('rgb(7, 8, 9)');
    expect(getComputedStyle(el.shadowRoot!.querySelector('[data-id="wait"]' )!).borderTopColor).to.equal(
      'rgb(10, 11, 12)',
    );
  });
});

it('drops invalid span timestamps before they can poison otherwise valid geometry', async () => {
  const el = (await fixture(html`
    <lr-span-waterfall
      .spans=${[
        { id: 'valid', name: 'Valid', kind: 'tool', status: 'success', startMs: 0, endMs: 10 },
        { id: 'invalid', name: 'Invalid', kind: 'tool', status: 'error', startMs: Number.NaN, endMs: Infinity },
      ]}
    ></lr-span-waterfall>
  `)) as LyraSpanWaterfall;
  expect(el.shadowRoot!.querySelectorAll('[part="bar"]').length).to.equal(1);
  expect(el.shadowRoot!.innerHTML).to.not.include('NaN');
  expect(el.shadowRoot!.innerHTML).to.not.include('Infinity');
});

it('renders an incomplete span with the Incomplete label and a neutral tone', async () => {
  const el = (await fixture(html`
    <lr-span-waterfall
      .spans=${[{ id: 't', name: 'search', kind: 'tool', status: 'incomplete', startMs: 0, endMs: 40 } satisfies LyraSpan]}
    ></lr-span-waterfall>
  `)) as LyraSpanWaterfall;
  const bar = el.shadowRoot!.querySelector('[data-id="t"]') as HTMLButtonElement;
  const status = el.shadowRoot!.querySelector('[part="status-text"]') as HTMLElement;
  expect(bar.getAttribute('data-status')).to.equal('incomplete');
  expect(bar.getAttribute('data-tone')).to.equal('neutral');
  expect(bar.getAttribute('aria-label')).to.include('Incomplete');
  expect(status.textContent).to.equal('Incomplete');
  el.strings = { statusIncomplete: 'Inachevé' };
  await el.updateComplete;
  expect(bar.getAttribute('aria-label')).to.include('Inachevé');
  expect(status.textContent).to.equal('Inachevé');
});

it('normalizes foreign runtime enum values before rendering and focusing a span', async () => {
  const el = (await fixture(html`
    <lr-span-waterfall
      .spans=${[
        {
          id: 'foreign',
          name: 'Foreign enum',
          kind: 99,
          status: 42,
          startMs: 0,
          endMs: 10,
        } as unknown as LyraSpan,
      ]}
    ></lr-span-waterfall>
  `)) as LyraSpanWaterfall;
  const bar = el.shadowRoot!.querySelector('[data-id="foreign"]') as HTMLButtonElement;
  const status = el.shadowRoot!.querySelector('[part="status-text"]') as HTMLElement;

  expect(bar.getAttribute('data-tone')).to.equal('neutral');
  expect(bar.getAttribute('data-status')).to.equal('unknown');
  expect(bar.getAttribute('aria-label')).to.include('Other');
  expect(status.getAttribute('data-status')).to.equal('unknown');
  expect(status.textContent).to.equal('Unknown');
  expect(bar.getAttribute('aria-label')).to.include('Unknown');
});

it('keeps a tabbable row when activeSpanId is dangling', async () => {
  const el = (await fixture(html`
    <lr-span-waterfall
      active-span-id="missing"
      .spans=${[{ id: 'valid', name: 'Valid', kind: 'tool', status: 'success', startMs: 0, endMs: 10 }]}
    ></lr-span-waterfall>
  `)) as LyraSpanWaterfall;
  expect(el.shadowRoot!.querySelectorAll('[part="bar"][tabindex="0"]').length).to.equal(1);
});

it('keeps a rendered bar tabbable when activeSpanId names a raw span filtered out by invalid geometry', async () => {
  const el = (await fixture(html`
    <lr-span-waterfall
      active-span-id="invalid"
      .spans=${[
        { id: 'invalid', name: 'Invalid', kind: 'tool', status: 'error', startMs: Number.NaN },
        { id: 'valid', name: 'Valid', kind: 'tool', status: 'success', startMs: 0, endMs: 10 },
      ]}
    ></lr-span-waterfall>
  `)) as LyraSpanWaterfall;
  expect(el.shadowRoot!.querySelectorAll('[part="bar"][tabindex="0"]').length).to.equal(1);
  expect(el.shadowRoot!.querySelector('[part="bar"][tabindex="0"]')!.getAttribute('data-id')).to.equal('valid');
});

it('deduplicates provider ids first-wins and bounds the shared projection with a visible notice', async () => {
  const duplicate = await fixture<LyraSpanWaterfall>(html`
    <lr-span-waterfall
      .spans=${[
        { id: 'same', name: 'first', kind: 'tool', status: 'success', startMs: 0, endMs: 1 },
        { id: 'same', name: 'second', kind: 'tool', status: 'error', startMs: 1, endMs: 2 },
      ]}
    ></lr-span-waterfall>
  `);
  expect(duplicate.shadowRoot!.querySelectorAll('[data-id="same"]')).to.have.length(1);
  expect(duplicate.shadowRoot!.querySelector('[part="name"]')!.textContent).to.equal('first');
  expect(duplicate.shadowRoot!.querySelectorAll('[part="bar"][tabindex="0"]')).to.have.length(1);

  const spans = Array.from({ length: 501 }, (_, index) => ({
    id: `span-${index}`,
    name: `Span ${index}`,
    kind: 'tool' as const,
    status: 'success' as const,
    startMs: index,
    endMs: index + 1,
  }));
  const bounded = await fixture<LyraSpanWaterfall>(html`
    <lr-span-waterfall
      .spans=${spans}
      .strings=${{ spanWaterfallLimit: 'Showing at most {shown} spans' }}
    ></lr-span-waterfall>
  `);
  expect(bounded.shadowRoot!.querySelectorAll('[part="row"]')).to.have.length(500);
  expect(bounded.shadowRoot!.querySelector('[part="limit"]')!.textContent).to.equal('Showing at most 500 spans');
});

it('announces when a live trace first crosses the bounded projection limit', async () => {
  const spans: LyraSpan[] = Array.from({ length: 501 }, (_, index) => ({
    id: `span-${index}`,
    name: `Span ${index}`,
    kind: 'tool',
    status: 'success',
    startMs: index,
    endMs: index + 1,
  }));
  const el = await fixture<LyraSpanWaterfall>(html`
    <lr-span-waterfall
      .spans=${spans.slice(0, 500)}
      .strings=${{ spanWaterfallLimit: 'Limited to {shown} trace spans' }}
    ></lr-span-waterfall>
  `);
  const sink = document.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`)!;
  expect(sink.childElementCount).to.equal(0);

  el.spans = spans;
  await el.updateComplete;

  expect(sink.lastElementChild?.textContent).to.equal('Limited to 500 trace spans');
});

it('formats visible and announced projection limits in the effective numbering system', async () => {
  const spans: LyraSpan[] = Array.from({ length: 501 }, (_, index) => ({
    id: `span-${index}`,
    name: `Span ${index}`,
    kind: 'tool',
    status: 'success',
    startMs: index,
    endMs: index + 1,
  }));
  const el = await fixture<LyraSpanWaterfall>(html`
    <lr-span-waterfall
      lang="ar-EG"
      .spans=${spans.slice(0, 500)}
      .strings=${{ spanWaterfallLimit: 'Limited to {shown} spans' }}
    ></lr-span-waterfall>
  `);
  const sink = document.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`)!;
  const before = sink.childElementCount;
  const formatted = new Intl.NumberFormat('ar-EG').format(500);

  el.spans = spans;
  await el.updateComplete;

  expect(el.shadowRoot!.querySelector('[part="limit"]')!.textContent).to.equal(`Limited to ${formatted} spans`);
  expect(sink.childElementCount).to.equal(before + 1);
  expect(sink.lastElementChild?.textContent).to.equal(`Limited to ${formatted} spans`);
});

it('reserves an active span beyond the shared 500-row projection boundary', async () => {
  const spans: LyraSpan[] = Array.from({ length: 501 }, (_, index) => ({
    id: `span-${index}`,
    name: `Span ${index}`,
    kind: 'tool',
    status: 'success',
    startMs: index,
    endMs: index + 1,
  }));
  const el = await fixture<LyraSpanWaterfall>(html`
    <lr-span-waterfall .spans=${spans} .activeSpanId=${'span-500'}></lr-span-waterfall>
  `);

  expect(el.shadowRoot!.querySelectorAll('[part="row"]')).to.have.length(500);
  expect(el.shadowRoot!.querySelector('[data-id="span-500"]')?.getAttribute('aria-current')).to.equal('true');
});

it('keeps wholly out-of-window bars hidden and moves the roving stop to a visible bar', async () => {
  const el = await fixture<LyraSpanWaterfall>(html`
    <lr-span-waterfall
      view-start-ms="0"
      view-end-ms="50"
      .spans=${[
        { id: 'outside', name: 'Outside', kind: 'tool', status: 'success', startMs: 100, endMs: 110 },
        { id: 'inside', name: 'Inside', kind: 'tool', status: 'success', startMs: 10, endMs: 20 },
      ]}
    ></lr-span-waterfall>
  `);
  const outside = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-id="outside"]')!;
  const inside = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-id="inside"]')!;
  expect(outside.hidden).to.be.true;
  expect(outside.tabIndex).to.equal(-1);
  expect(getComputedStyle(outside).display).to.equal('none');
  expect(inside.hidden).to.be.false;
  expect(inside.tabIndex).to.equal(0);
});

it('renders a bounded finite axis at extreme finite public bounds', async () => {
  const el = await fixture<LyraSpanWaterfall>(html`
    <lr-span-waterfall
      .viewStartMs=${Number.MAX_VALUE}
      .viewEndMs=${Number.MAX_VALUE}
      .spans=${[{ id: 'edge', name: 'Edge', kind: 'tool', status: 'success', startMs: Number.MAX_VALUE }]}
    ></lr-span-waterfall>
  `);
  const ticks = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="tick"]')];
  expect(ticks.length).to.be.at.most(8);
  expect(ticks.every((tick) => !(tick.getAttribute('style') ?? '').includes('Infinity'))).to.be.true;
});

it('aligns the ruler and bar track in wide, narrow, LTR, and RTL allocations', async () => {
  for (const [width, dir] of [[640, 'ltr'], [320, 'ltr'], [640, 'rtl'], [320, 'rtl']] as const) {
    const container = document.createElement('div');
    container.style.inlineSize = `${width}px`;
    container.dir = dir;
    const el = await fixture<LyraSpanWaterfall>(html`
      <lr-span-waterfall
        .spans=${[{ id: `${width}-${dir}`, name: 'Span', kind: 'tool', status: 'success', startMs: 0, endMs: 10 }]}
      ></lr-span-waterfall>
    `, { parentNode: container });
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const axis = el.shadowRoot!.querySelector<HTMLElement>('[part="axis"]')!.getBoundingClientRect();
    const track = el.shadowRoot!.querySelector<HTMLElement>('[part="bar-track"]')!.getBoundingClientRect();
    const delta = dir === 'rtl' ? Math.abs(axis.right - track.right) : Math.abs(axis.left - track.left);
    expect(delta, `${width}px ${dir}`).to.be.lessThan(1);
  }
});

it('formats durations with the effective locale', async () => {
  const el = (await fixture(html`
    <lr-span-waterfall
      lang="de-DE"
      without-axis
      .spans=${[{ id: 'valid', name: 'Valid', kind: 'tool', status: 'success', startMs: 0, endMs: 2500 }]}
    ></lr-span-waterfall>
  `)) as LyraSpanWaterfall;
  // Locale-aware number, library's own terse "{value}s" template (matches lr-trace-tree/
  // lr-tool-call-chip) -- not the browser's own Intl unit CLDR text ("2,5 Sek.").
  expect(el.shadowRoot!.querySelector('[part="duration"]')!.textContent).to.equal('2,5s');
});

it('routes duration text through the shared duration helper and this.localize() so a strings override reaches it (regression)', async () => {
  const el = (await fixture(html`
    <lr-span-waterfall
      without-axis
      .spans=${[{ id: 'valid', name: 'Valid', kind: 'tool', status: 'success', startMs: 0, endMs: 2500 }]}
    ></lr-span-waterfall>
  `)) as LyraSpanWaterfall;
  expect(el.shadowRoot!.querySelector('[part="duration"]')!.textContent).to.equal('2.5s');
  el.strings = { durationSeconds: '{value} seconds' };
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="duration"]')!.textContent).to.equal('2.5 seconds');
});

describe('lr-span-waterfall trace extent past the render cap', () => {
  it('scales the axis to the whole trace, not just the spans that fit under the render cap', async () => {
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
    const el = (await fixture(
      html`<lr-span-waterfall .spans=${spans}></lr-span-waterfall>`,
    )) as LyraSpanWaterfall;
    await el.updateComplete;

    const bars = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="bar"]')];
    expect(bars.length, 'the row projection stays capped').to.equal(MAX_RENDERED_LYRA_SPANS);
    expect(
      bars[0]!.style.getPropertyValue('--_lr-span-waterfall-width'),
      'a 1s span in a 10s trace occupies a tenth of the track, not all of it',
    ).to.equal('10%');
    const tickLabels = [...el.shadowRoot!.querySelectorAll('[part="tick-label"]')].map(
      (tick) => tick.textContent?.trim() ?? '',
    );
    expect(
      tickLabels.some((label) => label.includes('10')),
      `the axis still runs to the full trace duration (ticks: ${tickLabels.join(', ')})`,
    ).to.equal(true);
  });
});

describe('lr-span-waterfall remediation', () => {
  it('names a bar with its start offset and no longer announces each focus move through a live region', async () => {
    const el = await fixture<LyraSpanWaterfall>(html`<lr-span-waterfall .spans=${SPANS}></lr-span-waterfall>`);
    expect(el.shadowRoot!.querySelector('[data-id="search"]')!.getAttribute('aria-label')).to.contain('10ms');
    expect(el.shadowRoot!.querySelector('lr-live-region') === null).to.equal(true);
  });

  it('keeps a bar on its own span when an earlier span is inserted', async () => {
    const el = await fixture<LyraSpanWaterfall>(html`<lr-span-waterfall .spans=${SPANS}></lr-span-waterfall>`);
    const before = el.shadowRoot!.querySelector('[data-id="llm"]');
    el.spans = [{ id: 'early', name: 'Early', kind: 'tool', startMs: 1, endMs: 2, status: 'success' }, ...SPANS];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[data-id="llm"]') === before).to.equal(true);
  });

  it('re-fits axis labels only when the ticks change, not on every same-data re-bind', async () => {
    const el = await fixture<LyraSpanWaterfall>(html`<lr-span-waterfall .spans=${SPANS}></lr-span-waterfall>`);
    await layoutPassDone();
    const internals = el as unknown as { fitAxisLabels: () => (() => void) | undefined };
    const original = internals.fitAxisLabels.bind(el);
    let fits = 0;
    internals.fitAxisLabels = () => { fits++; return original(); };
    el.spans = [...SPANS];
    await el.updateComplete;
    await layoutPassDone();
    expect(fits).to.equal(0);
    el.spans = [...SPANS, { id: 'late', name: 'Late', kind: 'tool', startMs: 900, endMs: 1000, status: 'success' }];
    await el.updateComplete;
    await layoutPassDone();
    expect(fits).to.equal(1);
  });

  it('keeps the active row\'s status and duration at full text strength on the brand tint', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="inline-size: 400px"><lr-span-waterfall .spans=${SPANS} active-span-id="search"></lr-span-waterfall></div>`);
    const el = wrapper.querySelector('lr-span-waterfall')!;
    const row = el.shadowRoot!.querySelector('[part="row"][data-active]')!;
    const name = getComputedStyle(row.querySelector('[part="name"]')!).color;
    expect(getComputedStyle(row.querySelector('[part="duration"]')!).color).to.equal(name);
    expect(getComputedStyle(row.querySelector('[part="status-text"]')!).color).to.equal(name);
  });
});

describe('lr-span-waterfall label', () => {
  it('uses an explicitly empty label verbatim, like lr-trace-tree', async () => {
    const el = await fixture<LyraSpanWaterfall>(html`<lr-span-waterfall label="" .spans=${SPANS}></lr-span-waterfall>`);
    expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('');
  });
});


it('does not recreate axis observation when a pending update completes detached', async () => {
  const el = await fixture<LyraSpanWaterfall>(html`<lr-span-waterfall style="width:480px" .spans=${SPANS}></lr-span-waterfall>`);
  const state = el as unknown as { axisObserver?: ResizeObserver; observedAxis?: Element };
  await waitUntil(() => state.axisObserver !== undefined);
  const parent = el.parentNode!;
  el.spans = [{ id: 'latest', name: 'Latest span', kind: 'agent', startMs: 0, endMs: 1_230_000, status: 'success' }];
  el.remove();
  await el.updateComplete;
  expect(state.axisObserver === undefined, 'detached update must not recreate axis observation').to.equal(true);
  expect(state.observedAxis === undefined).to.equal(true);
  parent.appendChild(el);
  await waitUntil(() => state.axisObserver !== undefined);
  el.style.width = '300px';
  await waitUntil(() => {
    const axis = el.shadowRoot!.querySelector<HTMLElement>('[part="axis"]')!;
    const bounds = axis.getBoundingClientRect();
    const labels = [...axis.querySelectorAll<HTMLElement>('[part="tick-label"]')]
      .filter(label => !label.hasAttribute('data-collapsed'));
    return bounds.width > 0 && labels.length > 1 && labels.every(label => {
      const rect = label.getBoundingClientRect();
      return rect.left >= bounds.left - 0.5 && rect.right <= bounds.right + 0.5;
    });
  }, 'reconnected axis should fit the latest span extent after resizing');
  expect(el.spans[0]?.id).to.equal('latest');
});


it('rejects a retired geometry observer after adoption into a new owner window', async () => {
  const iframe = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
  const nextWindow = iframe.contentWindow! as Window & typeof globalThis;
  const records: Array<{ callback: ResizeObserverCallback; observer: ResizeObserver; owner: Window }> = [];
  const original = window.ResizeObserver;
  const nextOriginal = nextWindow.ResizeObserver;
  const instrument = (owner: Window, Constructor: typeof ResizeObserver): typeof ResizeObserver =>
    class extends Constructor {
      constructor(callback: ResizeObserverCallback) {
        super(callback);
        records.push({ callback, observer: this, owner });
      }
    };
  window.ResizeObserver = instrument(window, original);
  nextWindow.ResizeObserver = instrument(nextWindow, nextOriginal);
  let el: LyraSpanWaterfall | undefined;
  try {
    el = await fixture<LyraSpanWaterfall>(html`<lr-span-waterfall .spans=${SPANS}></lr-span-waterfall>`);
    const state = el as unknown as { axisObserver?: ResizeObserver; geometryFrame?: number };
    await waitUntil(() => state.axisObserver !== undefined);
    const retired = records.find(record => record.observer === state.axisObserver)!;
    iframe.contentDocument!.adoptNode(el);
    iframe.contentDocument!.body.append(el);
    await el.updateComplete;
    await waitUntil(() => state.axisObserver !== undefined && state.axisObserver !== retired.observer);
    await new Promise<void>((resolve) => nextWindow.requestAnimationFrame(() => nextWindow.requestAnimationFrame(() => resolve())));
    await layoutPassDone(iframe.contentDocument!);
    const current = records.find(record => record.observer === state.axisObserver)!;
    expect(current.owner === nextWindow).to.equal(true);
    const target = el.shadowRoot!.querySelector<HTMLElement>('[part="axis"]')!;
    let measurements = 0;
    const originalRect = target.getBoundingClientRect;
    target.getBoundingClientRect = () => { measurements++; return originalRect.call(target); };
    try {
      retired.callback([], retired.observer);
      await layoutPassDone(iframe.contentDocument!);
      expect(measurements, 'retired observer must not fit the adopted axis').to.equal(0);
      current.callback([], current.observer);
      await layoutPassDone(iframe.contentDocument!);
      expect(measurements, 'current owner observer must still fit labels').to.be.greaterThan(0);
    } finally {
      target.getBoundingClientRect = originalRect;
    }
  } finally {
    el?.remove();
    window.ResizeObserver = original;
    nextWindow.ResizeObserver = nextOriginal;
  }
});

it('shows status text and duration at a wide container width', async () => {
  const el = (await fixture(html`
    <div style="inline-size: 900px"><lr-span-waterfall .spans=${SPANS}></lr-span-waterfall></div>
  `)).querySelector('lr-span-waterfall') as LyraSpanWaterfall;
  await el.updateComplete;
  const status = el.shadowRoot!.querySelector<HTMLElement>('[part="status-text"]')!;
  expect(getComputedStyle(status.parentElement!).display).to.not.equal('none');
  expect(status.getBoundingClientRect().width).to.be.greaterThan(0);
});

describe('lr-span-waterfall style-src CSP', () => {
  it('places bars and ticks without inline style attribute writes (style-src CSP)', async () => {
    let el!: LyraSpanWaterfall;
    const writes = await recordInlineStyleWrites(async () => {
      el = await fixture<LyraSpanWaterfall>(html`<lr-span-waterfall .spans=${SPANS.slice(0, 2)}></lr-span-waterfall>`);
      await el.updateComplete;
      el.spans = SPANS;
      await el.updateComplete;
    });
    expect(writes).to.deep.equal([]);
    const root = el.shadowRoot!.querySelector<HTMLElement>('[part~="bar"]')!;
    expect([root.style.getPropertyValue('--_lr-span-waterfall-start'), root.style.getPropertyValue('--_lr-span-waterfall-width')])
      .to.deep.equal(['0%', '100%']);
    const ticks = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="tick"]')];
    expect(ticks.length).to.be.greaterThan(0);
    expect(ticks.every((tick) => tick.style.getPropertyValue('inset-inline-start').endsWith('%'))).to.equal(true);
  });
});

it('keeps legacy bar click and focus handlers active after assigning undefined to treeSource', async () => {
  const el = await fixture<LyraSpanWaterfall>(html`<lr-span-waterfall .spans=${SPANS}></lr-span-waterfall>`);
  await el.updateComplete;
  el.treeSource = undefined;
  await el.updateComplete;

  const llmBar = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-id="llm"]')!;
  const searchBar = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-id="search"]')!;
  const selected = oneEvent(el, 'lr-span-select');
  llmBar.click();
  expect((await selected).detail).to.deep.equal({ spanId: 'llm' });
  expect(llmBar.getAttribute('tabindex')).to.equal('0');

  await focusByKeyboard(searchBar);
  expect(searchBar.getAttribute('tabindex')).to.equal('0');
  expect(llmBar.getAttribute('tabindex')).to.equal('-1');
});

it('sets aria-current and data-active declaratively on newly mounted provider rows', async () => {
  const total = 40;
  let projects = 0;
  const makeRow = (index: number): LyraHierarchyRow<LyraSpan> => {
    const key = `span${index}`;
    return {
      key,
      value: { id: key, name: key, kind: 'tool', status: 'success', startMs: index * 2, endMs: index * 2 + 1 },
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
        summary: { startMs: 0, endMs: 100 },
        rows: {
          count: total,
          keyAt: (index: number) => `span${index}`,
          indexOfKey: (key: string | number) => (/^span\d+$/.test(String(key)) ? Number(String(key).slice(4)) : -1),
          itemAt: (index: number) => makeRow(index),
        },
      };
    },
  };
  const el = await fixture<LyraSpanWaterfall>(
    html`<lr-span-waterfall active-span-id="span30" .treeSource=${source}></lr-span-waterfall>`,
  );
  await waitUntil(
    () => projects >= 2
      && el.shadowRoot!.querySelector('[role="tree"]')?.getAttribute('aria-busy') === 'false'
      && Boolean(el.shadowRoot!.querySelector('[data-source-key="span0"]')),
    'initial provider window mounts and initial reveal settles',
  );
  const firstRow = el.shadowRoot!.querySelector<HTMLElement>('[data-source-key="span0"]')!;
  expect(firstRow.getAttribute('aria-current')).to.equal('false');
  expect(firstRow.hasAttribute('data-active')).to.equal(false);
  expect(el.shadowRoot!.querySelector('[data-source-key="span30"]') === null).to.equal(true);

  el.style.blockSize = '2400px';
  el.shadowRoot!.querySelector<HTMLElement>('[role="tree"]')!.style.blockSize = '2400px';
  await waitUntil(
    () => Boolean(el.shadowRoot!.querySelector('[data-source-key="span30"]'))
      && Boolean(el.shadowRoot!.querySelector('[data-source-key="span31"]')),
    'newly mounted provider rows appear after growing the viewport',
  );

  const activeRow = el.shadowRoot!.querySelector<HTMLElement>('[data-source-key="span30"]')!;
  const inactiveRow = el.shadowRoot!.querySelector<HTMLElement>('[data-source-key="span31"]')!;
  expect(activeRow.getAttribute('aria-current')).to.equal('true');
  expect(activeRow.hasAttribute('data-active')).to.equal(true);
  expect(inactiveRow.getAttribute('aria-current')).to.equal('false');
  expect(inactiveRow.hasAttribute('data-active')).to.equal(false);

  el.activeSpanId = 'span31';
  await el.updateComplete;
  await waitUntil(
    () => el.shadowRoot!.querySelector('[data-source-key="span31"]')?.getAttribute('aria-current') === 'true'
      && el.shadowRoot!.querySelector('[role="tree"]')?.getAttribute('aria-busy') === 'false',
    'updating activeSpanId refreshes declarative current state on mounted rows',
  );
  expect(el.shadowRoot!.querySelector('[data-source-key="span31"]')!.hasAttribute('data-active')).to.equal(true);
  expect(el.shadowRoot!.querySelector('[data-source-key="span30"]')!.getAttribute('aria-current')).to.equal('false');
  expect(el.shadowRoot!.querySelector('[data-source-key="span30"]')!.hasAttribute('data-active')).to.equal(false);
});

it('filters axis ticks to the active view window and positions each tick at its true offset', async () => {
  const parseLabelMs = (label: string): number => {
    const normalized = label.replace(/,/g, '').trim();
    if (normalized.endsWith('ms')) return Number(normalized.slice(0, -2));
    if (normalized.endsWith('s')) return Number(normalized.slice(0, -1)) * 1000;
    return Number.NaN;
  };

  for (const [endMs, expectedTicks] of [
    [560, [0, 100, 200, 300, 400, 500]],
    [1_330_000, [0, 200_000, 400_000, 600_000, 800_000, 1_000_000, 1_200_000]],
  ] as const) {
    const el = await fixture<LyraSpanWaterfall>(html`
      <lr-span-waterfall
        lang="en"
        .spans=${[{ id: 'run', name: 'Run', kind: 'agent', startMs: 0, endMs, status: 'success' } satisfies LyraSpan]}
      ></lr-span-waterfall>
    `);
    await el.updateComplete;
    const ticks = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="tick"]')];
    const values = ticks.map((tick) => parseLabelMs(tick.querySelector('[part="tick-label"]')!.textContent ?? ''));
    expect(values, `ticks for [0, ${endMs}]`).to.deep.equal([...expectedTicks]);
    ticks.forEach((tick, index) => {
      const t = values[index]!;
      expect(t).to.be.at.least(0);
      expect(t).to.be.at.most(endMs);
      const offset = tick.style.getPropertyValue('inset-inline-start');
      expect(offset.endsWith('%'), offset).to.equal(true);
      expect(Number.parseFloat(offset)).to.be.closeTo((t / endMs) * 100, 1e-4);
    });
  }
});

it('suppresses the native button outline on keyboard focus so only the ::before focus ring paints', async () => {
  const el = await fixture<LyraSpanWaterfall>(html`<lr-span-waterfall .spans=${SPANS}></lr-span-waterfall>`);
  await el.updateComplete;
  const bar = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-id="search"]')!;
  await focusByKeyboard(bar);
  expect(bar.matches(':focus-visible')).to.equal(true);
  expect(getComputedStyle(bar).outlineStyle).to.equal('none');
  expect(getComputedStyle(bar, '::before').outlineStyle).to.equal('solid');
});

it('batches axis-label geometry reads ahead of attribute writes and coalesces ResizeObserver bursts', async () => {
  const OriginalRO = window.ResizeObserver;
  const callbacks: ResizeObserverCallback[] = [];
  window.ResizeObserver = class StubResizeObserver {
    constructor(callback: ResizeObserverCallback) { callbacks.push(callback); }
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  } as unknown as typeof ResizeObserver;
  const order: Array<'read' | 'write'> = [];
  const origGetComputedStyle = window.getComputedStyle;
  let el: LyraSpanWaterfall | undefined;
  let axis: HTMLElement | null = null;
  let ticks: HTMLElement[] = [];
  try {
    el = await fixture<LyraSpanWaterfall>(html`
      <lr-span-waterfall style="display:block;inline-size:280px" .spans=${SPANS}></lr-span-waterfall>
    `);
    await el.updateComplete;
    await layoutPassDone();
    axis = el.shadowRoot!.querySelector<HTMLElement>('[part="axis"]');
    ticks = Array.from(el.shadowRoot!.querySelectorAll<HTMLElement>('[part="tick"]'));
    expect(axis).to.not.equal(null);
    expect(ticks.length).to.be.greaterThan(1);

    const origAxisRect = axis!.getBoundingClientRect.bind(axis);
    axis!.getBoundingClientRect = () => {
      order.push('read');
      return origAxisRect();
    };
    window.getComputedStyle = ((target: Element, pseudo?: string | null) => {
      if (target === axis || ticks.includes(target as HTMLElement)) order.push('read');
      return origGetComputedStyle.call(window, target, pseudo);
    }) as typeof window.getComputedStyle;
    for (const tick of ticks) {
      const label = tick.querySelector<HTMLElement>('[part="tick-label"]')!;
      const origLabelRect = label.getBoundingClientRect.bind(label);
      label.getBoundingClientRect = () => {
        order.push('read');
        return origLabelRect();
      };
      const origSetAttr = tick.setAttribute.bind(tick);
      const origRemoveAttr = tick.removeAttribute.bind(tick);
      tick.setAttribute = (name: string, value: string): void => {
        if (name === 'data-fit' || name === 'data-collapsed') order.push('write');
        origSetAttr(name, value);
      };
      tick.removeAttribute = (name: string): void => {
        if (name === 'data-fit' || name === 'data-collapsed') order.push('write');
        origRemoveAttr(name);
      };
      tick.removeAttribute('data-fit');
      tick.removeAttribute('data-collapsed');
    }
    order.length = 0;

    // Trigger a burst of ResizeObserver notifications in one turn.
    for (let burst = 0; burst < 4; burst += 1) {
      for (const cb of callbacks) cb([], {} as ResizeObserver);
    }
    await layoutPassDone();
    const axisReads = order.filter((step) => step === 'read').length;
    expect(axisReads).to.be.greaterThan(0);
    // Single pass over the axis instead of 4x burst work.
    expect(axisReads).to.be.at.most(ticks.length * 2 + 2);
    const firstWrite = order.indexOf('write');
    if (firstWrite !== -1) {
      expect(order.lastIndexOf('read'), 'all axis reads precede any data-fit/data-collapsed write').to.be.lessThan(firstWrite);
    }
  } finally {
    window.getComputedStyle = origGetComputedStyle;
    window.ResizeObserver = OriginalRO;
  }
});
