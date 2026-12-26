import { expect, fixture, html } from '@open-wc/testing';
import { nextFrame } from '../../../../test/frames.js';
import type { LyraFlameGraph, LyraFlameNode } from './flame-graph.class.js';
import '../../lr-flame-graph.js';

const TREE: LyraFlameNode = {
  id: 'root',
  name: 'handleRequest',
  value: 100,
  children: [
    {
      id: 'auth',
      name: 'verifyToken',
      value: 40,
      children: [
        { id: 'sig', name: 'verifySignature', value: 30 },
      ],
    },
    {
      id: 'query',
      name: 'queryDatabase',
      value: 50,
      children: [
        {
          id: 'plan',
          name: 'planSql',
          value: 45,
          children: [
            { id: 'scan', name: 'scanIndex', value: 40 },
          ],
        },
      ],
    },
  ],
};

describe('lr-flame-graph coverage boundaries', () => {
  it('handles DPR media changes, reconnect without prior disconnect, and document adoption', async () => {
    const iframe = document.createElement('iframe');
    iframe.style.cssText = 'width:400px;height:260px;border:0';
    document.body.append(iframe);
    const listeners: Array<() => void> = [];
    try {
      const win = iframe.contentWindow as Window & typeof globalThis;
      const doc = iframe.contentDocument!;
      const realMatchMedia = win.matchMedia.bind(win);
      win.matchMedia = ((query: string) => {
        const list = realMatchMedia(query);
        if (query.startsWith('(resolution:')) {
          return {
            matches: list.matches,
            media: query,
            addEventListener: (_type: string, cb: () => void) => { listeners.push(cb); },
            removeEventListener: () => undefined,
          } as unknown as MediaQueryList;
        }
        return list;
      }) as typeof win.matchMedia;

      const el = document.createElement('lr-flame-graph') as LyraFlameGraph;
      el.data = TREE;
      doc.body.append(el);
      await el.updateComplete;
      await nextFrame();
      expect(listeners.length).to.be.greaterThan(0);

      // Firing the DPR change listener runs requestRedraw and schedules a repaint.
      listeners[0]!();
      await nextFrame();
      expect(el.paintStats).to.not.equal(null);

      // Calling connectedCallback while already connected exercises stopDprWatch replacement.
      el.connectedCallback();
      expect(listeners.length).to.be.greaterThan(1);

      // Adopting into a fresh document exercises adoptedCallback.
      const otherDoc = document.implementation.createHTMLDocument('flame');
      otherDoc.adoptNode(el);
      expect(el.ownerDocument === otherDoc).to.equal(true);
    } finally {
      iframe.remove();
    }
  });

  it('repairs focus when focused table row buttons or breadcrumbs disappear after updates', async () => {
    const el = await fixture<LyraFlameGraph>(html`
      <lr-flame-graph style="display:block;width:480px" .data=${TREE} with-data-table></lr-flame-graph>
    `);
    await nextFrame();

    // Focus a table row button without a part attribute to exercise the `?? ''` fallback in repairControlFocusOnUpdate.
    const rowBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="table-row-button"]')!;
    rowBtn.removeAttribute('part');
    rowBtn.focus();
    expect(el.shadowRoot!.activeElement === rowBtn).to.equal(true);
    el.data = { id: 'mid-root', name: 'midRoot', value: 90, children: [{ id: 'mid-leaf', name: 'midLeaf', value: 45 }] };
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement !== null).to.equal(true);

    // Focus a table row button with part="table-row-button" and replace data -> repairs to a table row button.
    const rowBtn2 = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="table-row-button"]')!;
    rowBtn2.focus();
    expect(el.shadowRoot!.activeElement === rowBtn2).to.equal(true);
    el.data = { id: 'next-root', name: 'freshRoot', value: 80, children: [{ id: 'leaf', name: 'freshLeaf', value: 40 }] };
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('table-row-button');

    // Zoom into child, focus a non-table breadcrumb control, and reset zoom -> falls back cleanly.
    el.focusedId = 'leaf';
    await el.updateComplete;
    const crumb = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="breadcrumb-item"]')!;
    crumb.focus();
    expect(el.shadowRoot!.activeElement === crumb).to.equal(true);
    el.resetZoom();
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement !== null).to.equal(true);
  });

  it('handles zero-size pointer math, narrow/short/tall tooltip placement, and custom chartValueLabel fallback', async () => {
    // 1) Hidden stage (0x0 clientWidth/clientHeight/rect) with null lastStats exercises pointerCoords & rowPitch fallbacks.
    const hidden = await fixture<LyraFlameGraph>(html`
      <lr-flame-graph mode="icicle" style="display:none" .data=${TREE}></lr-flame-graph>
    `);
    (hidden as unknown as { lastStats: null }).lastStats = null;
    const hiddenCanvas = hidden.shadowRoot!.querySelector<HTMLCanvasElement>('[part="canvas"]')!;
    hiddenCanvas.dispatchEvent(new PointerEvent('pointermove', { clientX: 5, clientY: 5, bubbles: true }));
    await hidden.updateComplete;
    expect(hidden.shadowRoot!.querySelector('[part="tooltip"]')).to.not.equal(null);

    // Stub non-zero rect.height on the hidden canvas (clientHeight === 0) to hit the rect.height fallback.
    const realHiddenRect = hiddenCanvas.getBoundingClientRect.bind(hiddenCanvas);
    hiddenCanvas.getBoundingClientRect = () => new DOMRect(0, 0, 200, 72);
    hiddenCanvas.dispatchEvent(new PointerEvent('pointermove', { clientX: 10, clientY: 10, bubbles: true }));
    await hidden.updateComplete;
    hiddenCanvas.getBoundingClientRect = realHiddenRect;

    // Paint a visible graph so lastStats.cssHeight is populated, then hide it so clientHeight & rect.height are 0.
    const paintedThenHidden = await fixture<LyraFlameGraph>(html`
      <lr-flame-graph mode="icicle" style="display:block;width:300px" .data=${TREE}></lr-flame-graph>
    `);
    await nextFrame();
    expect(paintedThenHidden.paintStats).to.not.equal(null);
    paintedThenHidden.style.display = 'none';
    const pthCanvas = paintedThenHidden.shadowRoot!.querySelector<HTMLCanvasElement>('[part="canvas"]')!;
    pthCanvas.dispatchEvent(new PointerEvent('pointermove', { clientX: 5, clientY: 5, bubbles: true }));
    await paintedThenHidden.updateComplete;
    // Also exercise positionTooltip early return when stageEl is absent.
    const pthStage = paintedThenHidden.shadowRoot!.querySelector<HTMLElement>('[part="stage"]')!;
    pthStage.removeAttribute('part');
    pthCanvas.dispatchEvent(new PointerEvent('pointermove', { clientX: 6, clientY: 6, bubbles: true }));
    pthStage.setAttribute('part', 'stage');

    // 2) Narrow stage forces tooltipX fallback branch on both sides of midpoint.
    const narrow = await fixture<LyraFlameGraph>(html`
      <lr-flame-graph style="display:block;width:110px" .data=${TREE}></lr-flame-graph>
    `);
    await nextFrame();
    const narrowCanvas = narrow.shadowRoot!.querySelector<HTMLCanvasElement>('[part="canvas"]')!;
    const narrowRect = narrowCanvas.getBoundingClientRect();
    narrowCanvas.dispatchEvent(new PointerEvent('pointermove', {
      clientX: narrowRect.left + narrowRect.width * 0.45,
      clientY: narrowRect.top + 8,
      bubbles: true,
    }));
    await narrow.updateComplete;
    narrowCanvas.dispatchEvent(new PointerEvent('pointermove', {
      clientX: narrowRect.left + narrowRect.width * 0.55,
      clientY: narrowRect.top + 8,
      bubbles: true,
    }));
    await narrow.updateComplete;
    expect(narrow.shadowRoot!.querySelector<HTMLElement>('[part="stage"]')!.style.getPropertyValue('--_lr-flame-tooltip-x')).to.match(/px$/);

    // 3) Tall multi-row stage hits tooltipY below-pointer branch, and custom strings hit renderLabeledMetric fallback.
    const tall = await fixture<LyraFlameGraph>(html`
      <lr-flame-graph style="display:block;width:520px" .data=${TREE}></lr-flame-graph>
    `);
    tall.strings = { chartValueLabel: 'Fixed metric without token' };
    await tall.updateComplete;
    await nextFrame();
    const tallCanvas = tall.shadowRoot!.querySelector<HTMLCanvasElement>('[part="canvas"]')!;
    const tallRect = tallCanvas.getBoundingClientRect();
    // Hover near top (root in icicle mode sits at y=0, plenty of room below).
    tall.mode = 'icicle';
    await tall.updateComplete;
    await nextFrame();
    tallCanvas.dispatchEvent(new PointerEvent('pointermove', {
      clientX: tallRect.left + tallRect.width * 0.5,
      clientY: tallRect.top + 8,
      bubbles: true,
    }));
    await tall.updateComplete;
    const tooltip = tall.shadowRoot!.querySelector<HTMLElement>('[part="tooltip"]')!;
    expect(tooltip.textContent).to.include('Fixed metric without token');

    // Hover near bottom of the tall stage (exercises above-pointer tooltipY branch).
    tallCanvas.dispatchEvent(new PointerEvent('pointermove', {
      clientX: tallRect.left + tallRect.width * 0.5,
      clientY: tallRect.bottom - 8,
      bubbles: true,
    }));
    await tall.updateComplete;
    expect(tall.shadowRoot!.querySelector<HTMLElement>('[part="stage"]')!.style.getPropertyValue('--_lr-flame-tooltip-y')).to.match(/px$/);

    // 4) Single-row stage where neither below nor above fits exercises vertical clamp fallback.
    const shallow = await fixture<LyraFlameGraph>(html`
      <lr-flame-graph style="display:block;width:300px" .data=${{ id: 'only', name: 'onlyFrame', value: 10 }}></lr-flame-graph>
    `);
    await nextFrame();
    const shallowCanvas = shallow.shadowRoot!.querySelector<HTMLCanvasElement>('[part="canvas"]')!;
    const shallowRect = shallowCanvas.getBoundingClientRect();
    shallowCanvas.dispatchEvent(new PointerEvent('pointermove', {
      clientX: shallowRect.left + 40,
      clientY: shallowRect.top + 4,
      bubbles: true,
    }));
    await shallow.updateComplete;
    shallowCanvas.dispatchEvent(new PointerEvent('pointermove', {
      clientX: shallowRect.left + 40,
      clientY: shallowRect.bottom - 4,
      bubbles: true,
    }));
    await shallow.updateComplete;
    expect(shallow.shadowRoot!.querySelector<HTMLElement>('[part="stage"]')!.style.getPropertyValue('--_lr-flame-tooltip-y')).to.match(/px$/);
  });
});
