import { recordInlineStyleWrites } from '../../../../test/inline-style-writes.js';
import { nextFrame, elementUpdated, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-split-panel.js';
import { SNAP_NONE, type LyraSplitPanel, type LyraSplitPanelSnapFunction } from '../../lr-split-panel.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
// Registers the real shipped `ar` catalog's `layout` slice so the `lang="ar-EG"` tests below
// can render without tripping the dev-mode locale-fallback warning that strict-console platform
// lanes treat as fatal (each overrides only one of the two keys the component resolves).
import '../../../translations/ar/layout.js';

function divider(element: LyraSplitPanel): HTMLElement {
  return element.shadowRoot!.querySelector('[part~="divider"]') as HTMLElement;
}

function base(element: LyraSplitPanel): HTMLElement {
  return element.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
}

function keydown(element: LyraSplitPanel, key: string): void {
  divider(element).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
}

function pointer(element: EventTarget, type: string, pointerId: number, x: number, y = 0): void {
  element.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      button: 0,
      clientX: x,
      clientY: y,
      pointerId,
    }),
  );
}

it('exports a no-op snap function from the granular component route', () => {
  expect(SNAP_NONE({ pos: 37, size: 200, snapThreshold: 12 })).to.equal(37);
});

function installResizeObserverStub(): {
  callbacks: ResizeObserverCallback[];
  observed: Element[];
  restore(): void;
} {
  const OriginalResizeObserver = window.ResizeObserver;
  const callbacks: ResizeObserverCallback[] = [];
  const observed: Element[] = [];
  class StubResizeObserver implements ResizeObserver {
    constructor(callback: ResizeObserverCallback) {
      callbacks.push(callback);
    }
    observe(target: Element): void {
      observed.push(target);
    }
    unobserve(): void {}
    disconnect(): void {}
  }
  window.ResizeObserver = StubResizeObserver;
  return {
    callbacks,
    observed,
    restore(): void {
      window.ResizeObserver = OriginalResizeObserver;
    },
  };
}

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

it('reflects string snap points and removes the attribute for function/empty writes', async () => {
  const element = await fixture<LyraSplitPanel>(html`<lr-split-panel snap="25% 200px"></lr-split-panel>`);
  expect(element.snap).to.equal('25% 200px');
  expect(element.getAttribute('snap')).to.equal('25% 200px');

  element.snap = () => 100;
  await element.updateComplete;
  expect(element.hasAttribute('snap')).to.equal(false);

  element.snap = '50%';
  await element.updateComplete;
  expect(element.getAttribute('snap')).to.equal('50%');
  element.snap = undefined;
  await element.updateComplete;
  expect(element.snap).to.equal('');
  expect(element.hasAttribute('snap')).to.equal(false);
});

it('renders the exact two-pane slots, shared panel part, divider slot, and canonical wrapper part', async () => {
  const element = (await fixture(html`
    <lr-split-panel style="inline-size: 400px; block-size: 200px">
      <div slot="start">Start</div>
      <span slot="divider">Grip</span>
      <div slot="end">End</div>
    </lr-split-panel>
  `)) as LyraSplitPanel;

  expect(element.shadowRoot!.querySelector('[part~="base"]') !== null).to.equal(true);
  expect(element.shadowRoot!.querySelector('[part~="split-panel"]') === null).to.equal(true);
  expect(element.shadowRoot!.querySelector('[part~="start"][part~="panel"] slot[name="start"]')).to
    .exist;
  expect(element.shadowRoot!.querySelector('[part~="end"][part~="panel"] slot[name="end"]')).to
    .exist;
  expect(divider(element).querySelector('slot[name="divider"]')).to.exist;
  expect(base(element).style.getPropertyValue('--_lr-split-panel-start-position')).to.equal('50%');
});

// `split-panel` is a deprecated second token on the wrapper that `base` names; until its removal
// both must keep reaching the same node, so a consumer rule written against either still paints.
it('styles the wrapper through base while the removed split-panel part is inert', async () => {
  const style = document.createElement('style');
  style.textContent =
    'lr-split-panel.alias-probe::part(split-panel) { outline: 1px solid rgb(1, 2, 3); }' +
    'lr-split-panel.alias-probe::part(base) { outline-offset: 3px; }';
  document.head.append(style);
  try {
    const element = (await fixture(html`
      <lr-split-panel class="alias-probe" style="inline-size: 400px; block-size: 200px">
        <div slot="start">Start</div>
        <div slot="end">End</div>
      </lr-split-panel>
    `)) as LyraSplitPanel;
    const wrapper = getComputedStyle(base(element));
    expect(wrapper.outlineColor).to.not.equal('rgb(1, 2, 3)');
    expect(wrapper.outlineOffset).to.equal('3px');
  } finally {
    style.remove();
  }
});

// `data-primary` used to be written onto [part~="base"]. Nothing ever read it: no stylesheet rule
// matched it, and `::part(base)[data-primary]` can never match per Selectors L4 (a compound after
// ::part() may only add pseudo-classes), so no consumer could have depended on it either.
it('writes no unreadable state attributes onto the wrapper part', async () => {
  const element = (await fixture(html`
    <lr-split-panel primary="end" style="inline-size: 400px; block-size: 200px"></lr-split-panel>
  `)) as LyraSplitPanel;

  expect(base(element).hasAttribute('data-primary')).to.equal(false);
  // The orientation hook stays: [part~="base"][data-orientation] is a real rule in the stylesheet.
  expect(base(element).getAttribute('data-orientation')).to.equal('horizontal');
});

const unbrokenNarrowPaneToken =
  'unbrokenpanecontentmustwrapinsideanarrowallocatedsplitpanelwithoutcreatingahorizontalscrollbar';

for (const direction of ['ltr', 'rtl'] as const) {
  it(`keeps long unbroken start/end content and the divider usable in a 320px ${direction} allocation`, async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div style="inline-size: 320px; max-inline-size: 100%; block-size: 200px">
        <lr-split-panel
          dir=${direction}
          aria-label="Resize narrow panes"
          style="inline-size: 100%; block-size: 100%"
        >
          <div slot="start" data-pane-content="start">
            <span data-token>${unbrokenNarrowPaneToken}</span>
          </div>
          <div slot="end" data-pane-content="end">
            <span data-token>${unbrokenNarrowPaneToken}</span>
          </div>
        </lr-split-panel>
      </div>
    `);
    const element = wrapper.querySelector('lr-split-panel') as LyraSplitPanel;
    await elementUpdated(element);

    const layout = base(element);
    const layoutRect = layout.getBoundingClientRect();
    const panels = [...layout.querySelectorAll<HTMLElement>('[part~="panel"]')];
    expect(Math.round(layout.clientWidth)).to.equal(320);
    expect(layout.scrollWidth).to.be.at.most(layout.clientWidth + 1);
    expect(panels).to.have.length(2);
    for (const panel of panels) {
      const panelRect = panel.getBoundingClientRect();
      expect(panelRect.left).to.be.at.least(layoutRect.left);
      expect(panelRect.right).to.be.at.most(layoutRect.right);
      expect(panel.scrollWidth).to.be.at.most(panel.clientWidth + 1);
    }

    const handle = divider(element);
    const handleRect = handle.getBoundingClientRect();
    expect(handle.getAttribute('aria-disabled')).to.equal('false');
    expect(handle.getAttribute('tabindex')).to.equal('0');
    expect(handleRect.left).to.be.at.least(layoutRect.left);
    expect(handleRect.right).to.be.at.most(layoutRect.right);
    const before = element.position;
    keydown(element, direction === 'rtl' ? 'ArrowLeft' : 'ArrowRight');
    await elementUpdated(element);
    expect(element.position).to.be.greaterThan(before);
  });
}

it('scrolls a block-overflowing pane internally at a 320px by 160px allocation instead of clipping it, leaving the sibling pane and divider untouched', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div style="inline-size: 320px; block-size: 160px">
      <lr-split-panel
        aria-label="Resize panes with deep content"
        style="inline-size: 100%; block-size: 100%"
      >
        <div slot="start" data-pane-content="start">
          <p style="margin-block-start: 900px;">Deep start content</p>
        </div>
        <div slot="end" data-pane-content="end">Short end content</div>
      </lr-split-panel>
    </div>
  `);
  const element = wrapper.querySelector('lr-split-panel') as LyraSplitPanel;
  await elementUpdated(element);

  const layout = base(element);
  const [startPanel, endPanel] = [
    ...layout.querySelectorAll<HTMLElement>('[part~="panel"]'),
  ] as [HTMLElement, HTMLElement];
  expect(Math.round(element.getBoundingClientRect().width)).to.equal(320);
  expect(Math.round(element.getBoundingClientRect().height)).to.equal(160);

  // The pane's own box never grows to fit its content -- the grid keeps sizing it from the
  // divider position, not from the deep content; only the clipping behavior changes.
  expect(layout.scrollHeight, 'base containment').to.be.at.most(layout.clientHeight + 1);
  expect(startPanel.scrollHeight, 'deep content actually overflows').to.be.greaterThan(
    startPanel.clientHeight,
  );
  expect(getComputedStyle(startPanel).overflowY).to.equal('auto');
  expect(getComputedStyle(endPanel).overflowY).to.equal('auto');

  const beforeStartRect = startPanel.getBoundingClientRect();
  const beforeEndRect = endPanel.getBoundingClientRect();
  const beforeDividerLeft = divider(element).getBoundingClientRect().left;

  startPanel.scrollTop = startPanel.scrollHeight;
  startPanel.dispatchEvent(new Event('scroll'));
  await elementUpdated(element);

  // Scrolling the overflowing pane moves no other geometry: not its own box, not the sibling
  // pane, not the divider -- the pane is the scroll owner, not a driver of grid track size.
  const afterStartRect = startPanel.getBoundingClientRect();
  expect(afterStartRect.left).to.equal(beforeStartRect.left);
  expect(afterStartRect.width).to.equal(beforeStartRect.width);
  expect(afterStartRect.height).to.equal(beforeStartRect.height);
  expect(endPanel.getBoundingClientRect().left).to.equal(beforeEndRect.left);
  expect(divider(element).getBoundingClientRect().left).to.equal(beforeDividerLeft);
  expect(startPanel.scrollTop).to.be.greaterThan(0);
});

it('scrolls a block-overflowing pane internally under orientation="vertical" too, without growing the row past its configured split', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div style="inline-size: 320px; block-size: 160px">
      <lr-split-panel
        orientation="vertical"
        aria-label="Resize stacked panes with deep content"
        style="inline-size: 100%; block-size: 100%"
      >
        <div slot="start" data-pane-content="start">
          <p style="margin-block-start: 900px;">Deep start content</p>
        </div>
        <div slot="end" data-pane-content="end">Short end content</div>
      </lr-split-panel>
    </div>
  `);
  const element = wrapper.querySelector('lr-split-panel') as LyraSplitPanel;
  await elementUpdated(element);

  const layout = base(element);
  const [startPanel] = [
    ...layout.querySelectorAll<HTMLElement>('[part~="panel"]'),
  ] as [HTMLElement];
  expect(layout.scrollHeight, 'base containment').to.be.at.most(layout.clientHeight + 1);
  expect(startPanel.scrollHeight, 'deep content actually overflows').to.be.greaterThan(
    startPanel.clientHeight,
  );
  expect(getComputedStyle(startPanel).overflowY).to.equal('auto');

  const beforeRect = startPanel.getBoundingClientRect();
  startPanel.scrollTop = startPanel.scrollHeight;
  startPanel.dispatchEvent(new Event('scroll'));
  await elementUpdated(element);
  const afterRect = startPanel.getBoundingClientRect();
  expect(afterRect.top).to.equal(beforeRect.top);
  expect(afterRect.height).to.equal(beforeRect.height);
  expect(startPanel.scrollTop).to.be.greaterThan(0);
});

it('keeps percent and pixel positions synchronized in both directions', async () => {
  const element = (await fixture(html`
    <lr-split-panel style="inline-size: 400px; block-size: 200px"></lr-split-panel>
  `)) as LyraSplitPanel;
  await elementUpdated(element);

  expect(element.position).to.equal(50);
  expect(element.positionInPixels).to.be.closeTo(200, 1);

  element.position = 25;
  await elementUpdated(element);
  expect(element.positionInPixels).to.be.closeTo(100, 1);
  expect(base(element).style.getPropertyValue('--_lr-split-panel-start-position')).to.equal('25%');

  element.positionInPixels = 120;
  await elementUpdated(element);
  expect(element.position).to.be.closeTo(30, 0.5);
  expect(base(element).style.getPropertyValue('--_lr-split-panel-start-position')).to.match(
    /^30(?:\.0+)?%$/,
  );

  element.style.inlineSize = '600px';
  element.position = 25;
  await elementUpdated(element);
  expect(element.positionInPixels).to.be.closeTo(150, 1);
});

it('measures position from the selected primary edge independently of attribute order', async () => {
  const element = (await fixture(html`
    <lr-split-panel
      primary="end"
      position="25"
      style="inline-size: 400px; block-size: 100px"
    ></lr-split-panel>
  `)) as LyraSplitPanel;
  await elementUpdated(element);

  expect(element.position).to.equal(25);
  expect(element.positionInPixels).to.be.closeTo(100, 1);
  expect(base(element).style.getPropertyValue('--_lr-split-panel-start-position')).to.equal('75%');

  element.primary = 'start';
  await elementUpdated(element);
  expect(element.position).to.equal(25);
  expect(base(element).style.getPropertyValue('--_lr-split-panel-start-position')).to.equal('25%');

  const reversedAttributes = (await fixture(html`
    <lr-split-panel
      position="25"
      primary="end"
      style="inline-size: 400px; block-size: 100px"
    ></lr-split-panel>
  `)) as LyraSplitPanel;
  await elementUpdated(reversedAttributes);
  expect(reversedAttributes.position).to.equal(25);
  expect(
    base(reversedAttributes).style.getPropertyValue('--_lr-split-panel-start-position'),
  ).to.equal('75%');
});

it('supports orientation="vertical" and the vertical compatibility alias', async () => {
  const canonical = (await fixture(html`
    <lr-split-panel
      orientation="vertical"
      position="25"
      style="inline-size: 400px; block-size: 200px"
    ></lr-split-panel>
  `)) as LyraSplitPanel;
  const alias = (await fixture(html`
    <lr-split-panel
      vertical
      position="25"
      style="inline-size: 400px; block-size: 200px"
    ></lr-split-panel>
  `)) as LyraSplitPanel;

  expect(base(canonical).dataset['orientation']).to.equal('vertical');
  expect(base(alias).dataset['orientation']).to.equal('vertical');
  expect(canonical.vertical).to.be.true;
  expect(alias.orientation).to.equal('vertical');
  expect(canonical.positionInPixels).to.be.closeTo(50, 1);
  expect(alias.positionInPixels).to.be.closeTo(50, 1);
  expect(divider(alias).getAttribute('aria-orientation')).to.equal('horizontal');

  const canonicalWins = (await fixture(html`
    <lr-split-panel
      vertical
      orientation="horizontal"
      style="inline-size: 400px; block-size: 200px"
    ></lr-split-panel>
  `)) as LyraSplitPanel;
  await elementUpdated(canonicalWins);
  expect(canonicalWins.orientation).to.equal('horizontal');
  expect(canonicalWins.vertical).to.be.false;
});

it('preserves percentages without a primary panel and pixels with either primary panel on resize', async () => {
  const observer = installResizeObserverStub();
  try {
    const proportional = (await fixture(html`
      <lr-split-panel position="25" style="inline-size: 400px; block-size: 100px"></lr-split-panel>
    `)) as LyraSplitPanel;
    const fixedStart = (await fixture(html`
      <lr-split-panel
        primary="start"
        position-in-pixels="100"
        style="inline-size: 400px; block-size: 100px"
      ></lr-split-panel>
    `)) as LyraSplitPanel;
    const fixedEnd = (await fixture(html`
      <lr-split-panel
        primary="end"
        position-in-pixels="100"
        style="inline-size: 400px; block-size: 100px"
      ></lr-split-panel>
    `)) as LyraSplitPanel;

    proportional.style.inlineSize = '600px';
    fixedStart.style.inlineSize = '600px';
    fixedEnd.style.inlineSize = '600px';
    for (const callback of observer.callbacks) callback([], {} as ResizeObserver);
    await Promise.all([
      proportional.updateComplete,
      fixedStart.updateComplete,
      fixedEnd.updateComplete,
    ]);

    expect(proportional.position).to.be.closeTo(25, 0.5);
    expect(proportional.positionInPixels).to.be.closeTo(150, 1);
    expect(fixedStart.positionInPixels).to.be.closeTo(100, 1);
    expect(fixedStart.position).to.be.closeTo(100 / 6, 0.5);
    expect(fixedEnd.positionInPixels).to.be.closeTo(100, 1);
    expect(fixedEnd.position).to.be.closeTo(100 / 6, 0.5);
    expect(base(fixedEnd).style.getPropertyValue('--_lr-split-panel-start-position')).to.match(
      /^83\.3/,
    );
  } finally {
    observer.restore();
  }
});

it('clamps property, Home, and End changes to the public --min/--max constraints', async () => {
  const element = (await fixture(html`
    <lr-split-panel
      style="inline-size: 400px; block-size: 100px; --min: 100px; --max: 300px"
    ></lr-split-panel>
  `)) as LyraSplitPanel;

  element.positionInPixels = 20;
  await elementUpdated(element);
  expect(element.positionInPixels).to.be.closeTo(100, 1);

  keydown(element, 'End');
  await elementUpdated(element);
  expect(element.positionInPixels).to.be.closeTo(300, 1);

  keydown(element, 'Home');
  await elementUpdated(element);
  expect(element.positionInPixels).to.be.closeTo(100, 1);

  const collapsed = (await fixture(html`
    <lr-split-panel style="inline-size: 400px; block-size: 100px; --max: 0"></lr-split-panel>
  `)) as LyraSplitPanel;
  await elementUpdated(collapsed);
  expect(collapsed.positionInPixels).to.equal(0);
});

it('observes live CSS constraint changes even when the host allocation is unchanged', async () => {
  const observer = installResizeObserverStub();
  try {
    const element = (await fixture(html`
      <lr-split-panel style="inline-size: 400px; block-size: 100px; --max: 300px"></lr-split-panel>
    `)) as LyraSplitPanel;
    expect(observer.observed.some((target) => target.classList.contains('constraint-min'))).to.be
      .true;
    expect(observer.observed.some((target) => target.classList.contains('constraint-max'))).to.be
      .true;

    element.style.setProperty('--max', '100px');
    observer.callbacks[0]!([], {} as ResizeObserver);
    expect(element.positionInPixels).to.be.closeTo(100, 1);
    expect(base(element).style.getPropertyValue('--_lr-split-panel-start-position')).to.equal('25%');
  } finally {
    observer.restore();
  }
});

it('resizes from the keyboard, mirrors horizontal arrows in RTL, and emits lr-reposition', async () => {
  const ltr = (await fixture(html`
    <lr-split-panel style="inline-size: 400px; block-size: 100px"></lr-split-panel>
  `)) as LyraSplitPanel;
  const rtl = (await fixture(html`
    <lr-split-panel dir="rtl" style="inline-size: 400px; block-size: 100px"></lr-split-panel>
  `)) as LyraSplitPanel;

  const eventPromise = oneEvent(ltr, 'lr-reposition');
  keydown(ltr, 'ArrowRight');
  const event = await eventPromise;
  await elementUpdated(ltr);
  expect(ltr.position).to.be.greaterThan(50);
  expect(event.bubbles).to.be.true;
  expect(event.composed).to.be.true;

  keydown(rtl, 'ArrowRight');
  await elementUpdated(rtl);
  expect(rtl.position).to.be.lessThan(50);
  keydown(rtl, 'ArrowLeft');
  await elementUpdated(rtl);
  expect(rtl.position).to.be.closeTo(50, 0.1);
});

it('emits a cancelable reposition request before the committed event and keeps direct position assignments silent', async () => {
  const element = (await fixture(html`
    <lr-split-panel style="inline-size: 400px; block-size: 100px"></lr-split-panel>
  `)) as LyraSplitPanel;
  const before = element.position;
  let requests = 0;
  let committed = 0;
  let request:
    | {
        position: number;
        positionInPixels: number;
        cancelable: boolean;
        positionAtDispatch: number;
      }
    | undefined;
  let reposition:
    | { cancelable: boolean; positionAtDispatch: number }
    | undefined;

  element.addEventListener('lr-reposition-request', (event) => {
    const requestEvent = event as CustomEvent<{
      position: number;
      positionInPixels: number;
    }>;
    requests += 1;
    request = {
      ...requestEvent.detail,
      cancelable: requestEvent.cancelable,
      positionAtDispatch: element.position,
    };
  });
  element.addEventListener('lr-reposition', (event) => {
    committed += 1;
    reposition = {
      cancelable: event.cancelable,
      positionAtDispatch: element.position,
    };
  });

  keydown(element, 'ArrowRight');
  await elementUpdated(element);

  expect(requests).to.equal(1);
  expect(committed).to.equal(1);
  expect(request!.cancelable).to.equal(true);
  expect(request!.positionAtDispatch).to.equal(before);
  expect(request!.position).to.be.closeTo(element.position, 0.001);
  expect(request!.positionInPixels).to.be.closeTo(element.positionInPixels, 0.001);
  expect(reposition).to.deep.equal({
    cancelable: false,
    positionAtDispatch: element.position,
  });

  element.position = 35;
  await elementUpdated(element);
  expect(requests).to.equal(1);
  expect(committed).to.equal(1);
});

it('lets listeners veto proposed pointer and keyboard repositioning without committing', async () => {
  const element = (await fixture(html`
    <lr-split-panel style="inline-size: 400px; block-size: 100px"></lr-split-panel>
  `)) as LyraSplitPanel;
  const handle = divider(element);
  handle.setPointerCapture = () => {};
  const before = {
    position: element.position,
    positionInPixels: element.positionInPixels,
  };
  const requests: Array<{
    position: number;
    positionInPixels: number;
    cancelable: boolean;
    positionAtDispatch: number;
  }> = [];
  let committed = 0;
  const veto = (event: Event): void => {
    const request = event as CustomEvent<{
      position: number;
      positionInPixels: number;
    }>;
    requests.push({
      ...request.detail,
      cancelable: request.cancelable,
      positionAtDispatch: element.position,
    });
    request.preventDefault();
  };
  const countCommitted = (): void => {
    committed += 1;
  };
  element.addEventListener('lr-reposition-request', veto);
  element.addEventListener('lr-reposition', countCommitted);

  try {
    pointer(handle, 'pointerdown', 202, 200);
    pointer(window, 'pointermove', 202, 240);
    const event = new KeyboardEvent('keydown', {
      key: 'ArrowRight',
      bubbles: true,
      cancelable: true,
    });
    handle.dispatchEvent(event);
    await elementUpdated(element);

    expect(event.defaultPrevented).to.equal(true);
    expect(element.position).to.equal(before.position);
    expect(element.positionInPixels).to.equal(before.positionInPixels);
    expect(committed).to.equal(0);
    expect(requests.length).to.equal(2);
    expect(requests.every((request) => request.cancelable)).to.equal(true);
    expect(requests.every((request) => request.positionAtDispatch === before.position)).to.equal(true);
    expect(requests.every((request) => request.position > before.position)).to.equal(true);

    pointer(window, 'pointerup', 202, 240);
  } finally {
    pointer(window, 'pointerup', 202, 240);
    element.removeEventListener('lr-reposition-request', veto);
    element.removeEventListener('lr-reposition', countCommitted);
  }
});

it('offers both request aliases on every step and settles only accepted resizes', async () => {
  const element = (await fixture(html`
    <lr-split-panel style="inline-size: 400px; block-size: 100px"></lr-split-panel>
  `)) as LyraSplitPanel;
  const handle = divider(element);
  handle.setPointerCapture = () => {};
  const order: string[] = [];
  for (const type of ['lr-resize-request', 'lr-reposition-request', 'lr-resize', 'lr-reposition', 'lr-resize-change']) {
    element.addEventListener(type, () => order.push(type));
  }
  const start = handle.getBoundingClientRect();
  const x = start.left + start.width / 2;
  pointer(handle, 'pointerdown', 41, x);
  pointer(window, 'pointermove', 41, x + 40);
  expect(order).to.deep.equal(['lr-resize-request', 'lr-reposition-request', 'lr-resize', 'lr-reposition']);
  pointer(window, 'pointerup', 41, x + 40);
  expect(order.at(-1)).to.equal('lr-resize-change');

  const committedPosition = element.position;
  const veto = (event: Event): void => event.preventDefault();
  element.addEventListener('lr-resize-request', veto);
  order.length = 0;
  keydown(element, 'ArrowRight');
  expect(order).to.deep.equal(['lr-resize-request', 'lr-reposition-request']);
  expect(element.position).to.equal(committedPosition);
  element.removeEventListener('lr-resize-request', veto);

  order.length = 0;
  keydown(element, 'ArrowRight');
  expect(order).to.deep.equal(['lr-resize-request', 'lr-reposition-request', 'lr-resize', 'lr-reposition', 'lr-resize-change']);
  element.position = 35;
  await elementUpdated(element);
  expect(order.length).to.equal(5);

  order.length = 0;
  pointer(handle, 'pointerdown', 42, x);
  pointer(window, 'pointermove', 42, x + 25);
  pointer(window, 'pointercancel', 42, x + 25);
  expect(order).to.deep.equal(['lr-resize-request', 'lr-reposition-request', 'lr-resize', 'lr-reposition']);
});

it('uses drag-start bounds for proposals and rechecks constraints before each accepted pointer tick', async () => {
  const element = (await fixture(html`
    <lr-split-panel style="inline-size: 400px; block-size: 100px"></lr-split-panel>
  `)) as LyraSplitPanel;
  const handle = divider(element);
  handle.setPointerCapture = () => {};
  const rect = handle.getBoundingClientRect();
  const x = rect.left + rect.width / 2;
  pointer(handle, 'pointerdown', 43, x);
  const probes = ['.constraint-min', '.constraint-max'].map((selector) =>
    element.shadowRoot!.querySelector(selector) as HTMLElement,
  );
  const originals = probes.map((probe) => probe.getBoundingClientRect);
  let reads = 0;
  probes.forEach((probe, index) => {
    probe.getBoundingClientRect = function () {
      reads += 1;
      return originals[index]!.call(this);
    };
  });
  try {
    pointer(window, 'pointermove', 43, x + 20);
    pointer(window, 'pointermove', 43, x + 40);
    expect(reads).to.equal(4);
  } finally {
    probes.forEach((probe, index) => { probe.getBoundingClientRect = originals[index]!; });
    pointer(window, 'pointercancel', 43, x + 40);
  }
});

it('retires a drag when constraints change without changing the panel allocation', async () => {
  const element = (await fixture(html`
    <lr-split-panel style="inline-size:400px;block-size:100px;--min:0px"></lr-split-panel>
  `)) as LyraSplitPanel;
  const handle = divider(element);
  handle.setPointerCapture = () => {};
  const rect = handle.getBoundingClientRect();
  const x = rect.left + rect.width / 2;
  let settled = 0;
  element.addEventListener('lr-resize-change', () => { settled += 1; });
  pointer(handle, 'pointerdown', 45, x);
  element.style.setProperty('--min', '80px');
  (element as unknown as { measureAndSynchronize(initial: boolean): void }).measureAndSynchronize(false);
  pointer(window, 'pointermove', 45, x + 40);
  pointer(window, 'pointerup', 45, x + 40);
  expect(settled).to.equal(0);
  expect(handle.hasAttribute('data-dragging')).to.equal(false);
});

it('lets a resize-request listener take ownership of the position without a stale commit', async () => {
  const element = (await fixture(html`
    <lr-split-panel style="inline-size:400px;block-size:100px"></lr-split-panel>
  `)) as LyraSplitPanel;
  const original = element.position;
  const events: string[] = [];
  element.addEventListener('lr-resize-request', () => { element.position = original; events.push('request'); });
  element.addEventListener('lr-resize', () => events.push('resize'));
  keydown(element, 'ArrowRight');
  expect(element.position).to.equal(original);
  expect(events).to.deep.equal(['request']);
});

it('keeps an active drag alive when a resize-request listener writes position and triggers a nested vetoed request', async () => {
  const element = (await fixture(html`
    <lr-split-panel style="inline-size:400px;block-size:100px"></lr-split-panel>
  `)) as LyraSplitPanel;
  const handle = divider(element);
  handle.setPointerCapture = () => {};
  const rect = handle.getBoundingClientRect();
  const x = rect.left + rect.width / 2;
  const original = element.position;
  let depth = 0;
  let resizes = 0;
  element.addEventListener('lr-resize-request', (event) => {
    depth++;
    if (depth > 1) {
      event.preventDefault();
      return;
    }
    element.position = original;
    keydown(element, 'ArrowLeft');
  });
  element.addEventListener('lr-resize', () => { resizes++; });

  pointer(handle, 'pointerdown', 46, x);
  expect(handle.hasAttribute('data-dragging')).to.equal(true);
  pointer(window, 'pointermove', 46, x + 40);

  expect(element.position).to.equal(original);
  expect(resizes).to.equal(0);
  expect(
    handle.hasAttribute('data-dragging'),
    'the outer guard write must suppress commit without falling through to stopDragging()',
  ).to.equal(true);
  pointer(window, 'pointerup', 46, x + 40);
});

it('ends an in-flight drag when inherited direction changes', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div dir="ltr"><lr-split-panel style="inline-size:400px;block-size:100px"></lr-split-panel></div>
  `);
  const element = wrapper.querySelector('lr-split-panel') as LyraSplitPanel;
  const handle = divider(element);
  handle.setPointerCapture = () => {};
  const rect = handle.getBoundingClientRect();
  const x = rect.left + rect.width / 2;
  const before = element.position;
  pointer(handle, 'pointerdown', 44, x);
  wrapper.dir = 'rtl';
  // Native input arrives in another task, after inherited-context observation has settled.
  await nextFrame();
  await element.updateComplete;
  pointer(window, 'pointermove', 44, x + 40);
  pointer(window, 'pointerup', 44, x + 40);
  expect(element.position).to.equal(before);
  expect(handle.hasAttribute('data-dragging')).to.be.false;
});

it('renders the separator range from the last observer measurement', async () => {
  const element = (await fixture(html`
    <lr-split-panel style="inline-size: 400px; block-size: 100px"></lr-split-panel>
  `)) as LyraSplitPanel;
  const minProbe = element.shadowRoot!.querySelector('.constraint-min') as HTMLElement;
  const originalRect = minProbe.getBoundingClientRect;
  minProbe.getBoundingClientRect = () => { throw new Error('render read the constraint probe'); };
  try {
    expect(() => element.render()).to.not.throw();
  } finally {
    minProbe.getBoundingClientRect = originalRect;
  }
});

it('maps pointer movement through the logical inline axis in RTL', async () => {
  const element = (await fixture(html`
    <lr-split-panel dir="rtl" style="inline-size: 400px; block-size: 100px"></lr-split-panel>
  `)) as LyraSplitPanel;
  const rect = divider(element).getBoundingClientRect();
  const startX = rect.left + rect.width / 2;

  pointer(divider(element), 'pointerdown', 6, startX);
  pointer(window, 'pointermove', 6, startX + 40);
  await elementUpdated(element);
  expect(element.position).to.be.closeTo(40, 1);
  pointer(window, 'pointerup', 6, startX + 40);
});

it('uses vertical ArrowUp/ArrowDown independently of RTL', async () => {
  const element = (await fixture(html`
    <lr-split-panel
      dir="rtl"
      orientation="vertical"
      style="inline-size: 300px; block-size: 200px"
    ></lr-split-panel>
  `)) as LyraSplitPanel;

  keydown(element, 'ArrowDown');
  await elementUpdated(element);
  expect(element.position).to.be.greaterThan(50);
  keydown(element, 'ArrowUp');
  await elementUpdated(element);
  expect(element.position).to.be.closeTo(50, 0.1);
});

it('snaps pointer dragging to fixed, repeated, and functional snap points', async () => {
  const element = (await fixture(html`
    <lr-split-panel
      snap="25% repeat(100px)"
      snap-threshold="12"
      style="inline-size: 400px; block-size: 100px"
    ></lr-split-panel>
  `)) as LyraSplitPanel;

  pointer(divider(element), 'pointerdown', 7, 200);
  pointer(window, 'pointermove', 7, 294);
  await elementUpdated(element);
  expect(element.positionInPixels).to.be.closeTo(300, 1);
  pointer(window, 'pointerup', 7, 294);

  let functionOptions: { pos: number; size: number; snapThreshold: number } | undefined;
  const snap: LyraSplitPanelSnapFunction = (options) => {
    functionOptions = options;
    return options.pos < 220 ? 180 : options.pos;
  };
  element.snap = snap;
  element.snapThreshold = 7;
  element.positionInPixels = 200;
  await elementUpdated(element);
  pointer(divider(element), 'pointerdown', 8, 200);
  pointer(window, 'pointermove', 8, 210);
  await elementUpdated(element);
  expect(element.positionInPixels).to.be.closeTo(180, 1);
  expect(functionOptions).to.deep.include({ size: 400, snapThreshold: 7 });
  pointer(window, 'pointerup', 8, 210);

  element.snap = '300px';
  element.snapThreshold = 5;
  element.positionInPixels = 200;
  await elementUpdated(element);
  pointer(divider(element), 'pointerdown', 14, 200);
  pointer(window, 'pointermove', 14, 294);
  await elementUpdated(element);
  expect(element.positionInPixels).to.be.closeTo(294, 1);
  pointer(window, 'pointerup', 14, 294);

  element.snap = '';
  element.positionInPixels = 200;
  await elementUpdated(element);
  pointer(divider(element), 'pointerdown', 13, 200);
  pointer(window, 'pointermove', 13, 294);
  await elementUpdated(element);
  expect(element.positionInPixels).to.be.closeTo(294, 1);
  pointer(window, 'pointerup', 13, 294);
});

it('bounds snap source scanning before a valid million-character tail can affect layout', () => {
  const element = document.createElement('lr-split-panel') as LyraSplitPanel;
  const withSnapNormalizer = element as unknown as {
    applySnap(position: number, size: number): number;
  };
  element.snap = `${'x'.repeat(1_000_000)} 50%`;
  element.snapThreshold = 400;

  expect(withSnapNormalizer.applySnap(210, 400)).to.equal(210);
});

it('enforces the exact snap-source boundary', () => {
  const element = document.createElement('lr-split-panel') as LyraSplitPanel;
  const withSnapNormalizer = element as unknown as {
    applySnap(position: number, size: number): number;
  };
  element.snapThreshold = 400;

  element.snap = `${'x'.repeat(16_381)}50%`;
  expect(withSnapNormalizer.applySnap(210, 400)).to.equal(200);

  element.snap = `${'x'.repeat(16_382)}50%`;
  expect(withSnapNormalizer.applySnap(210, 400)).to.equal(210);
});

it('does not delegate a malformed numeric prefix to a bulk backtracking matcher', () => {
  const element = document.createElement('lr-split-panel') as LyraSplitPanel;
  const withSnapNormalizer = element as unknown as {
    readonly normalizedSnapTokens: readonly unknown[];
  };
  const source = '9'.repeat(16_384);
  const originalMatch = String.prototype.match;
  const originalExec = RegExp.prototype.exec;
  let bulkMatchCalls = 0;
  let bulkExecCalls = 0;
  try {
    String.prototype.match = function (this: string, expression: RegExp): RegExpMatchArray | null {
      if (String(this) === source) bulkMatchCalls += 1;
      return originalMatch.call(this, expression);
    };
    RegExp.prototype.exec = function (this: RegExp, value: string): RegExpExecArray | null {
      if (value === source) bulkExecCalls += 1;
      return originalExec.call(this, value);
    };
    element.snap = source;
    expect(withSnapNormalizer.normalizedSnapTokens).to.have.lengthOf(0);
  } finally {
    String.prototype.match = originalMatch;
    RegExp.prototype.exec = originalExec;
  }

  expect(bulkMatchCalls).to.equal(0);
  expect(bulkExecCalls).to.equal(0);
});

it('caps and caches the normalized snap-token projection', () => {
  const element = document.createElement('lr-split-panel') as LyraSplitPanel;
  const withSnapNormalizer = element as unknown as {
    readonly normalizedSnapTokens: readonly unknown[];
    applySnap(position: number, size: number): number;
  };
  element.snap = Array.from({ length: 300 }, (_, index) => `${index + 1}px`).join(' ');
  element.snapThreshold = 400;

  const first = withSnapNormalizer.normalizedSnapTokens;
  const second = withSnapNormalizer.normalizedSnapTokens;
  expect(first).to.have.lengthOf(256);
  expect(second).to.equal(first);
  expect(withSnapNormalizer.applySnap(300, 400)).to.equal(256);

  element.snap = '25% 50% 75%';
  expect(withSnapNormalizer.normalizedSnapTokens).to.not.equal(first);
});

it('normalizes decimal snap lengths and salvages a malformed repeat wrapper once', () => {
  const element = document.createElement('lr-split-panel') as LyraSplitPanel;
  const withSnapNormalizer = element as unknown as {
    readonly normalizedSnapTokens: ReadonlyArray<{
      repeated: boolean;
      value: number;
      unit: 'px' | '%';
    }>;
  };

  element.snap = '12.5px .25% repeat(.5px) repeat(7.5px';
  expect(withSnapNormalizer.normalizedSnapTokens).to.deep.equal([
    { repeated: false, value: 12.5, unit: 'px' },
    { repeated: false, value: 0.25, unit: '%' },
    { repeated: true, value: 0.5, unit: 'px' },
    { repeated: false, value: 7.5, unit: 'px' },
  ]);
});

it('renders upstream CSS-property aliases and an expanded divider hit target', async () => {
  const element = (await fixture(html`
    <lr-split-panel
      aria-label="Resize panes"
      style="inline-size: 400px; block-size: 100px; --divider-width: 10px; --divider-hit-area: 48px"
    ></lr-split-panel>
  `)) as LyraSplitPanel;
  const handle = divider(element);
  const rect = handle.getBoundingClientRect();

  expect(rect.width).to.be.closeTo(10, 0.5);
  const hit = element.shadowRoot!.elementFromPoint(
    rect.left + rect.width / 2 + 20,
    rect.top + rect.height / 2,
  );
  expect(hit?.getAttribute('part')).to.equal('divider');
});

it('visibly changes the divider on hover and press', async () => {
  const element = (await fixture(html`
    <lr-split-panel
      aria-label="Resize panes"
      style="inline-size: 400px; block-size: 100px"
    ></lr-split-panel>
  `)) as LyraSplitPanel;
  const handle = divider(element);
  const resting = getComputedStyle(handle).backgroundColor;
  // Resolve the un-overridden fallback tokens the hover/active rules resolve to, so the poll below
  // can wait for the exact settled colour instead of racing the now-eased repaint.
  const probe = document.createElement('span');
  element.shadowRoot!.append(probe);
  probe.style.color = 'var(--lr-color-brand)';
  const brand = getComputedStyle(probe).color;
  probe.style.color = 'color-mix(in oklab, var(--lr-color-brand), var(--lr-color-mix-partner) var(--lr-color-mix-active))';
  const pressed = getComputedStyle(probe).color;
  probe.remove();
  try {
    await hoverUntilMatched(handle, 'divider never reported :hover');
    await waitUntil(() => getComputedStyle(handle).backgroundColor === brand, 'divider background never eased to the hover colour');
    expect(getComputedStyle(handle).backgroundColor).to.not.equal(resting);
    await sendMouse({ type: 'down' });
    await waitUntil(() => getComputedStyle(handle).backgroundColor === pressed, 'divider background never eased to the pressed colour');
    await sendMouse({ type: 'up' });
  } finally {
    await resetMouse();
  }
});

it('lets each divider color independently theme its own interaction state', async () => {
  const element = (await fixture(html`
    <lr-split-panel
      aria-label="Resize panes"
      style="inline-size: 400px; block-size: 100px; --lr-split-panel-divider-color: rgb(12, 23, 34); --lr-split-panel-divider-hover-color: rgb(70, 80, 90); --lr-split-panel-divider-active-color: rgb(100, 110, 120)"
    ></lr-split-panel>
  `)) as LyraSplitPanel;
  const handle = divider(element);
  expect(getComputedStyle(handle).backgroundColor).to.equal('rgb(12, 23, 34)');
  try {
    await hoverUntilMatched(handle, 'divider never reported :hover');
    await waitUntil(() => getComputedStyle(handle).backgroundColor === 'rgb(70, 80, 90)', 'handle background color never reached rgb(70, 80, 90)');
    await sendMouse({ type: 'down' });
    await waitUntil(() => getComputedStyle(handle).backgroundColor === 'rgb(100, 110, 120)', 'handle background color never reached rgb(100, 110, 120)');
    await sendMouse({ type: 'up' });
  } finally {
    await resetMouse();
  }
});

it('ends a drag on cancellation or capture loss and clears transient state across reconnect', async () => {
  const element = (await fixture(html`
    <lr-split-panel style="inline-size: 400px; block-size: 100px"></lr-split-panel>
  `)) as LyraSplitPanel;

  pointer(divider(element), 'pointerdown', 9, 200);
  pointer(window, 'pointermove', 9, 240);
  await elementUpdated(element);
  pointer(window, 'pointercancel', 9, 240);
  const cancelledAt = element.position;
  pointer(window, 'pointermove', 9, 300);
  await elementUpdated(element);
  expect(element.position).to.equal(cancelledAt);

  pointer(divider(element), 'pointerdown', 10, 240);
  element.remove();
  pointer(window, 'pointermove', 10, 300);
  expect(element.position).to.equal(cancelledAt);
  document.body.append(element);
  await element.updateComplete;

  pointer(divider(element), 'pointerdown', 11, 240);
  pointer(window, 'pointermove', 11, 260);
  await elementUpdated(element);
  expect(element.position).to.be.greaterThan(cancelledAt);
  pointer(divider(element), 'lostpointercapture', 11, 260);
  const captureLostAt = element.position;
  pointer(window, 'pointermove', 11, 300);
  await elementUpdated(element);
  expect(element.position).to.equal(captureLostAt);
});

it('applies percent and pixel assignments made while detached on reconnect', async () => {
  const element = (await fixture(html`
    <lr-split-panel primary="start" style="inline-size: 400px; block-size: 100px"></lr-split-panel>
  `)) as LyraSplitPanel;

  element.remove();
  element.positionInPixels = 80;
  document.body.append(element);
  await new Promise<void>((resolve) => queueMicrotask(resolve));
  expect(element.positionInPixels).to.be.closeTo(80, 1);
  expect(element.position).to.be.closeTo(20, 0.5);

  element.remove();
  element.position = 35;
  document.body.append(element);
  await new Promise<void>((resolve) => queueMicrotask(resolve));
  expect(element.position).to.be.closeTo(35, 0.5);
  expect(element.positionInPixels).to.be.closeTo(140, 1);
});

it('makes disabled split panels inert while retaining explicit separator state', async () => {
  const element = (await fixture(html`
    <lr-split-panel disabled style="inline-size: 400px; block-size: 100px"></lr-split-panel>
  `)) as LyraSplitPanel;
  const handle = divider(element);

  expect(handle.getAttribute('role')).to.equal('separator');
  expect(handle.getAttribute('aria-disabled')).to.equal('true');
  expect(handle.tabIndex).to.equal(-1);
  keydown(element, 'ArrowRight');
  pointer(handle, 'pointerdown', 12, 200);
  pointer(window, 'pointermove', 12, 260);
  await elementUpdated(element);
  expect(element.position).to.equal(50);
});

it('localizes the separator name, honors host aria-label, and exposes value state', async () => {
  const localized = (await fixture(html`
    <lr-split-panel
      lang="ar-EG"
      .strings=${{ resizeDivider: 'فاصل {a} و{b}' }}
      style="inline-size: 400px; block-size: 100px"
    ></lr-split-panel>
  `)) as LyraSplitPanel;
  const labelled = (await fixture(html`
    <lr-split-panel aria-label="Resize navigation" style="inline-size: 400px"></lr-split-panel>
  `)) as LyraSplitPanel;

  const number = new Intl.NumberFormat('ar-EG');
  expect(divider(localized).getAttribute('aria-label')).to.equal(
    `فاصل ${number.format(1)} و${number.format(2)}`,
  );
  expect(divider(labelled).getAttribute('aria-label')).to.equal('Resize navigation');
  expect(divider(labelled).getAttribute('aria-valuenow')).to.equal('50');
  expect(divider(labelled).getAttribute('aria-disabled')).to.equal('false');
});

it('updates the localized percentage when ResizeObserver synchronizes a primary pane that retains pixels', async () => {
  const observer = installResizeObserverStub();
  try {
    const element = (await fixture(html`
      <lr-split-panel
        lang="ar-EG"
        primary="start"
        position-in-pixels="100"
        style="inline-size: 400px; block-size: 100px"
        .strings=${{ resizeValuePercent: 'النسبة {value} بالمئة' }}
      ></lr-split-panel>
    `)) as LyraSplitPanel;

    const handle = divider(element);
    expect(element.positionInPixels).to.be.closeTo(100, 1);
    expect(handle.getAttribute('aria-valuenow')).to.equal('25');
    expect(handle.getAttribute('aria-valuetext')).to.equal(
      `النسبة ${new Intl.NumberFormat('ar-EG').format(25)} بالمئة`,
    );

    element.style.inlineSize = '600px';
    observer.callbacks[0]!([], {} as ResizeObserver);

    expect(element.position).to.be.closeTo(100 / 6, 0.5);
    expect(element.positionInPixels).to.be.closeTo(100, 1);
    expect(handle.getAttribute('aria-valuenow')).to.equal('17');
    expect(handle.getAttribute('aria-valuetext')).to.equal(
      `النسبة ${new Intl.NumberFormat('ar-EG').format(17)} بالمئة`,
    );
  } finally {
    observer.restore();
  }
});

it('guards non-finite numeric inputs before they reach layout or snap math', async () => {
  const element = (await fixture(html`
    <lr-split-panel style="inline-size: 400px; block-size: 100px"></lr-split-panel>
  `)) as LyraSplitPanel;

  element.position = Number.NaN;
  element.positionInPixels = Number.POSITIVE_INFINITY;
  element.snapThreshold = Number.NaN;
  await elementUpdated(element);
  expect(element.position).to.equal(50);
  expect(element.positionInPixels).to.be.closeTo(200, 1);
    expect(base(element).style.getPropertyValue('--_lr-split-panel-start-position')).to.not.include(
    'NaN',
  );
});

it('is accessible with populated start, end, and custom divider slots', async () => {
  const bare = await fixture(html`<lr-split-panel></lr-split-panel>`);
  await expect(bare).to.be.accessible();

  const element = await fixture(html`
    <lr-split-panel aria-label="Resize editor panes" style="inline-size: 400px; block-size: 200px">
      <section slot="start" aria-label="Source">Source</section>
      <span slot="divider" aria-hidden="true">⋮</span>
      <section slot="end" aria-label="Preview">Preview</section>
    </lr-split-panel>
  `);
  await expect(element).to.be.accessible();
});

it('keeps custom divider content inert while preserving the separator as the sole resize control', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div>
      <button id="outside" type="button">Outside</button>
      <lr-split-panel aria-label="Resize editor panes" style="inline-size: 400px; block-size: 200px">
        <section slot="start" aria-label="Source">Source</section>
        <button id="divider-source" slot="divider" type="button">Separate divider action</button>
        <section slot="end" aria-label="Preview">Preview</section>
      </lr-split-panel>
    </div>
  `);
  const element = wrapper.querySelector<LyraSplitPanel>('lr-split-panel')!;
  const outside = wrapper.querySelector<HTMLButtonElement>('#outside')!;
  const source = wrapper.querySelector<HTMLButtonElement>('#divider-source')!;
  await element.updateComplete;

  expect(source.inert).to.equal(true);
  outside.focus();
  source.focus();
  expect(wrapper.ownerDocument.activeElement?.id).to.equal('outside');

  divider(element).focus();
  expect(element.shadowRoot!.activeElement?.getAttribute('role')).to.equal('separator');
  await expect(element).to.be.accessible();
});

it('restores only library-owned divider-source inert state after reassignment and disconnect', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div>
      <lr-split-panel style="inline-size: 400px; block-size: 200px">
        <button id="released" slot="divider" type="button">Released source</button>
        <button id="authored" slot="divider" type="button" inert>Author inert source</button>
      </lr-split-panel>
    </div>
  `);
  const element = wrapper.querySelector<LyraSplitPanel>('lr-split-panel')!;
  const released = wrapper.querySelector<HTMLButtonElement>('#released')!;
  const authored = wrapper.querySelector<HTMLButtonElement>('#authored')!;
  await element.updateComplete;

  expect(released.inert).to.equal(true);
  expect(authored.inert).to.equal(true);

  released.inert = false;
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  expect(released.inert).to.equal(true);

  released.slot = 'start';
  authored.slot = 'start';
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  expect(released.hasAttribute('inert')).to.equal(false);
  expect(authored.inert).to.equal(true);

  released.slot = 'divider';
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  expect(released.inert).to.equal(true);
  element.remove();
  expect(released.hasAttribute('inert')).to.equal(false);
  expect(authored.inert).to.equal(true);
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

it('drags along the block axis using clientY in vertical orientation', async () => {
  const element = (await fixture(html`
    <lr-split-panel
      orientation="vertical"
      style="inline-size: 300px; block-size: 200px"
    ></lr-split-panel>
  `)) as LyraSplitPanel;

  pointer(divider(element), 'pointerdown', 40, 0, 100);
  pointer(window, 'pointermove', 40, 0, 140);
  await elementUpdated(element);
  expect(element.position).to.be.greaterThan(50);
  pointer(window, 'pointerup', 40, 0, 140);
});

it('defers measurement until the host reports a nonzero size along its resize axis', async () => {
  const element = (await fixture(html`
    <lr-split-panel style="display: block; inline-size: 0; block-size: 0"></lr-split-panel>
  `)) as LyraSplitPanel;
  await elementUpdated(element);
  expect(element.positionInPixels).to.equal(0);
  expect(element.position).to.equal(50);
});

it('recovers the pre-snap position when a custom snap function throws', async () => {
  const element = (await fixture(html`
    <lr-split-panel style="inline-size: 400px; block-size: 100px"></lr-split-panel>
  `)) as LyraSplitPanel;
  element.snap = () => {
    throw new Error('boom');
  };
  await elementUpdated(element);

  pointer(divider(element), 'pointerdown', 41, 200);
  pointer(window, 'pointermove', 41, 260);
  await elementUpdated(element);
  expect(element.positionInPixels).to.be.closeTo(260, 1);
  pointer(window, 'pointerup', 41, 260);
});

it('rejects a snap length that does not match the px/percent grammar', () => {
  const element = document.createElement('lr-split-panel') as LyraSplitPanel;
  const withPrivates = element as unknown as {
    readonly normalizedSnapTokens: readonly unknown[];
  };
  element.snap = 'bogus';
  expect(withPrivates.normalizedSnapTokens).to.have.lengthOf(0);
});

it('rejects a snap token whose numeric value overflows instead of treating it as zero', () => {
  const element = document.createElement('lr-split-panel') as LyraSplitPanel;
  const withPrivates = element as unknown as {
    readonly normalizedSnapTokens: readonly unknown[];
    applySnap(position: number, size: number): number;
  };
  const overflow = `${'9'.repeat(400)}px`;
  element.snap = overflow;
  element.snapThreshold = 400;
  expect(withPrivates.normalizedSnapTokens).to.have.lengthOf(0);
  expect(withPrivates.applySnap(210, 400)).to.equal(210);
});

it('discards repeat() snap candidates that land outside the resizable range', async () => {
  const element = (await fixture(html`
    <lr-split-panel
      snap="repeat(150px)"
      snap-threshold="200"
      style="inline-size: 400px; block-size: 100px"
    ></lr-split-panel>
  `)) as LyraSplitPanel;

  pointer(divider(element), 'pointerdown', 43, 200);
  pointer(window, 'pointermove', 43, 380);
  await elementUpdated(element);
  expect(element.positionInPixels).to.be.closeTo(300, 1);
  pointer(window, 'pointerup', 43, 380);
});

it('normalizes primary assignments: no-ops on repeats, invalid values reset to unset', async () => {
  const element = (await fixture(html`
    <lr-split-panel style="inline-size: 400px; block-size: 100px"></lr-split-panel>
  `)) as LyraSplitPanel;
  await elementUpdated(element);
  expect(element.primary).to.equal(undefined);

  element.primary = 'start'; // first assignment away from unset, while already measured
  await elementUpdated(element);
  expect(element.primary).to.equal('start');
  const afterFirst = element.positionInPixels;

  element.primary = 'start'; // redundant re-assignment: no-op
  await elementUpdated(element);
  expect(element.positionInPixels).to.equal(afterFirst);

  (element as unknown as { primary: string }).primary = 'middle'; // invalid runtime value resets to unset
  await elementUpdated(element);
  expect(element.primary).to.equal(undefined);
});

it('flips orientation back to horizontal when the vertical alias is cleared', async () => {
  const element = (await fixture(html`
    <lr-split-panel vertical style="inline-size: 400px; block-size: 200px"></lr-split-panel>
  `)) as LyraSplitPanel;
  expect(element.orientation).to.equal('vertical');

  element.vertical = false;
  await elementUpdated(element);
  expect(element.orientation).to.equal('horizontal');
  expect(element.vertical).to.be.false;
});

it('reverts to the empty default when the snap attribute is removed', async () => {
  const element = await fixture<LyraSplitPanel>(
    html`<lr-split-panel snap="25% 200px"></lr-split-panel>`,
  );
  expect(element.snap).to.equal('25% 200px');

  element.removeAttribute('snap');
  await elementUpdated(element);
  expect(element.snap).to.equal('');
});

it('ignores pointer events from an unrelated pointer while a drag is active', async () => {
  const element = (await fixture(html`
    <lr-split-panel style="inline-size: 400px; block-size: 100px"></lr-split-panel>
  `)) as LyraSplitPanel;

  pointer(divider(element), 'pointerdown', 50, 200);
  pointer(window, 'pointermove', 51, 260); // unrelated pointerId, ignored
  await elementUpdated(element);
  expect(element.position).to.equal(50);

  pointer(window, 'pointerup', 51, 260); // unrelated pointerId, ignored
  await elementUpdated(element);
  expect(element.position).to.equal(50);

  pointer(window, 'pointermove', 50, 260); // the real pointer still drags
  await elementUpdated(element);
  expect(element.position).to.be.greaterThan(50);
  pointer(window, 'pointerup', 50, 260);
});

it('inverts pointer-drag direction when primary is end', async () => {
  const element = (await fixture(html`
    <lr-split-panel primary="end" style="inline-size: 400px; block-size: 100px"></lr-split-panel>
  `)) as LyraSplitPanel;

  pointer(divider(element), 'pointerdown', 52, 200);
  pointer(window, 'pointermove', 52, 260);
  await elementUpdated(element);
  expect(element.position).to.be.lessThan(50);
  pointer(window, 'pointerup', 52, 260);
});

it('resizes smaller on ArrowLeft in LTR', async () => {
  const element = (await fixture(html`
    <lr-split-panel style="inline-size: 400px; block-size: 100px"></lr-split-panel>
  `)) as LyraSplitPanel;
  keydown(element, 'ArrowLeft');
  await elementUpdated(element);
  expect(element.position).to.be.lessThan(50);
});

it('inverts keyboard-arrow direction when primary is end', async () => {
  const element = (await fixture(html`
    <lr-split-panel primary="end" style="inline-size: 400px; block-size: 100px"></lr-split-panel>
  `)) as LyraSplitPanel;
  keydown(element, 'ArrowRight');
  await elementUpdated(element);
  expect(element.position).to.be.lessThan(50);
});

it('ignores keys that map to no resize action', async () => {
  const element = (await fixture(html`
    <lr-split-panel style="inline-size: 400px; block-size: 100px"></lr-split-panel>
  `)) as LyraSplitPanel;
  keydown(element, 'ArrowUp'); // vertical-only key on a horizontal panel
  await elementUpdated(element);
  expect(element.position).to.equal(50);
});

it('tolerates releasePointerCapture rejecting an already-released capture', async () => {
  const element = (await fixture(html`
    <lr-split-panel style="inline-size: 400px; block-size: 100px"></lr-split-panel>
  `)) as LyraSplitPanel;
  const handle = divider(element);
  const originalRelease = handle.releasePointerCapture.bind(handle);
  handle.releasePointerCapture = () => {
    throw new DOMException('Already released', 'InvalidStateError');
  };
  try {
    // `sendMouse` resolves when the synthesized command completes, not when the engine has
    // processed the pointer event -- so a press dispatched straight after a single move can miss a
    // divider that settled elsewhere, and reading `data-dragging` straight after the release can
    // sample a drag the engine has not ended yet. Land the pointer with hoverUntilMatched(), then
    // wait for the drag to actually begin: without that, "never dragged at all" and "released
    // cleanly despite the throwing capture" are indistinguishable, and the release stub is only
    // reached while a capture is in place.
    await hoverUntilMatched(handle, 'divider never reported :hover');
    await sendMouse({ type: 'down' });
    await waitUntil(
      () => handle.hasAttribute('data-dragging'),
      'pressing the divider never started a drag',
    );
    await sendMouse({ type: 'up' });
    await waitUntil(
      () => !handle.hasAttribute('data-dragging'),
      'the divider never left its dragging state after releasePointerCapture threw',
    );
    await elementUpdated(element);
    expect(handle.hasAttribute('data-dragging')).to.equal(false);
  } finally {
    handle.releasePointerCapture = originalRelease;
    await resetMouse();
  }
});

for (const orientation of ['horizontal', 'vertical'] as const) {
  it(`scopes the ${orientation} divider hit floor to its own grab region`, async () => {
    const element = await fixture<LyraSplitPanel>(html`
      <lr-split-panel orientation=${orientation}
        style="inline-size: 240px; block-size: 180px; --divider-width: 1px; --divider-hit-area: 12px">
        <span slot="end" id="pane-content" style="display: block; block-size: 100%">Pane content</span>
      </lr-split-panel>
    `);
    const handle = divider(element);
    const rect = handle.getBoundingClientRect();
    const vertical = orientation === 'vertical';
    const hitAt = (offset: number) => element.shadowRoot!.elementFromPoint(
      rect.left + rect.width / 2 + (vertical ? 0 : offset),
      rect.top + rect.height / 2 + (vertical ? offset : 0),
    );
    const content = element.querySelector<HTMLElement>('#pane-content')!;
    const iconSize = getComputedStyle(content).getPropertyValue('--lr-icon-button-size');

    expect(vertical ? rect.height : rect.width).to.be.closeTo(1, 0.5);
    expect(hitAt(14) === handle, 'default floor enlarges the hit target').to.equal(true);
    element.style.setProperty('--lr-split-panel-divider-min-hit-area', '12px');
    expect(hitAt(4) === handle, 'narrow target still extends past the divider').to.equal(true);
    expect(hitAt(14) === handle, 'neighboring pane falls outside the narrow target').to.equal(false);
    expect(getComputedStyle(content).getPropertyValue('--lr-icon-button-size')).to.equal(iconSize);

    element.style.setProperty('--lr-split-panel-divider-hit-area', '40px');
    expect(hitAt(14) === handle, 'requested hit area can exceed the scoped floor').to.equal(true);
  });
}

it('renders the start position without inline style attribute writes (style-src CSP)', async () => {
  let el!: LyraSplitPanel;
  const writes = await recordInlineStyleWrites(async () => {
    el = await fixture<LyraSplitPanel>(html`<lr-split-panel position="30"></lr-split-panel>`);
    await el.updateComplete;
    el.position = 40;
    await el.updateComplete;
  });
  expect(writes).to.deep.equal([]);
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  const value = base.style.getPropertyValue('--_lr-split-panel-start-position');
  expect(value.endsWith('%')).to.equal(true);
  expect(Number.parseFloat(value)).to.be.closeTo(40, 0.5);
});

describe('divider storage and reset', () => {
  const name = 'split-panel-layout-test';
  const key = `lr-split-panel:${name}:position`;
  let previous: string | null;
  beforeEach(() => { previous = localStorage.getItem(key); localStorage.removeItem(key); });
  afterEach(() => {
    if (previous === null) localStorage.removeItem(key);
    else localStorage.setItem(key, previous);
  });

  it('restores a committed percentage on a new mount and respects an explicit default-valued binding', async () => {
    const split = await fixture<LyraSplitPanel>(html`<lr-split-panel storage-key=${name} default-position="30"
      style="inline-size:400px;block-size:100px"></lr-split-panel>`);
    expect(split.position).to.be.closeTo(30, 0.01);
    keydown(split, 'ArrowRight');
    const restored = await fixture<LyraSplitPanel>(html`<lr-split-panel storage-key=${name} default-position="30"
      style="inline-size:600px;block-size:100px"></lr-split-panel>`);
    expect(restored.position).to.be.closeTo(31, 0.01);
    const controlled = await fixture<LyraSplitPanel>(html`<lr-split-panel storage-key=${name} .position=${50}
      style="inline-size:600px;block-size:100px"></lr-split-panel>`);
    expect(controlled.position).to.be.closeTo(50, 0.01);
  });

  for (const gesture of ['dblclick', 'Enter']) {
    it(`synchronizes the restored pane and separator on ${gesture} reset`, async () => {
      localStorage.setItem(key, JSON.stringify({ version: 1, primary: 'start', value: 160 }));
      const split = await fixture<LyraSplitPanel>(html`<lr-split-panel storage-key=${name} primary="start"
        default-position="36" style="inline-size:400px;block-size:100px"></lr-split-panel>`);
      const pane = split.shadowRoot!.querySelector<HTMLElement>('[part~="start"]')!;
      const separator = divider(split);
      const expectLayout = (percent: number, pixels: number) => {
        expect(split.position).to.be.closeTo(percent, 0.01);
        expect(split.positionInPixels).to.be.closeTo(pixels, 0.01);
        expect(pane.getBoundingClientRect().width).to.be.closeTo(pixels, 0.1);
        expect(separator.getAttribute('aria-valuenow')).to.equal(String(percent));
        expect(separator.getAttribute('aria-valuetext')).to.equal(`${percent} percent`);
      };
      expectLayout(40, 160);
      if (gesture === 'Enter') keydown(split, 'Enter');
      else separator.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      await split.updateComplete;
      expectLayout(36, 144);
    });
  }

  it('restores pixels from the primary edge and routes both reset gestures through the cancelable resize', async () => {
    const split = await fixture<LyraSplitPanel>(html`<lr-split-panel storage-key=${name} primary="end" dir="rtl"
      default-position="25" style="inline-size:400px;block-size:100px"></lr-split-panel>`);
    keydown(split, 'ArrowRight');
    const pixels = split.positionInPixels;
    const restored = await fixture<LyraSplitPanel>(html`<lr-split-panel storage-key=${name} primary="end" dir="rtl"
      default-position="25" style="inline-size:600px;block-size:100px"></lr-split-panel>`);
    expect(restored.positionInPixels).to.be.closeTo(pixels, 1);
    let resets = 0;
    restored.addEventListener('lr-reset', () => resets++);
    restored.addEventListener('lr-resize-request', event => event.preventDefault(), { once: true });
    keydown(restored, 'Enter');
    expect(resets).to.equal(0);
    expect(restored.positionInPixels).to.be.closeTo(pixels, 1);
    divider(restored).dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(resets).to.equal(1);
    expect(restored.position).to.be.closeTo(25, 0.01);
    restored.position = 40;
    keydown(restored, 'Enter');
    expect(resets).to.equal(2);
    expect(restored.position).to.be.closeTo(25, 0.01);
    restored.disabled = true;
    restored.position = 40;
    keydown(restored, 'Enter');
    divider(restored).dispatchEvent(new MouseEvent('dblclick'));
    expect(resets).to.equal(2);
    expect(restored.position).to.be.closeTo(40, 0.01);
  });

  it('ignores malformed storage and leaves reset gestures inert without a default', async () => {
    localStorage.setItem(key, '{"version":1,"primary":null,"value":105}');
    const split = await fixture<LyraSplitPanel>(html`<lr-split-panel storage-key=${name}
      style="inline-size:400px;block-size:100px"></lr-split-panel>`);
    expect(split.position).to.equal(50);
    split.position = 60;
    divider(split).dispatchEvent(new MouseEvent('dblclick'));
    keydown(split, 'Enter');
    expect(split.position).to.equal(60);
    expect(localStorage.getItem(key)).to.equal('{"version":1,"primary":null,"value":105}');
  });
});
