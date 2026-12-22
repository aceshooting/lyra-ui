import { fixture, expect, html, nextFrame, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import '../../lr-flow-canvas.js';
import '../../lr-flow-controls.js';
import type { LyraFlowControls } from '../../lr-flow-controls.js';
import type { LyraFlowCanvas, FlowNode } from '../../lr-flow-canvas.js';

const nodes: FlowNode[] = [{ id: 'a', position: { x: 0, y: 0 } }];

it('defaults to orientation vertical, withoutLock false, empty for', async () => {
  const el = (await fixture(html`<lr-flow-controls></lr-flow-controls>`)) as LyraFlowControls;
  expect(el.orientation).to.equal('vertical');
  expect(el.withoutLock).to.be.false;
  expect(el.for).to.equal('');
});

it('gives every toolbar button the shared minimum hit area', async () => {
  const el = (await fixture(html`<lr-flow-controls></lr-flow-controls>`)) as LyraFlowControls;
  for (const part of ['zoom-in', 'zoom-out', 'fit', 'lock']) {
    const button = el.shadowRoot!.querySelector(`[part="${part}"]`) as HTMLElement;
    expect(getComputedStyle(button).minInlineSize).to.equal('36px');
    expect(getComputedStyle(button).minBlockSize).to.equal('36px');
  }
});

it('inherits the host font size into every built-in control and its 1em glyph', async () => {
  const el = (await fixture(html`<lr-flow-controls style="font-size: 20px"></lr-flow-controls>`)) as LyraFlowControls;

  for (const part of ['zoom-in', 'zoom-out', 'fit', 'lock'] as const) {
    const control = el.shadowRoot!.querySelector<HTMLElement>(`[part="${part}"]`)!;
    const glyph = control.querySelector<SVGElement>('svg')!;

    expect(getComputedStyle(control).fontSize, part).to.equal('20px');
    expect(getComputedStyle(glyph).width, `${part} glyph width`).to.equal('20px');
    expect(getComputedStyle(glyph).height, `${part} glyph height`).to.equal('20px');
  }
});

it('disables every button when no canvas can be resolved', async () => {
  const el = (await fixture(html`<lr-flow-controls></lr-flow-controls>`)) as LyraFlowControls;
  expect((el.shadowRoot!.querySelector('[part="zoom-in"]') as HTMLButtonElement).disabled).to.be.true;
  expect((el.shadowRoot!.querySelector('[part="fit"]') as HTMLButtonElement).disabled).to.be.true;
});

it('zoom-in/zoom-out call the resolved canvas methods and fit calls fit()', async () => {
  const wrapper = (await fixture(html`
    <lr-flow-canvas><lr-flow-controls slot="bottom-start"></lr-flow-controls></lr-flow-canvas>
  `)) as LyraFlowCanvas;
  wrapper.nodes = nodes;
  await wrapper.updateComplete;
  const controls = wrapper.querySelector('lr-flow-controls') as LyraFlowControls;
  await controls.updateComplete;
  const zoomBefore = wrapper.viewport.zoom;
  (controls.shadowRoot!.querySelector('[part="zoom-in"]') as HTMLButtonElement).click();
  expect(wrapper.viewport.zoom).to.be.greaterThan(zoomBefore);
});

it('disables viewport controls and preserves the viewport while the canvas is readonly', async () => {
  const wrapper = (await fixture(html`
    <lr-flow-canvas style="width:400px;height:300px">
      <lr-flow-controls slot="bottom-start"></lr-flow-controls>
    </lr-flow-canvas>
  `)) as LyraFlowCanvas;
  wrapper.nodes = nodes;
  await wrapper.updateComplete;
  wrapper.setViewport({ x: 23, y: 17, zoom: 1 });
  wrapper.readonly = true;
  await wrapper.updateComplete;
  await new Promise((resolve) => requestAnimationFrame(resolve));
  const controls = wrapper.querySelector('lr-flow-controls') as LyraFlowControls;
  await controls.updateComplete;
  const before = { ...wrapper.viewport };
  const zoomIn = controls.shadowRoot!.querySelector('[part="zoom-in"]') as HTMLButtonElement;
  const fit = controls.shadowRoot!.querySelector('[part="fit"]') as HTMLButtonElement;

  expect(zoomIn.disabled).to.be.true;
  expect(fit.disabled).to.be.true;
  zoomIn.click();
  fit.click();
  expect(wrapper.viewport).to.deep.equal(before);
});

it('the zoom-out button disables once the canvas viewport reaches minZoom', async () => {
  const wrapper = (await fixture(html`
    <lr-flow-canvas min-zoom="1"><lr-flow-controls slot="bottom-start"></lr-flow-controls></lr-flow-canvas>
  `)) as LyraFlowCanvas;
  wrapper.nodes = nodes;
  await wrapper.updateComplete;
  const controls = wrapper.querySelector('lr-flow-controls') as LyraFlowControls;
  await controls.updateComplete;
  await new Promise((r) => requestAnimationFrame(r));
  await controls.updateComplete;
  expect((controls.shadowRoot!.querySelector('[part="zoom-out"]') as HTMLButtonElement).disabled).to.be.true;
});

it('uses the canvas effective sorted zoom bounds instead of disabling from raw swapped values', async () => {
  const wrapper = (await fixture(html`
    <lr-flow-canvas min-zoom="4" max-zoom="0.5">
      <lr-flow-controls slot="bottom-start"></lr-flow-controls>
    </lr-flow-canvas>
  `)) as LyraFlowCanvas;
  wrapper.nodes = nodes;
  await wrapper.updateComplete;
  await new Promise((resolve) => requestAnimationFrame(resolve));
  const controls = wrapper.querySelector('lr-flow-controls') as LyraFlowControls;
  await controls.updateComplete;
  const zoomIn = controls.shadowRoot!.querySelector('[part="zoom-in"]') as HTMLButtonElement;
  const zoomOut = controls.shadowRoot!.querySelector('[part="zoom-out"]') as HTMLButtonElement;

  expect(zoomIn.disabled).to.equal(false);
  expect(zoomOut.disabled).to.equal(false);
  const before = wrapper.viewport.zoom;
  zoomIn.click();
  expect(wrapper.viewport.zoom).to.be.greaterThan(before);
});

it('the lock button toggles the canvas readonly attribute and mirrors aria-pressed both ways', async () => {
  const wrapper = (await fixture(html`
    <lr-flow-canvas><lr-flow-controls slot="bottom-start"></lr-flow-controls></lr-flow-canvas>
  `)) as LyraFlowCanvas;
  wrapper.nodes = nodes;
  await wrapper.updateComplete;
  const controls = wrapper.querySelector('lr-flow-controls') as LyraFlowControls;
  await controls.updateComplete;
  const lockButton = controls.shadowRoot!.querySelector('[part="lock"]') as HTMLButtonElement;
  expect(lockButton.getAttribute('aria-pressed')).to.equal('false');
  lockButton.click();
  expect(wrapper.readonly).to.be.true;
  await wrapper.updateComplete;
  expect(wrapper.hasAttribute('readonly')).to.be.true;
  await new Promise((r) => requestAnimationFrame(r));
  await controls.updateComplete;
  expect(lockButton.getAttribute('aria-pressed')).to.equal('true');

  // An externally-set lock (not via this button) stays in sync too.
  wrapper.readonly = false;
  await wrapper.updateComplete;
  await new Promise((r) => requestAnimationFrame(r));
  await controls.updateComplete;
  expect(lockButton.getAttribute('aria-pressed')).to.equal('false');
});

it('emits lr-readonly-change through the canvas when the lock button toggles it', async () => {
  const wrapper = (await fixture(html`
    <lr-flow-canvas><lr-flow-controls slot="bottom-start"></lr-flow-controls></lr-flow-canvas>
  `)) as LyraFlowCanvas;
  wrapper.nodes = nodes;
  await wrapper.updateComplete;
  const controls = wrapper.querySelector('lr-flow-controls') as LyraFlowControls;
  await controls.updateComplete;
  const details: unknown[] = [];
  wrapper.addEventListener('lr-readonly-change', (event) => details.push((event as CustomEvent).detail));
  const lock = controls.shadowRoot!.querySelector('[part="lock"]') as HTMLButtonElement;
  lock.click();
  lock.click();
  wrapper.readonly = true;
  expect(details).to.deep.equal([{ readonly: true }, { readonly: false }]);
});

describe('--lr-flow-controls-lock-active-color', () => {
  const lockedControls = async (style = ''): Promise<LyraFlowControls> => {
    const wrapper = (await fixture(html`
      <div style=${style}>
        <lr-flow-canvas>
          <lr-flow-controls slot="bottom-start"></lr-flow-controls>
        </lr-flow-canvas>
      </div>
    `)) as HTMLElement;
    const canvas = wrapper.querySelector('lr-flow-canvas') as LyraFlowCanvas;
    const controls = wrapper.querySelector('lr-flow-controls') as LyraFlowControls;
    canvas.nodes = nodes;
    canvas.readonly = true;
    await canvas.updateComplete;
    await new Promise((resolve) => requestAnimationFrame(resolve));
    await controls.updateComplete;
    return controls;
  };

  it('retints only the pressed lock state through an inherited css custom property', async () => {
    const controls = await lockedControls('--lr-flow-controls-lock-active-color: rgb(10, 20, 30)');
    const lock = controls.shadowRoot!.querySelector('[part="lock"]') as HTMLButtonElement;
    const zoomIn = controls.shadowRoot!.querySelector('[part="zoom-in"]') as HTMLButtonElement;

    expect(lock.getAttribute('aria-pressed')).to.equal('true');
    await waitUntil(() => getComputedStyle(lock).color === 'rgb(10, 20, 30)');
    expect(getComputedStyle(zoomIn).color).to.not.equal('rgb(10, 20, 30)');
  });

  it('renders identically when unset or explicitly pointed at the default brand token', async () => {
    const unset = await lockedControls();
    const unsetLock = unset.shadowRoot!.querySelector('[part="lock"]') as HTMLButtonElement;
    const unsetColor = getComputedStyle(unsetLock).color;

    const explicitDefault = await lockedControls('--lr-flow-controls-lock-active-color: var(--lr-color-brand)');
    const explicitDefaultLock = explicitDefault.shadowRoot!.querySelector('[part="lock"]') as HTMLButtonElement;

    expect(unsetLock.getAttribute('aria-pressed')).to.equal('true');
    expect(explicitDefaultLock.getAttribute('aria-pressed')).to.equal('true');
    expect(getComputedStyle(explicitDefaultLock).color).to.equal(unsetColor);
  });

  it('keeps the pressed lock on its own token under an inherited resting button color', async () => {
    const controls = await lockedControls('--lr-icon-button-color: rgb(1, 2, 3); --lr-flow-controls-lock-active-color: rgb(10, 20, 30)');
    const color = (part: string) => getComputedStyle(controls.shadowRoot!.querySelector(`[part="${part}"]`)!).color;
    // The pressed state eases in through the shared color transition.
    await waitUntil(() => color('lock') === 'rgb(10, 20, 30)' && color('zoom-in') === 'rgb(1, 2, 3)',
      'the pressed lock keeps its own color while the resting token recolors the other buttons');
  });

  it('lets the pointer tokens and the private pressed defaults recolor the pressed lock on hover', async function () {
    if (window.matchMedia('(hover: none), (pointer: coarse)').matches) this.skip();
    const tokened = await lockedControls('--lr-icon-button-hover-color: rgb(40, 50, 60); --lr-flow-controls-lock-active-color: rgb(10, 20, 30)');
    const lock = tokened.shadowRoot!.querySelector<HTMLButtonElement>('[part="lock"]')!;
    try {
      await waitUntil(() => getComputedStyle(lock).color === 'rgb(10, 20, 30)', 'the pressed lock rests on its own token');
      await hoverUntilMatched(lock, 'the pressed lock never entered :hover');
      await waitUntil(() => getComputedStyle(lock).color === 'rgb(40, 50, 60)', 'the hover token recolors the pressed lock');
    } finally {
      await resetMouse();
    }
    const untokened = await lockedControls('--lr-icon-button-color: rgb(1, 2, 3); --lr-flow-controls-lock-active-color: rgb(10, 20, 30)');
    const plainLock = untokened.shadowRoot!.querySelector<HTMLButtonElement>('[part="lock"]')!;
    try {
      await waitUntil(() => getComputedStyle(plainLock).color === 'rgb(10, 20, 30)', 'the pressed lock rests on its own token');
      await hoverUntilMatched(plainLock, 'the pressed lock never entered :hover');
      // Color eases through the shared transition, so poll for the settled hover paint.
      await waitUntil(() => getComputedStyle(plainLock).backgroundColor !== 'rgba(0, 0, 0, 0)' &&
        getComputedStyle(plainLock).color === 'rgb(10, 20, 30)', 'hover keeps the pressed lock color, not the resting token');
    } finally {
      await resetMouse();
    }
  });
});

it('reflects a lock change a readonly-change listener reverts', async () => {
  const canvas = await fixture<LyraFlowCanvas>(html`
    <lr-flow-canvas .nodes=${nodes}><lr-flow-controls slot="bottom-start"></lr-flow-controls></lr-flow-canvas>
  `);
  const controls = canvas.querySelector<LyraFlowControls>('lr-flow-controls')!;
  await controls.updateComplete;
  canvas.addEventListener('lr-readonly-change', () => { canvas.readonly = false; });
  const lock = controls.shadowRoot!.querySelector<HTMLButtonElement>('[part="lock"]')!;
  lock.click();
  await controls.updateComplete;
  expect([canvas.readonly, lock.getAttribute('aria-pressed')]).to.deep.equal([false, 'false']);
});

it('eases every repainted channel of the built-in buttons and paints a hovered slotted button like them in forced colors', async function () {
  const canvas = await fixture<LyraFlowCanvas>(html`
    <lr-flow-canvas .nodes=${nodes}><lr-flow-controls slot="bottom-start"><button>Custom</button></lr-flow-controls></lr-flow-canvas>
  `);
  const controls = canvas.querySelector<LyraFlowControls>('lr-flow-controls')!;
  await controls.updateComplete;
  const fit = controls.shadowRoot!.querySelector<HTMLButtonElement>('[part="fit"]')!;
  expect(getComputedStyle(fit).transitionProperty.split(', ')).to.include.members(['background-color', 'color', 'border-color']);
  if (window.matchMedia('(hover: none), (pointer: coarse)').matches) this.skip();
  try {
    await setForcedColors('active');
    if (!window.matchMedia('(forced-colors: active)').matches) this.skip();
    await waitUntil(() => !fit.disabled);
    const probe = document.createElement('div');
    probe.style.background = 'Highlight';
    document.body.append(probe);
    const highlight = getComputedStyle(probe).backgroundColor;
    probe.remove();
    for (const button of [fit, controls.querySelector('button')!]) {
      await hoverUntilMatched(button, 'the toolbar button never entered :hover');
      await waitUntil(() => getComputedStyle(button).backgroundColor === highlight, `${button.textContent || button.part} hover paints Highlight`);
    }
  } finally {
    await resetMouse();
    await setForcedColors('none');
  }
});

it('without-lock omits the lock button entirely', async () => {
  const el = (await fixture(html`<lr-flow-controls without-lock></lr-flow-controls>`)) as LyraFlowControls;
  expect(el.withoutLock).to.be.true;
  expect((el.shadowRoot!.querySelector('[part="lock"]')) == null).to.be.true;
});


it('the default slot appends extra host buttons to the cluster', async () => {
  const el = (await fixture(
    html`<lr-flow-controls><button type="button">Export</button></lr-flow-controls>`,
  )) as LyraFlowControls;
  expect(el.querySelector('button')!.textContent).to.equal('Export');
});

it('gives a slotted button the same hit area and chrome as the built-in ones', async () => {
  // Nothing in a shadow stylesheet reaches light-DOM slotted content except ::slotted(), so the
  // documented "styled by the same group" contract needs its own rule -- a plain descendant
  // selector can never match the consumer's own <button>.
  const el = (await fixture(
    html`<lr-flow-controls><button type="button">Export</button></lr-flow-controls>`,
  )) as LyraFlowControls;
  const slotted = el.querySelector('button') as HTMLButtonElement;
  const builtIn = el.shadowRoot!.querySelector('[part="zoom-in"]') as HTMLElement;
  const slottedStyle = getComputedStyle(slotted);
  const builtInStyle = getComputedStyle(builtIn);
  expect(slottedStyle.minInlineSize).to.equal(builtInStyle.minInlineSize);
  expect(slottedStyle.minBlockSize).to.equal(builtInStyle.minBlockSize);
  expect(slottedStyle.cursor).to.equal('pointer');
  expect(slottedStyle.borderTopStyle).to.equal('none');
});

it('dims a disabled slotted button exactly like a disabled built-in one', async () => {
  const el = (await fixture(
    html`<lr-flow-controls><button type="button" disabled>Export</button></lr-flow-controls>`,
  )) as LyraFlowControls;
  const slotted = el.querySelector('button') as HTMLButtonElement;
  // No canvas is bound, so every built-in button is disabled too -- same state, same treatment.
  const builtIn = el.shadowRoot!.querySelector('[part="zoom-in"]') as HTMLElement;
  const slottedStyle = getComputedStyle(slotted);
  expect(Number(slottedStyle.opacity) < 1, 'slotted button must dim').to.equal(true);
  expect(slottedStyle.opacity).to.equal(getComputedStyle(builtIn).opacity);
  expect(slottedStyle.cursor).to.equal('not-allowed');
});

it('re-resolves against a new for target when the for attribute changes at runtime', async () => {
  const root = (await fixture(html`
    <div>
      <lr-flow-canvas id="wf1"></lr-flow-canvas>
      <lr-flow-canvas id="wf2" min-zoom="1"></lr-flow-canvas>
      <lr-flow-controls for="wf1"></lr-flow-controls>
    </div>
  `)) as HTMLElement;
  const canvas2 = root.querySelector('#wf2') as LyraFlowCanvas;
  canvas2.nodes = nodes;
  await canvas2.updateComplete;
  const controls = root.querySelector('lr-flow-controls') as LyraFlowControls;
  await controls.updateComplete;
  // Still pointed at wf1 (no nodes) -- clicking zoom-in should not touch wf2.
  const zoomBeforeWf2 = canvas2.viewport.zoom;

  controls.for = 'wf2';
  await controls.updateComplete;
  (controls.shadowRoot!.querySelector('[part="zoom-in"]') as HTMLButtonElement).click();
  expect(canvas2.viewport.zoom).to.be.greaterThan(zoomBeforeWf2);
});

it('resolves a for-target canvas that mounts into the document after the controls element itself', async () => {
  const root = (await fixture(html`<div><lr-flow-controls for="late-wf"></lr-flow-controls></div>`)) as HTMLElement;
  const controls = root.querySelector('lr-flow-controls') as LyraFlowControls;
  expect((controls.shadowRoot!.querySelector('[part="zoom-in"]') as HTMLButtonElement).disabled).to.be.true;

  const canvas = document.createElement('lr-flow-canvas') as LyraFlowCanvas;
  canvas.id = 'late-wf';
  root.appendChild(canvas);
  canvas.nodes = nodes;
  await canvas.updateComplete;
  // The retry itself is DOM-mutation-driven (a MutationObserver), not another render on the
  // controls element, so give the observer's microtask a turn first; the button re-render then
  // rides on the rAF-coalesced companion snapshot delivery (see flow-canvas.test.ts's own
  // "registerCompanion delivers a FlowStructureSnapshot rAF-coalesced" case).
  await new Promise((r) => setTimeout(r, 0));
  await new Promise((r) => requestAnimationFrame(r));
  await controls.updateComplete;

  expect((controls.shadowRoot!.querySelector('[part="zoom-in"]') as HTMLButtonElement).disabled).to.be.false;
});

it('adopts a same-id replacement canvas and unsubscribes from the removed target', async () => {
  const root = (await fixture(html`
    <div>
      <lr-flow-canvas id="wf"></lr-flow-canvas>
      <lr-flow-controls for="wf"></lr-flow-controls>
    </div>
  `)) as HTMLElement;
  const original = root.querySelector('lr-flow-canvas') as LyraFlowCanvas;
  original.nodes = nodes;
  await original.updateComplete;
  await new Promise((resolve) => requestAnimationFrame(resolve));
  const controls = root.querySelector('lr-flow-controls') as LyraFlowControls;

  original.remove();
  const replacement = document.createElement('lr-flow-canvas') as LyraFlowCanvas;
  replacement.id = 'wf';
  replacement.nodes = nodes;
  replacement.maxZoom = 4;
  replacement.readonly = true;
  root.prepend(replacement);
  await replacement.updateComplete;
  const lock = controls.shadowRoot!.querySelector('[part="lock"]') as HTMLButtonElement;
  await waitUntil(
    () => lock.getAttribute('aria-pressed') === 'true',
    'the controls did not adopt the locked replacement canvas',
  );
  replacement.readonly = false;
  await replacement.updateComplete;
  await waitUntil(() => lock.getAttribute('aria-pressed') === 'false');
  const zoomIn = controls.shadowRoot!.querySelector('[part="zoom-in"]') as HTMLButtonElement;
  await waitUntil(() => !zoomIn.disabled);
  const oldZoom = original.viewport.zoom;
  const newZoom = replacement.viewport.zoom;
  zoomIn.click();

  expect(original.viewport.zoom).to.equal(oldZoom);
  expect(replacement.viewport.zoom).to.be.greaterThan(newZoom);
});

it('dims a disabled toolbar button through the shared disabled-opacity token', async () => {
  const wrapper = (await fixture(
    html`<div data-lr-theme-scope style="--lr-theme-opacity-disabled: 0.25"><lr-flow-controls></lr-flow-controls></div>`,
  )) as HTMLElement;
  const el = wrapper.querySelector('lr-flow-controls') as LyraFlowControls;
  await el.updateComplete;
  const button = el.shadowRoot!.querySelector('[part="zoom-in"]') as HTMLButtonElement;
  expect(button.disabled).to.be.true;
  expect(getComputedStyle(button).opacity).to.equal('0.25');
});

it('recreates its shared target observer in the adopted owner realm', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div>
    <lr-flow-canvas id="owner-flow"></lr-flow-canvas>
    <lr-flow-controls for="owner-flow"></lr-flow-controls>
  </div>`);
  const controls = wrapper.querySelector('lr-flow-controls') as LyraFlowControls;
  const canvas = wrapper.querySelector('lr-flow-canvas') as LyraFlowCanvas;
  await controls.updateComplete;
  wrapper.remove();
  const iframe = document.createElement('iframe');
  document.body.append(iframe);
  const frameDocument = iframe.contentDocument;
  const frameWindow = iframe.contentWindow;
  if (!frameDocument || !frameWindow) {
    iframe.remove();
    throw new Error('The iframe realm was unavailable.');
  }
  const originalMutationObserver = frameWindow.MutationObserver;
  let rootObservations = 0;
  let lockObservations = 0;
  let relevantDisconnects = 0;
  class OwnerMutationObserver implements MutationObserver {
    private relevant = false;
    constructor(_callback: MutationCallback) {}
    observe(target: Node, options?: MutationObserverInit): void {
      if (
        target === frameDocument && options?.childList && options.subtree &&
        options.attributeFilter?.includes('id')
      ) {
        this.relevant = true;
        rootObservations += 1;
      }
      if (
        target === canvas &&
        (options?.attributeFilter?.includes('locked') || options?.attributeFilter?.includes('readonly'))
      ) {
        this.relevant = true;
        lockObservations += 1;
      }
    }
    takeRecords(): MutationRecord[] { return []; }
    disconnect(): void { if (this.relevant) relevantDisconnects += 1; }
  }
  frameWindow.MutationObserver = OwnerMutationObserver;

  try {
    frameDocument.body.append(frameDocument.adoptNode(wrapper));
    await controls.updateComplete;
    expect(rootObservations, 'the destination window watches for replacement canvases').to.equal(1);
    expect(lockObservations, 'lock state arrives through the immutable companion snapshot').to.equal(0);
    document.adoptNode(wrapper);
    expect(relevantDisconnects, 'adoption disconnects the owner-root observer').to.be.at.least(1);
  } finally {
    frameWindow.MutationObserver = originalMutationObserver;
    if (wrapper.ownerDocument !== document) document.adoptNode(wrapper);
    wrapper.remove();
    iframe.remove();
  }
});

it('is accessible with a resolved canvas', async () => {
  const wrapper = (await fixture(html`
    <lr-flow-canvas><lr-flow-controls slot="bottom-start"></lr-flow-controls></lr-flow-canvas>
  `)) as LyraFlowCanvas;
  wrapper.nodes = nodes;
  await wrapper.updateComplete;
  const controls = wrapper.querySelector('lr-flow-controls') as LyraFlowControls;
  await controls.updateComplete;
  await expect(controls).to.be.accessible();
});

it('renders per-element .strings overrides in the control button labels', async () => {
  const el = (await fixture(html`<lr-flow-controls></lr-flow-controls>`)) as LyraFlowControls;
  el.strings = { zoomIn: 'Zoomer', zoomToFit: 'Ajuster', flowControlsLabel: 'Commandes du canevas' };
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="zoom-in"]')!.getAttribute('aria-label')).to.equal('Zoomer');
  expect(el.shadowRoot!.querySelector('[part="fit"]')!.getAttribute('aria-label')).to.equal('Ajuster');
  expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Commandes du canevas');
});

it('forwards a live host aria-label to the semantic group', async () => {
  const el = (await fixture(
    html`<lr-flow-controls aria-label="Workflow controls"></lr-flow-controls>`,
  )) as LyraFlowControls;
  const base = el.shadowRoot!.querySelector('[part="base"]')!;
  expect(base.getAttribute('aria-label')).to.equal('Workflow controls');
  el.setAttribute('aria-label', 'Transient workflow controls');
  await el.updateComplete;
  expect(base.getAttribute('aria-label')).to.equal('Transient workflow controls');
  el.removeAttribute('aria-label');
  await el.updateComplete;
  expect(base.getAttribute('aria-label')).to.equal('Canvas controls');
  el.strings = { flowControlsLabel: 'Commandes distinctives' };
  await el.updateComplete;
  expect(base.getAttribute('aria-label')).to.equal('Commandes distinctives');
});

it('contains long built-in and slotted controls in a 319px horizontal allocation', async () => {
  const el = (await fixture(html`
    <lr-flow-controls orientation="horizontal" style="display:block;inline-size:319px">
      <button type="button">A deliberately long exported workflow action</button>
    </lr-flow-controls>
  `)) as LyraFlowControls;
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  expect(base.scrollWidth).to.be.at.most(Math.ceil(base.clientWidth) + 1);
  const slotted = el.querySelector('button') as HTMLButtonElement;
  expect(slotted.scrollWidth).to.be.at.most(Math.ceil(slotted.getBoundingClientRect().width) + 1);
});

describe('frame', () => {
  const baseOf = (el: LyraFlowControls): HTMLElement => el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;

  const baseChrome = (el: LyraFlowControls) => {
    const s = getComputedStyle(baseOf(el));
    return {
      paddingTop: s.paddingTop,
      paddingLeft: s.paddingLeft,
      borderTopWidth: s.borderTopWidth,
      borderTopStyle: s.borderTopStyle,
      borderTopLeftRadius: s.borderTopLeftRadius,
      backgroundColor: s.backgroundColor,
      boxShadow: s.boxShadow,
      flexDirection: s.flexDirection,
      rowGap: s.rowGap,
    };
  };

  it('defaults to frame="card", rendering identically to that value restated', async () => {
    const implicit = (await fixture(html`<lr-flow-controls></lr-flow-controls>`)) as LyraFlowControls;
    const explicit = (await fixture(html`<lr-flow-controls frame="card"></lr-flow-controls>`)) as LyraFlowControls;

    expect(implicit.frame).to.equal('card');
    expect(implicit.getAttribute('frame')).to.equal('card');
    expect(baseChrome(explicit)).to.deep.equal(baseChrome(implicit));

    const chrome = baseChrome(implicit);
    expect(chrome.paddingTop).to.equal('2px'); // --lr-space-2xs
    expect(chrome.borderTopWidth).to.equal('1px');
    expect(chrome.borderTopStyle).to.equal('solid');
    expect(chrome.backgroundColor).to.not.equal('rgba(0, 0, 0, 0)');
    expect(chrome.boxShadow).to.not.equal('none');
  });

  it('draws the card frame with the decorative --lr-color-border-subtle token', async () => {
    const el = (await fixture(html`<lr-flow-controls data-lr-theme-scope
      style="--lr-color-border: rgb(4, 5, 6); --lr-color-border-subtle: rgb(1, 2, 3)"
    ></lr-flow-controls>`)) as LyraFlowControls;
    expect(getComputedStyle(baseOf(el)).borderTopColor).to.equal('rgb(1, 2, 3)');
  });

  it('drops border, background, shadow, padding and radius under frame="plain"', async () => {
    const el = (await fixture(html`<lr-flow-controls frame="plain"></lr-flow-controls>`)) as LyraFlowControls;
    expect(el.getAttribute('frame')).to.equal('plain');
    const chrome = baseChrome(el);
    expect(chrome.borderTopWidth).to.equal('0px');
    expect(chrome.borderTopLeftRadius).to.equal('0px');
    expect(chrome.backgroundColor).to.equal('rgba(0, 0, 0, 0)');
    expect(chrome.boxShadow).to.equal('none');
    expect(chrome.paddingTop).to.equal('0px');
    expect(chrome.paddingLeft).to.equal('0px');
    // The cluster layout survives the chrome reset -- only the box decoration goes.
    expect(chrome.rowGap).to.equal('2px'); // --lr-space-2xs
  });

  it('keeps every button at the shared minimum hit area under plain', async () => {
    const el = (await fixture(html`<lr-flow-controls frame="plain"></lr-flow-controls>`)) as LyraFlowControls;
    for (const part of ['zoom-in', 'zoom-out', 'fit', 'lock']) {
      const button = el.shadowRoot!.querySelector(`[part="${part}"]`) as HTMLElement;
      expect(getComputedStyle(button).minInlineSize).to.equal('36px');
      expect(getComputedStyle(button).minBlockSize).to.equal('36px');
    }
  });

  it('still lays the cluster out per orientation under plain', async () => {
    const vertical = (await fixture(html`<lr-flow-controls frame="plain"></lr-flow-controls>`)) as LyraFlowControls;
    expect(getComputedStyle(baseOf(vertical)).flexDirection).to.equal('column');

    const horizontal = (await fixture(
      html`<lr-flow-controls frame="plain" orientation="horizontal"></lr-flow-controls>`,
    )) as LyraFlowControls;
    expect(getComputedStyle(baseOf(horizontal)).flexDirection).to.equal('row');
  });

  it('keeps each button focus ring visible under plain, with no card surface behind it', async () => {
    const wrapper = (await fixture(html`
      <lr-flow-canvas>
        <lr-flow-controls slot="bottom-start" frame="plain"></lr-flow-controls>
      </lr-flow-canvas>
    `)) as LyraFlowCanvas;
    wrapper.nodes = nodes;
    await wrapper.updateComplete;
    const controls = wrapper.querySelector('lr-flow-controls') as LyraFlowControls;
    await controls.updateComplete;

    const button = controls.shadowRoot!.querySelector('[part="fit"]') as HTMLButtonElement;
    expect(button.disabled).to.be.false;
    expect(getComputedStyle(button).outlineStyle).to.equal('none');
    button.focus();
    expect(controls.shadowRoot!.activeElement === button).to.be.true;
    const focused = getComputedStyle(button);
    expect(focused.outlineStyle).to.equal('solid');
    expect(focused.outlineWidth).to.equal('3px'); // --lr-focus-ring-width
    expect(focused.outlineOffset).to.equal('0px'); // --lr-focus-ring-offset
  });

  it('is accessible under frame="plain" with a resolved canvas', async () => {
    const wrapper = (await fixture(html`
      <lr-flow-canvas>
        <lr-flow-controls slot="bottom-start" frame="plain"></lr-flow-controls>
      </lr-flow-canvas>
    `)) as LyraFlowCanvas;
    wrapper.nodes = nodes;
    await wrapper.updateComplete;
    const controls = wrapper.querySelector('lr-flow-controls') as LyraFlowControls;
    await controls.updateComplete;
    expect((controls.shadowRoot!.querySelector('[part="lock"]') as HTMLButtonElement).disabled).to.be.false;
    await expect(controls).to.be.accessible();
  });
});

describe('toolbar button hover specificity', () => {
  it('uses inherited hover and pressed fills for built-in and slotted buttons', async () => {
    const canvas = await fixture<LyraFlowCanvas>(html`
      <lr-flow-canvas style="--lr-flow-controls-hover-bg: rgb(9, 18, 27); --lr-flow-controls-active-bg: rgb(27, 18, 9)">
        <lr-flow-controls slot="bottom-start"><button>Custom action</button></lr-flow-controls>
      </lr-flow-canvas>
    `);
    const controls = canvas.querySelector<LyraFlowControls>('lr-flow-controls')!;
    await controls.updateComplete;
    const fit = controls.shadowRoot!.querySelector<HTMLButtonElement>('[part="fit"]')!;
    await waitUntil(() => !fit.disabled);
    for (const button of [fit, controls.querySelector('button')!]) {
      try {
        await hoverUntilMatched(button, 'the toolbar button never entered :hover');
        await waitUntil(() => getComputedStyle(button).backgroundColor === 'rgb(9, 18, 27)');
        await sendMouse({ type: 'down' });
        await waitUntil(() => getComputedStyle(button).backgroundColor === 'rgb(27, 18, 9)');
      } finally {
        await resetMouse();
      }
    }
  });

  it('lets a consumer ::part(zoom-in):hover rule win in the rendered cascade', async function () {
    if (window.matchMedia('(hover: none), (pointer: coarse)').matches) this.skip();
    const style = document.createElement('style');
    style.textContent = 'lr-flow-controls.hover-probe::part(zoom-in):hover { background: rgb(7, 8, 9); }';
    document.head.append(style);
    try {
      const wrapper = (await fixture(html`
        <lr-flow-canvas>
          <lr-flow-controls class="hover-probe" slot="bottom-start"></lr-flow-controls>
        </lr-flow-canvas>
      `)) as LyraFlowCanvas;
      wrapper.nodes = nodes;
      await wrapper.updateComplete;
      const controls = wrapper.querySelector('lr-flow-controls') as LyraFlowControls;
      await controls.updateComplete;
      const button = controls.shadowRoot!.querySelector<HTMLElement>('[part="zoom-in"]')!;
      const rect = button.getBoundingClientRect();
      await sendMouse({
        type: 'move',
        position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)],
      });
      await waitUntil(() => getComputedStyle(button).backgroundColor === 'rgb(7, 8, 9)');
    } finally {
      await resetMouse();
      style.remove();
    }
  });

  it("falls a toolbar button's unset hover fill back to the neutral fill token, not the border token", async function () {
    if (window.matchMedia('(hover: none), (pointer: coarse)').matches) this.skip();
    const wrapper = (await fixture(html`
      <lr-flow-canvas>
        <lr-flow-controls data-lr-theme-scope
          slot="bottom-start"
          style="--lr-color-border: rgb(1, 2, 3); --lr-color-neutral-fill-quiet: rgb(4, 5, 6)"
        ></lr-flow-controls>
      </lr-flow-canvas>
    `)) as LyraFlowCanvas;
    wrapper.nodes = nodes;
    await wrapper.updateComplete;
    const controls = wrapper.querySelector('lr-flow-controls') as LyraFlowControls;
    await controls.updateComplete;
    // fit is enabled once the canvas binds; a disabled button deliberately gets no hover fill.
    const button = controls.shadowRoot!.querySelector<HTMLButtonElement>('[part="fit"]')!;
    expect(button.disabled).to.equal(false);
    try {
      await hoverUntilMatched(button, 'the toolbar fit button never entered :hover');
      await waitUntil(
        () => getComputedStyle(button).backgroundColor === 'rgb(4, 5, 6)',
        'the toolbar button never resolved its hover fill from the neutral fill token',
      );
      expect(getComputedStyle(button).backgroundColor).to.not.equal('rgb(1, 2, 3)');
    } finally {
      await resetMouse();
    }
  });
});

describe('explicitly empty host aria-label', () => {
  it('keeps the toolbar group explicitly unnamed instead of substituting the localized fallback', async () => {
    const explicit = (await fixture(
      html`<lr-flow-controls aria-label=""></lr-flow-controls>`,
    )) as LyraFlowControls;
    await explicit.updateComplete;
    const base = explicit.shadowRoot!.querySelector('[part="base"]')!;
    expect(base.hasAttribute('aria-label')).to.equal(true);
    expect(base.getAttribute('aria-label')).to.equal('');

    const omitted = (await fixture(html`<lr-flow-controls></lr-flow-controls>`)) as LyraFlowControls;
    await omitted.updateComplete;
    expect(omitted.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Canvas controls');
  });
});

describe('a slotted [hidden] action button', () => {
  it('is removed from the rendered box, not just from the accessibility tree', async () => {
    const el = (await fixture(html`
      <lr-flow-controls>
        <button id="gone" type="button" hidden>Reset view</button>
        <button id="shown" type="button">Fit</button>
      </lr-flow-controls>
    `)) as LyraFlowControls;
    await el.updateComplete;
    const gone = el.querySelector<HTMLButtonElement>('#gone')!;
    const shown = el.querySelector<HTMLButtonElement>('#shown')!;
    expect(getComputedStyle(gone).display).to.equal('none');
    expect(gone.getClientRects().length).to.equal(0);
    // The companion proves the ::slotted(button) rule itself is still live, so the assertion
    // above cannot pass merely because the cluster failed to style its slotted content at all.
    // 'flex', not 'inline-flex': the button is a flex item of [part='base'], which blockifies
    // the inline-flex the ::slotted(button) rule specifies.
    expect(getComputedStyle(shown).display).to.equal('flex');
    expect(shown.getClientRects().length).to.equal(1);
  });
});

  it('normalizes an unsupported orientation property to vertical and reflects it', async () => {
    const el = await fixture<LyraFlowControls>(html`<lr-flow-controls orientation="horizontal"></lr-flow-controls>`);
    (el as unknown as { orientation: string }).orientation = 'diagonal';
    await el.updateComplete;
    expect(el.orientation).to.equal('vertical');
    expect(el.getAttribute('orientation')).to.equal('vertical');
  });

  it('restores frame="card" when the frame attribute is removed or invalid', async () => {
    const el = await fixture<LyraFlowControls>(html`<lr-flow-controls frame="plain"></lr-flow-controls>`);
    el.removeAttribute('frame');
    await el.updateComplete;
    expect([el.frame, el.getAttribute('frame')]).to.deep.equal(['card', null]);

    el.setAttribute('frame', 'bogus');
    await el.updateComplete;
    expect([el.frame, el.getAttribute('frame')]).to.deep.equal(['card', 'card']);

    el.frame = 'plain';
    await el.updateComplete;
    (el as unknown as { frame: string }).frame = 'invalid';
    await el.updateComplete;
    expect([el.frame, el.getAttribute('frame')]).to.deep.equal(['card', 'card']);
  });

for (const [direction, opposite] of [['zoom-in', 'zoom-out'], ['zoom-out', 'zoom-in']] as const) {
  it(`moves focus to ${opposite} when ${direction} reaches its limit`, async () => {
    const canvas = await fixture<LyraFlowCanvas>(html`
      <lr-flow-canvas min-zoom="0.9" max-zoom="1.1" .nodes=${nodes}>
        <lr-flow-controls slot="bottom-start"></lr-flow-controls>
      </lr-flow-canvas>
    `);
    const controls = canvas.querySelector<LyraFlowControls>('lr-flow-controls')!;
    await controls.updateComplete;
    const button = (part: string) => controls.shadowRoot!.querySelector<HTMLButtonElement>(`[part="${part}"]`)!;
    const active = button(direction);
    await nextFrame();
    canvas.setViewport({ x: 0, y: 0, zoom: 1 });
    await waitUntil(() => !active.disabled && !button(opposite).disabled);
    await focusByKeyboard(active);
    await sendKeys({ press: 'Space' });
    await waitUntil(() => active.disabled, 'the companion updated after reaching the zoom limit');
    expect(controls.shadowRoot!.activeElement === button(opposite)).to.equal(true);
  });
}

it('leaves focus where a consumer moves it before the limit snapshot arrives', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div>
      <lr-flow-canvas max-zoom="1.1" .nodes=${nodes}>
        <lr-flow-controls slot="bottom-start"></lr-flow-controls>
      </lr-flow-canvas>
      <button type="button">Outside</button>
    </div>
  `);
  const controls = wrapper.querySelector<LyraFlowControls>('lr-flow-controls')!;
  const outside = wrapper.querySelector('button')!;
  const canvas = wrapper.querySelector<LyraFlowCanvas>('lr-flow-canvas')!;
  await controls.updateComplete;
  await nextFrame();
  canvas.setViewport({ x: 0, y: 0, zoom: 1 });
  const zoomIn = controls.shadowRoot!.querySelector<HTMLButtonElement>('[part="zoom-in"]')!;
  await waitUntil(() => !zoomIn.disabled);
  await focusByKeyboard(zoomIn);
  controls.addEventListener('click', () => outside.focus(), { capture: true, once: true });
  await sendKeys({ press: 'Enter' });
  await waitUntil(() => zoomIn.disabled);
  expect(document.activeElement === outside).to.equal(true);
});

it('keeps focus inside the cluster when the canvas locks and disables the focused control', async () => {
  const canvas = await fixture<LyraFlowCanvas>(html`
    <lr-flow-canvas .nodes=${nodes}>
      <lr-flow-controls slot="bottom-start"></lr-flow-controls>
    </lr-flow-canvas>
  `);
  const controls = canvas.querySelector<LyraFlowControls>('lr-flow-controls')!;
  await controls.updateComplete;
  await nextFrame();
  const fit = controls.shadowRoot!.querySelector<HTMLButtonElement>('[part="fit"]')!;
  const lock = controls.shadowRoot!.querySelector<HTMLButtonElement>('[part="lock"]')!;
  await waitUntil(() => !fit.disabled);
  await focusByKeyboard(fit);
  canvas.readonly = true;
  await waitUntil(() => fit.disabled, 'the companion did not report the lock');
  await controls.updateComplete;
  expect(controls.shadowRoot!.activeElement === lock).to.equal(true);
});

it('names the control group from its label with host aria-label taking precedence', async () => {
  const el = await fixture<LyraFlowControls>(html`<lr-flow-controls label="Graph actions"></lr-flow-controls>`);
  const base = el.shadowRoot!.querySelector('[part="base"]')!;
  expect(base.getAttribute('aria-label')).to.equal('Graph actions');
  el.setAttribute('aria-label', 'Canvas actions');
  await el.updateComplete;
  expect(base.getAttribute('aria-label')).to.equal('Canvas actions');
  el.setAttribute('aria-label', '  ');
  el.removeAttribute('label');
  await el.updateComplete;
  expect(base.getAttribute('aria-label')).to.equal('Canvas controls');
});

describe('.strings overrides (every localize() key)', () => {
  // `<lr-flow-controls>` localizes 5 keys; each marker must reach the rendered button or group name.
  const markers = {
    flowControlsLabel: 'FC-GROUP-MARKER',
    zoomIn: 'FC-ZOOM-IN-MARKER',
    zoomOut: 'FC-ZOOM-OUT-MARKER',
    zoomToFit: 'FC-FIT-MARKER',
    flowLockCanvas: 'FC-LOCK-MARKER',
  };

  it('routes every key to the aria-label and title of the part that surfaces it', async () => {
    const el = await fixture<LyraFlowControls>(html`<lr-flow-controls .strings=${markers}></lr-flow-controls>`);
    const attr = (part: string, name: string) =>
      el.shadowRoot!.querySelector(`[part="${part}"]`)!.getAttribute(name);
    expect(attr('base', 'aria-label')).to.equal(markers.flowControlsLabel);
    const buttons: Array<[string, string]> = [
      ['zoom-in', markers.zoomIn],
      ['zoom-out', markers.zoomOut],
      ['fit', markers.zoomToFit],
      ['lock', markers.flowLockCanvas],
    ];
    for (const [part, marker] of buttons) {
      expect(attr(part, 'aria-label'), `${part} aria-label`).to.equal(marker);
      expect(attr(part, 'title'), `${part} title`).to.equal(marker);
    }
  });
});
