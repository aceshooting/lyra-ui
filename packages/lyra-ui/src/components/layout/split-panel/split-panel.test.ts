import { recordInlineStyleWrites } from '../../../../test/inline-style-writes.js';
import { elementUpdated, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { layoutPassDone } from '../../../../test/layout-pass.js';
import '../../lr-split-panel.js';
import { SNAP_NONE, type LyraSplitPanel } from '../../lr-split-panel.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
// Registers the real shipped `ar` catalog's `layout` slice so the `lang="ar-EG"` tests below
// can render without tripping the dev-mode locale-fallback warning that strict-console platform
// lanes treat as fatal (each overrides only one of the two keys the component resolves).
import '../../../translations/ar/layout.js';
import { divider, base, keydown, pointer, installResizeObserverStub } from '../../../../test/split-panel-fixtures.js';

it('exports a no-op snap function from the granular component route', () => {
  expect(SNAP_NONE({ pos: 37, size: 200, snapThreshold: 12 })).to.equal(37);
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

it('ends the divider position at the panes, so moving the divider never restyles their content', async () => {
  const element = (await fixture(html`
    <lr-split-panel style="inline-size: 400px; block-size: 200px"><p slot="start">A</p><p slot="end">B</p></lr-split-panel>
  `)) as LyraSplitPanel;
  element.position = 25;
  await elementUpdated(element);
  expect(element.positionInPixels).to.be.closeTo(100, 1);
  for (const child of element.children)
    expect(getComputedStyle(child).getPropertyValue('--_lr-split-panel-start-position').trim()).to.equal('');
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
    await layoutPassDone();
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
    await layoutPassDone();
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
    await layoutPassDone();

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
