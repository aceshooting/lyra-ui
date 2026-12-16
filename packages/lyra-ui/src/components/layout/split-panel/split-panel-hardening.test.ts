import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-split-panel.js';
import type { LyraSplitPanel } from '../../lr-split-panel.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';

const divider = (el: LyraSplitPanel): HTMLElement =>
  el.shadowRoot!.querySelector<HTMLElement>('[part~="divider"]')!;

function pointer(target: EventTarget, type: string, pointerId: number, x: number): void {
  target.dispatchEvent(new PointerEvent(type, { bubbles: true, composed: true, button: 0, clientX: x, clientY: 0, pointerId }));
}

function systemColor(keyword: string): string {
  const probe = document.createElement('span');
  probe.style.backgroundColor = keyword;
  document.body.append(probe);
  try {
    return getComputedStyle(probe).backgroundColor;
  } finally {
    probe.remove();
  }
}

async function scaledSplit(extra = ''): Promise<LyraSplitPanel> {
  const wrapper = await fixture<HTMLElement>(html`<div style="transform: scale(0.5); transform-origin: 0 0">
    <lr-split-panel style="inline-size:400px;block-size:100px;${extra}">
      <div slot="start">Start</div><div slot="end">End</div>
    </lr-split-panel>
  </div>`);
  const el = wrapper.querySelector<LyraSplitPanel>('lr-split-panel')!;
  await el.updateComplete;
  await waitUntil(() => el.positionInPixels > 0, 'split never measured');
  return el;
}

describe('lr-split-panel hardening', () => {
  it('reports layout pixels, not visual pixels, under an ancestor transform scale', async () => {
    const el = await scaledSplit();
    expect(Math.round(el.positionInPixels)).to.equal(200);
    el.positionInPixels = 100;
    await el.updateComplete;
    expect(Math.round(el.position)).to.equal(25);
  });

  it('keeps constraint probes in layout pixels under an ancestor transform scale', async () => {
    const el = await scaledSplit('--min: 100px');
    divider(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    await el.updateComplete;
    expect(Math.round(el.positionInPixels)).to.equal(100);
  });

  it('moves the divider with the pointer under an ancestor transform scale', async () => {
    const el = await scaledSplit();
    const handle = divider(el);
    handle.setPointerCapture = () => {};
    handle.releasePointerCapture = () => {};
    const rect = handle.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    pointer(handle, 'pointerdown', 71, x);
    // 25 visual pixels at half scale are 50 layout pixels: 12.5% of the 400px split.
    pointer(window, 'pointermove', 71, x + 25);
    pointer(window, 'pointerup', 71, x + 25);
    await el.updateComplete;
    expect(Math.round(el.positionInPixels)).to.equal(250);
  });

  it('repairs an unsupported orientation attribute and a JS orientation write', async () => {
    const el = await fixture<LyraSplitPanel>(html`<lr-split-panel orientation="diagonal"></lr-split-panel>`);
    expect([el.orientation, el.getAttribute('orientation')]).to.deep.equal(['horizontal', 'horizontal']);
    (el as unknown as { orientation: string }).orientation = 'sideways';
    await el.updateComplete;
    expect([el.orientation, el.getAttribute('orientation')]).to.deep.equal(['horizontal', 'horizontal']);
  });

  it('removes an unsupported primary attribute', async () => {
    const el = await fixture<LyraSplitPanel>(html`<lr-split-panel primary="middle"></lr-split-panel>`);
    expect(el.primary).to.equal(undefined);
    expect(el.hasAttribute('primary')).to.equal(false);
  });

  it('normalizes a JS stackBreakpointBasis write', async () => {
    const el = await fixture<LyraSplitPanel>(html`<lr-split-panel></lr-split-panel>`);
    (el as unknown as { stackBreakpointBasis: string }).stackBreakpointBasis = 'page';
    expect(el.stackBreakpointBasis).to.equal('container');
    el.stackBreakpointBasis = 'viewport';
    expect(el.stackBreakpointBasis).to.equal('viewport');
  });

  it('keeps an orientation written while detached when it reconnects', async () => {
    const el = await fixture<LyraSplitPanel>(html`<lr-split-panel orientation="horizontal"></lr-split-panel>`);
    const parent = el.parentElement!;
    el.remove();
    el.orientation = 'vertical';
    parent.append(el);
    await el.updateComplete;
    expect([el.orientation, el.getAttribute('orientation')]).to.deep.equal(['vertical', 'vertical']);
    el.remove();
  });

  it('keeps an orientation property write made before the first connection', async () => {
    const el = document.createElement('lr-split-panel');
    el.setAttribute('orientation', 'horizontal');
    el.orientation = 'vertical';
    document.body.append(el);
    try {
      await el.updateComplete;
      expect(el.orientation).to.equal('vertical');
    } finally {
      el.remove();
    }
  });

  it('still lets the orientation attribute win over vertical in initial markup', async () => {
    const el = await fixture<LyraSplitPanel>(html`<lr-split-panel vertical orientation="horizontal"></lr-split-panel>`);
    expect(el.orientation).to.equal('horizontal');
  });

  it('does not tint a focused disabled divider with the engaged fill', async () => {
    const el = await fixture<LyraSplitPanel>(html`<lr-split-panel disabled
      style="inline-size:300px;block-size:80px;--lr-split-panel-divider-hover-color: rgb(1, 2, 3)"></lr-split-panel>`);
    await focusByKeyboard(divider(el));
    expect([el.shadowRoot!.activeElement === divider(el), divider(el).matches(':focus-visible')]).to.deep.equal([true, true]);
    expect(getComputedStyle(divider(el)).backgroundColor).to.not.equal('rgb(1, 2, 3)');
  });

  it('paints a disabled divider GrayText under forced colors', async function () {
    const el = await fixture<LyraSplitPanel>(html`<lr-split-panel disabled
      style="inline-size:300px;block-size:80px"></lr-split-panel>`);
    try {
      await setForcedColors('active');
    } catch {
      this.skip();
    }
    try {
      if (!matchMedia('(forced-colors: active)').matches) this.skip();
      // The divider transitions between palettes, so wait for the settled paint.
      await waitUntil(
        () => getComputedStyle(divider(el)).backgroundColor === systemColor('GrayText'),
        'disabled divider never painted GrayText',
      );
      expect(getComputedStyle(divider(el)).opacity).to.equal('1');
    } finally {
      await setForcedColors('none');
    }
  });

  it('renders no template whitespace under white-space: pre-wrap', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div style="white-space: pre-wrap"><lr-split-panel
      style="inline-size:300px;block-size:80px"><span slot="start">A</span><span slot="end">B</span></lr-split-panel></div>`);
    const el = wrapper.querySelector<LyraSplitPanel>('lr-split-panel')!;
    await el.updateComplete;
    expect(renderedTemplateWhitespace(el.shadowRoot!)).to.deep.equal([]);
  });
});

describe('lr-split-panel under a transform applied after mount', () => {
  async function scaledLater(extra = ''): Promise<LyraSplitPanel> {
    const wrapper = await fixture<HTMLElement>(html`<div style="transform-origin: 0 0">
      <lr-split-panel style="inline-size:400px;block-size:100px;${extra}">
        <div slot="start">Start</div><div slot="end">End</div>
      </lr-split-panel>
    </div>`);
    const el = wrapper.querySelector<LyraSplitPanel>('lr-split-panel')!;
    await el.updateComplete;
    await waitUntil(() => Math.round(el.positionInPixels) === 200, 'split never measured');
    wrapper.style.transform = 'scale(0.5)';
    return el;
  }

  it('converts a pointer drag by the current scale', async () => {
    const el = await scaledLater();
    const handle = divider(el);
    handle.setPointerCapture = () => {};
    handle.releasePointerCapture = () => {};
    const rect = handle.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    pointer(handle, 'pointerdown', 72, x);
    pointer(window, 'pointermove', 72, x + 25);
    pointer(window, 'pointerup', 72, x + 25);
    await el.updateComplete;
    expect(Math.round(el.positionInPixels)).to.equal(250);
  });

  it('clamps the keyboard to constraints measured at the current scale', async () => {
    const el = await scaledLater('--min: 100px');
    divider(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    await el.updateComplete;
    expect(Math.round(el.positionInPixels)).to.equal(100);
  });
});

describe('lr-split-panel divider source transfers', () => {
  const grip = (): HTMLElement => {
    const element = document.createElement('span');
    element.slot = 'divider';
    element.textContent = '||';
    return element;
  };
  const frames = (): Promise<void> =>
    new Promise((resolve) => { requestAnimationFrame(() => requestAnimationFrame(() => resolve())); });

  it('restores a source moved into a panel whose slot already changed in the same turn', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <lr-split-panel></lr-split-panel><lr-split-panel></lr-split-panel>
    </div>`);
    const [first, second] = [...wrapper.querySelectorAll<LyraSplitPanel>('lr-split-panel')];
    const moved = grip();
    second!.append(moved);
    await frames();
    expect(moved.hasAttribute('inert')).to.equal(true);
    first!.append(grip());
    first!.append(moved);
    await frames();
    expect(moved.hasAttribute('inert')).to.equal(true);
    moved.remove();
    await frames();
    expect(moved.hasAttribute('inert')).to.equal(false);
  });
});
