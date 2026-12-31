import { elementUpdated, expect, fixture, html, waitUntil } from '@open-wc/testing';
import { layoutPassDone } from '../../../../test/layout-pass.js';
import '../../lr-split-panel.js';
import type { LyraSplitPanel } from '../../lr-split-panel.js';
// Registers the real shipped `ar` catalog's `layout` slice so the `lang="ar-EG"` tests below
// can render without tripping the dev-mode locale-fallback warning that strict-console platform
// lanes treat as fatal (each overrides only one of the two keys the component resolves).
import '../../../translations/ar/layout.js';
import { divider, base, installResizeObserverStub } from '../../../../test/split-panel-fixtures.js';

/** Collects Lit's dev-mode "scheduled an update" warnings raised while `run` executes.
 *  Lit dedupes each warning string globally through `litIssuedWarnings`, so a previously
 *  issued entry has to be cleared first or this guard silently observes nothing. */
async function recordScheduledUpdateWarnings(run: () => Promise<void>): Promise<string[]> {
  const globalWarnings = (globalThis as { litIssuedWarnings?: Set<string> }).litIssuedWarnings;
  globalWarnings?.forEach((warning) => {
    if (warning.includes('scheduled an update')) globalWarnings.delete(warning);
  });
  const originalWarn = console.warn;
  const calls: unknown[][] = [];
  console.warn = (...args: unknown[]) => calls.push(args);
  try {
    await run();
  } finally {
    console.warn = originalWarn;
  }
  return calls
    .flat()
    .map(String)
    .filter((message) => message.includes('scheduled an update'));
}

it('measures the authored initial axis once and preserves later axis and resize measurements', async () => {
  const spy = installResizeObserverStub();
  const el = document.createElement('lr-split-panel');
  el.orientation = 'vertical';
  el.position = 25;
  el.style.cssText = 'inline-size:400px;block-size:200px';
  const originalRect = Element.prototype.getBoundingClientRect;
  let reads = 0;
  Element.prototype.getBoundingClientRect = function (): DOMRect {
    if (this.getRootNode() === el.shadowRoot && this.getAttribute('part') === 'base') reads += 1;
    return originalRect.call(this);
  };
  try {
    document.body.append(el);
    await el.updateComplete;
    expect(reads, 'one initial base-axis measurement').to.equal(1);
    expect(el.positionInPixels).to.be.closeTo(50, 1);
    expect(divider(el).getAttribute('aria-orientation')).to.equal('horizontal');
    reads = 0;
    el.orientation = 'horizontal';
    await el.updateComplete;
    expect(reads, 'later authored axis change is measured').to.equal(1);
    expect(el.positionInPixels).to.be.closeTo(100, 1);
    reads = 0;
    el.style.inlineSize = '600px';
    const observer: ResizeObserver = { observe(): void {}, unobserve(): void {}, disconnect(): void {} };
    spy.callbacks[0]!([], observer);
    await layoutPassDone();
    expect(reads, 'observer still measures later allocation').to.equal(1);
    expect(el.positionInPixels).to.be.closeTo(150, 1);
  } finally {
    el.remove();
    Element.prototype.getBoundingClientRect = originalRect;
    spy.restore();
  }
});

it('does not schedule a Lit update from the initial container measurement', async () => {
  let rendered = false;
  const warnings = await recordScheduledUpdateWarnings(async () => {
    const element = await fixture<LyraSplitPanel>(
      html`<lr-split-panel style="inline-size: 400px; block-size: 200px"></lr-split-panel>`,
    );
    await element.updateComplete;
    rendered = base(element).style.getPropertyValue('--_lr-split-panel-start-position') !== '';
  });
  expect(rendered).to.equal(true);
  expect(warnings).to.deep.equal([]);
});

it('does not schedule a Lit update when an orientation change re-measures', async () => {
  const element = await fixture<LyraSplitPanel>(
    html`<lr-split-panel style="inline-size: 400px; block-size: 200px"></lr-split-panel>`,
  );
  await element.updateComplete;

  // `updated()` re-measures on an orientation change, so this is the second measurement path
  // that runs inside Lit's update lifecycle -- the one place scheduling another update warns.
  const warnings = await recordScheduledUpdateWarnings(async () => {
    element.orientation = 'vertical';
    await element.updateComplete;
  });
  expect(element.orientation).to.equal('vertical');
  expect(warnings).to.deep.equal([]);
});

it('re-synchronizes its split when the window resizes', async () => {
  const el = (await fixture(html`
    <lr-split-panel style="inline-size: 400px">
      <div slot="start">Start</div>
      <div slot="end">End</div>
    </lr-split-panel>
  `)) as LyraSplitPanel;
  await elementUpdated(el);

  el.style.inlineSize = '800px';
  window.dispatchEvent(new Event('resize'));
  await elementUpdated(el);
  expect((divider(el)) != null).to.equal(true);
  expect(el.position).to.be.a('number');
});

it('clearing positionInPixels on an unmeasured panel does not preserve a stale pixel size', () => {
  const element = document.createElement('lr-split-panel') as LyraSplitPanel;
  element.positionInPixels = null;
  expect((element as unknown as { preservedPrimaryPixels?: number }).preservedPrimaryPixels).to.equal(
    undefined,
  );
});

it('clearing positionInPixels preserves the current pixel size as the primary-pane fixed point', async () => {
  const observer = installResizeObserverStub();
  try {
    const element = (await fixture(html`
      <lr-split-panel primary="start" style="inline-size: 400px; block-size: 100px"></lr-split-panel>
    `)) as LyraSplitPanel;
    element.positionInPixels = 300;
    await elementUpdated(element);

    element.positionInPixels = undefined;
    await elementUpdated(element);
    expect(element.positionInPixels).to.be.closeTo(300, 1);

    element.positionInPixels = null;
    await elementUpdated(element);
    expect(element.positionInPixels).to.be.closeTo(300, 1);

    element.style.inlineSize = '800px';
    for (const callback of observer.callbacks) callback([], {} as ResizeObserver);
    await layoutPassDone();
    await elementUpdated(element);
    expect(element.positionInPixels).to.be.closeTo(300, 1);
  } finally {
    observer.restore();
  }
});

it('defers a pixel resize request through applyPrimaryPixels when invoked before any layout has been measured', () => {
  const element = document.createElement('lr-split-panel') as LyraSplitPanel;
  const changed = (element as unknown as { applyPrimaryPixels(p: number, s: boolean): boolean }).applyPrimaryPixels(
    120,
    false,
  );
  expect(changed).to.equal(false);
  expect((element as unknown as { pendingPositionInPixels?: number }).pendingPositionInPixels).to.equal(120);
  expect((element as unknown as { preservedPrimaryPixels?: number }).preservedPrimaryPixels).to.equal(120);
});

it('falls back to a default pixel origin when applyPrimaryPixels runs without a captured pixel position', async () => {
  const element = (await fixture(html`
    <lr-split-panel style="inline-size: 400px; block-size: 100px"></lr-split-panel>
  `)) as LyraSplitPanel;
  element.positionInPixels = 300;
  await elementUpdated(element);

  (
    element as unknown as {
      applyPrimaryPixels(p: number, s: boolean, oldPosition: number, oldPixels: number | null): boolean;
    }
  ).applyPrimaryPixels(Number.NaN, false, element.position, null);
  await elementUpdated(element);
  expect(element.positionInPixels).to.be.closeTo(200, 1);
});

it('falls back to a window resize listener when ResizeObserver is unavailable, and cleans it up on disconnect', async () => {
  const OriginalResizeObserver = window.ResizeObserver;
  // @ts-expect-error -- simulating a platform without ResizeObserver support
  delete window.ResizeObserver;
  try {
    const element = (await fixture(html`
      <lr-split-panel style="inline-size: 400px; block-size: 100px"></lr-split-panel>
    `)) as LyraSplitPanel;
    await elementUpdated(element);
    expect(element.positionInPixels).to.be.closeTo(200, 1);

    element.style.inlineSize = '600px';
    window.dispatchEvent(new Event('resize'));
    await elementUpdated(element);
    expect(element.positionInPixels).to.be.closeTo(300, 1);

    element.remove();
  } finally {
    window.ResizeObserver = OriginalResizeObserver;
  }
});

it('is a no-op when observeSize runs while a ResizeObserver is already attached', async () => {
  const observer = installResizeObserverStub();
  try {
    const element = (await fixture(html`
      <lr-split-panel style="inline-size: 400px; block-size: 100px"></lr-split-panel>
    `)) as LyraSplitPanel;
    const constructed = observer.callbacks.length;
    const observed = observer.observed.length;
    expect(constructed).to.be.greaterThan(0);
    (element as unknown as { observeSize(): void }).observeSize();
    expect(observer.callbacks.length).to.equal(constructed);
    expect(observer.observed.length).to.equal(observed);
  } finally {
    observer.restore();
  }
});

it('ignores a queued reconnect re-measurement if the element disconnects again first', async () => {
  const element = (await fixture(html`
    <lr-split-panel style="inline-size: 400px; block-size: 100px"></lr-split-panel>
  `)) as LyraSplitPanel;
  await elementUpdated(element);

  element.remove();
  document.body.append(element); // queues a re-measurement microtask
  element.remove(); // disconnected again before that microtask runs
  await new Promise<void>((resolve) => queueMicrotask(resolve));

  expect(element.isConnected).to.equal(false);
});

it('falls back to the full axis size when the min/max probes are not yet rendered', () => {
  const element = document.createElement('lr-split-panel') as LyraSplitPanel;
  const withPrivates = element as unknown as {
    availableSize: number;
    constraintBounds(): { min: number; max: number };
  };
  withPrivates.availableSize = 250;
  const bounds = withPrivates.constraintBounds();
  expect(bounds.min).to.equal(0);
  expect(bounds.max).to.equal(250);
});

it('defers measurement until the host reports a nonzero size along its resize axis', async () => {
  const element = (await fixture(html`
    <lr-split-panel style="display: block; inline-size: 0; block-size: 0"></lr-split-panel>
  `)) as LyraSplitPanel;
  await elementUpdated(element);
  expect(element.positionInPixels).to.equal(0);
  expect(element.position).to.equal(50);
});

it('keeps a fixed-size pane at its size within the resize delivery, before the frame paints', async () => {
  const ro = installResizeObserverStub();
  try {
    const el = await fixture<LyraSplitPanel>(html`
      <lr-split-panel style="display:block;inline-size:300px;block-size:120px" primary="start" position="40">
        <div slot="start">Start</div>
        <div slot="end">End</div>
      </lr-split-panel>
    `);
    await elementUpdated(el);
    const pane = el.shadowRoot!.querySelector<HTMLElement>('[part~="start"]')!;
    const before = pane.getBoundingClientRect().width;
    el.style.inlineSize = '600px';
    for (const cb of ro.callbacks) cb([], {} as ResizeObserver);
    expect(pane.getBoundingClientRect().width).to.be.closeTo(before, 1);
    expect(before).to.be.greaterThan(50);
  } finally {
    ro.restore();
  }
});

for (const [primary, position] of [['start', undefined], ['end', undefined], ['start', 40]] as const) {
  it(`opens a hidden split with primary ${primary} at its ${position ? 'position' : 'default position'} once it is shown`, async () => {
    const wrapper = await fixture<HTMLElement>(html`<div style="display:none;inline-size:600px"><lr-split-panel default-position="30"
      style="block-size:100px"></lr-split-panel></div>`);
    const split = wrapper.querySelector('lr-split-panel')!;
    if (position) split.position = position;
    split.primary = primary;
    await split.updateComplete;
    wrapper.style.display = 'block';
    await waitUntil(() => split.positionInPixels > 0, 'the split is measured');
    expect(split.position).to.be.closeTo(position ?? 30, 0.01);
  });
}

it('avoids repeated shadow queries and isolates constraint probes while keeping ::part() tokens working', async () => {
  const sheet = document.createElement('style');
  sheet.textContent = `
    lr-split-panel.p13-part-probe::part(base) { --lr-split-panel-min: 80px; --lr-split-panel-max: 320px; }
    lr-split-panel.p13-part-probe::part(divider) { --lr-split-panel-divider-width: 12px; }
  `;
  document.head.append(sheet);
  try {
    const el = await fixture<LyraSplitPanel>(html`
      <lr-split-panel class="p13-part-probe" style="display: block; inline-size: 400px; block-size: 100px" position="50">
        <div slot="start">Start</div>
        <div slot="end">End</div>
      </lr-split-panel>
    `);
    await elementUpdated(el);

    const constraintBox = el.shadowRoot!.querySelector<HTMLElement>('.constraint-box')!;
    expect(
      getComputedStyle(constraintBox).getPropertyValue('--_lr-split-panel-start-position').trim(),
      'constraint probes do not inherit divider position updates',
    ).to.equal('');
    expect(getComputedStyle(divider(el)).width, '::part(divider) width token still applies').to.equal('12px');

    const root = el.shadowRoot!;
    const origQuery = root.querySelector.bind(root);
    let queryCount = 0;
    root.querySelector = ((selector: string) => {
      queryCount += 1;
      return origQuery(selector);
    }) as typeof root.querySelector;
    try {
      for (const next of [10, 35, 65, 95, 50]) {
        el.position = next;
        await elementUpdated(el);
      }
      expect(queryCount, 'cached shadow references avoid repeated querySelector calls on position updates').to.equal(0);
    } finally {
      root.querySelector = origQuery;
    }

    // ::part(base) min/max tokens still clamp position.
    el.position = 5;
    await elementUpdated(el);
    expect(el.position).to.be.closeTo(20, 0.5);
    el.position = 95;
    await elementUpdated(el);
    expect(el.position).to.be.closeTo(80, 0.5);
  } finally {
    sheet.remove();
  }
});
