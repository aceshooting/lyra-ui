// A read-only graph inside a scrolling page: shared scrolling, focus return, predecessor names, list.
import { aTimeout, expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import '../../lr-flow-canvas.js';
import '../../lr-flow-controls.js';
import { LYRA_DEFAULT_STRINGS, registerLyraLocale } from '../../../internal/localization.js';
import type { FlowEdge, FlowNode, FlowPresentation, LyraFlowCanvas } from '../../lr-flow-canvas.js';

const nodes: readonly FlowNode[] = [
  { id: 'publish', data: { label: 'Publish' } },
  { id: 'extract', data: { label: 'Extract' } },
  { id: 'check', data: { label: 'Check' } },
  { id: 'merge', data: { label: 'Merge' } },
];
const edges: readonly FlowEdge[] = [
  { id: 'e1', source: 'extract', target: 'merge' },
  { id: 'e2', source: 'check', target: 'merge' },
  { id: 'e3', source: 'merge', target: 'publish' },
];

async function canvas(options: { presentation?: FlowPresentation; width?: number; dir?: string } = {}): Promise<LyraFlowCanvas> {
  const box = await fixture<HTMLElement>(html`<div dir=${options.dir ?? 'ltr'} style="width:${options.width ?? 700}px">
    <lr-flow-canvas .presentation=${options.presentation ?? 'canvas'} .nodes=${nodes} .edges=${edges}></lr-flow-canvas>
  </div>`);
  const el = box.querySelector('lr-flow-canvas')!;
  await el.updateComplete;
  await nextFrame();
  await nextFrame();
  await el.updateComplete;
  return el;
}
const query = <T extends Element = HTMLElement>(el: LyraFlowCanvas, selector: string): T =>
  el.shadowRoot!.querySelector<T>(selector)!;
const control = (el: LyraFlowCanvas, id: string): HTMLButtonElement =>
  query(el, `[data-node-id="${id}"] [part="node-control"]`);
const focusedNode = (el: LyraFlowCanvas): string | null | undefined =>
  el.shadowRoot!.activeElement?.closest('[data-node-id]')?.getAttribute('data-node-id');
const listed = (el: LyraFlowCanvas): (string | null)[] =>
  [...el.shadowRoot!.querySelectorAll('[part="list"] [data-node-id]')].map((node) => node.getAttribute('data-node-id'));
function wheel(el: LyraFlowCanvas, init: WheelEventInit = {}): boolean {
  const event = new WheelEvent('wheel', { deltaY: 100, bubbles: true, composed: true, cancelable: true, ...init });
  query(el, '[part="viewport"]').dispatchEvent(event);
  return event.defaultPrevented;
}

describe('flow canvas inside a scrolling page', () => {
  it('zooms on every wheel and owns touch unless cooperative-gestures is set', async () => {
    const el = await canvas();
    expect(el.cooperativeGestures).to.equal(false);
    expect(wheel(el)).to.equal(true);
    expect(getComputedStyle(query(el, '[part="viewport"]')).touchAction).to.equal('none');
  });

  it('leaves a plain wheel and vertical swipes to the page with cooperative-gestures', async () => {
    const el = await canvas();
    el.setAttribute('cooperative-gestures', '');
    await el.updateComplete;
    const before = el.viewport.zoom;
    expect(wheel(el)).to.equal(false);
    expect(el.viewport.zoom).to.equal(before);
    expect(wheel(el, { ctrlKey: true })).to.equal(true);
    const zoomed = el.viewport.zoom;
    expect(zoomed).to.be.lessThan(before);
    expect(wheel(el, { metaKey: true, deltaY: -100 })).to.equal(true);
    expect(el.viewport.zoom).to.be.greaterThan(zoomed);
    expect(getComputedStyle(query(el, '[part="viewport"]')).touchAction).to.contain('pan-y');
    expect(getComputedStyle(query(el, '[part="node"]')).touchAction).to.equal('auto');
    el.nodesDraggable = true;
    await el.updateComplete;
    expect(getComputedStyle(query(el, '[part="node"]')).touchAction).to.equal('none');
  });

  it('lets a finger scroll the page over a read-only canvas', async () => {
    const el = await canvas();
    el.readonly = true;
    await el.updateComplete;
    expect(getComputedStyle(query(el, '[part="viewport"]')).touchAction).to.equal('auto');
    expect(wheel(el)).to.equal(false);
  });

  it('focuses and selects a node of a read-only canvas without moving a visible one', async () => {
    const el = await canvas();
    el.readonly = true;
    await el.updateComplete;
    const before = el.viewport;
    el.focusNode('merge');
    await el.updateComplete;
    expect(focusedNode(el)).to.equal(undefined);
    el.focusNode('merge', { reveal: true, zoom: 2 });
    await waitUntil(() => focusedNode(el) === 'merge');
    expect(el.viewport).to.deep.equal(before);

    const events: string[] = [];
    for (const type of ['lr-node-activate', 'lr-selection-change']) el.addEventListener(type, () => events.push(type));
    control(el, 'merge').click();
    expect(events).to.deep.equal(['lr-node-activate', 'lr-selection-change']);
    expect(el.selectedNodeIds).to.deep.equal(['merge']);
    el.focusNode('absent', { reveal: true });
    await el.updateComplete;
    expect(focusedNode(el)).to.equal('merge');
  });

  it('pans a read-only canvas only as far as an outside node needs', async () => {
    const el = await canvas();
    el.setViewport({ x: -5000, y: 0, zoom: 1 });
    el.readonly = true;
    await el.updateComplete;
    el.focusNode('extract', { reveal: true });
    await waitUntil(() => focusedNode(el) === 'extract');
    expect(el.viewport.x).to.be.greaterThan(-5000);
    expect(el.viewport.zoom).to.equal(1);
  });
});

describe('flow canvas predecessor names', () => {
  it('names only the node unless describe-predecessors is set', async () => {
    const el = await canvas();
    expect(control(el, 'merge').getAttribute('aria-label')).to.equal('Node Merge');
    el.describePredecessors = true;
    await el.updateComplete;
    expect(control(el, 'merge').getAttribute('aria-label')).to.equal('Node Merge, after Extract and Check');
    expect(control(el, 'extract').getAttribute('aria-label')).to.equal('Node Extract');
    expect(query(el, '[data-edge-id="e3"] [part="edge"]').getAttribute('aria-label'))
      .to.equal('Edge from Node Merge to Node Publish');
    await expect(el).to.be.accessible();
  });

  it('counts predecessors beyond five, ignores repeats, loops and missing nodes, and localizes', async () => {
    const el = await canvas();
    const sources = Array.from({ length: 7 }, (_, index) => ({ id: `s${index}`, accessibleLabel: `S${index}` }));
    el.nodes = [...sources, { id: 'hub' }];
    el.edges = [
      ...sources.map(({ id }) => ({ id: `to-${id}`, source: id, target: 'hub' })),
      { id: 'again', source: 's0', target: 'hub' },
      { id: 'loop', source: 'hub', target: 'hub' },
      { id: 'dangling', source: 'gone', target: 'hub' },
    ];
    el.describePredecessors = true;
    await el.updateComplete;
    expect(control(el, 'hub').getAttribute('aria-label')).to.equal('Node hub, after S0, S1, S2, S3, S4, and 2 more');
    registerLyraLocale('de', { ...LYRA_DEFAULT_STRINGS, flowNodeAfter: '{label}, nach {predecessors}' });
    el.locale = 'de';
    el.nodes = el.nodes.filter(({ id }) => ['s0', 's1', 'hub'].includes(id));
    await el.updateComplete;
    expect(control(el, 'hub').getAttribute('aria-label')).to.match(/, nach S0 und S1$/);
  });
});

describe('flow canvas list presentation', () => {
  it('keeps the canvas at any width unless the presentation is changed', async () => {
    const el = await canvas({ width: 300 });
    expect(el.presentation).to.equal('canvas');
    expect(listed(el)).to.deep.equal([]);
    expect(query(el, '[part="viewport"]').hidden).to.equal(false);
    expect(el.hasAttribute('data-list-presentation')).to.equal(false);
  });

  for (const dir of ['ltr', 'rtl']) {
    it(`lists nodes in downstream order without horizontal overflow (${dir})`, async () => {
      const el = await canvas({ presentation: 'list', width: 320, dir });
      expect(listed(el)).to.deep.equal(['extract', 'check', 'merge', 'publish']);
      expect([...el.shadowRoot!.querySelectorAll('[part="list-item"]')].map((item) => item.hasAttribute('data-layer-start')))
        .to.deep.equal([true, false, true, true]);
      expect(getComputedStyle(query(el, '[part="viewport"]')).display).to.equal('none');
      expect(el.scrollWidth).to.be.at.most(el.clientWidth);
      expect(el.scrollHeight).to.be.at.most(el.clientHeight + 1);
      const relation = query(el, '[data-node-id="merge"]').parentElement!.querySelector('[part="list-relation"]')!;
      expect(relation.textContent).to.equal('After Extract and Check');
      expect(control(el, 'merge').getAttribute('aria-describedby')).to.equal(relation.id);
      const card = query<HTMLElementTagNameMap['lr-flow-node']>(el, '[data-node-id="merge"] lr-flow-node');
      expect(card.inputs.length + card.outputs.length).to.equal(0);
      expect(getComputedStyle(card).transform).to.equal('none');
      await expect(el).to.be.accessible();
    });
  }

  it('keeps selection, events, arrow keys and focusNode in a read-only list', async () => {
    const el = await canvas({ presentation: 'list' });
    el.readonly = true;
    await el.updateComplete;
    el.focusNode('check', { reveal: true });
    await waitUntil(() => focusedNode(el) === 'check');
    control(el, 'check').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    await waitUntil(() => focusedNode(el) === 'merge');
    const activated: string[] = [];
    el.addEventListener('lr-node-activate', (event) => activated.push(event.detail.nodeId));
    query(el, '[data-node-id="merge"]').click();
    await el.updateComplete;
    expect(activated).to.deep.equal(['merge']);
    expect(el.selectedNodeIds).to.deep.equal(['merge']);
    expect(control(el, 'merge').getAttribute('aria-pressed')).to.equal('true');
    expect(getComputedStyle(query(el, '[data-node-id="merge"]')).outlineStyle).to.equal('solid');
  });

  it('offers no drag, nudge or keyboard connection in the list', async () => {
    const el = await canvas({ presentation: 'list' });
    el.nodesDraggable = true;
    el.connectable = true;
    await el.updateComplete;
    let edits = 0;
    for (const type of ['lr-node-move', 'lr-connect']) el.addEventListener(type, () => { edits += 1; });
    const target = control(el, 'extract');
    for (const init of [{ key: 'ArrowRight', ctrlKey: true }, { key: 'c' }, { key: 'Enter' }]) {
      target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
    }
    const wrapper = query(el, '[data-node-id="extract"]');
    wrapper.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 7, isPrimary: true, bubbles: true }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 7, clientX: 80 }));
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 7, clientX: 80 }));
    expect(edits).to.equal(0);
  });

  it('follows its own width in auto, keeping focus, selection and authored cards', async () => {
    const el = await canvas({ presentation: 'auto', width: 700 });
    const card = document.createElement('p');
    card.setAttribute('node-id', 'merge');
    card.textContent = 'Own card';
    const controls = document.createElement('lr-flow-controls');
    controls.slot = 'bottom-start';
    el.append(card, controls);
    el.selectedNodeIds = ['merge'];
    await el.updateComplete;
    expect(listed(el)).to.deep.equal([]);
    el.focusNode('merge');
    await waitUntil(() => focusedNode(el) === 'merge');

    el.parentElement!.style.width = '320px';
    await waitUntil(() => listed(el).length === 4);
    await waitUntil(() => focusedNode(el) === 'merge');
    await waitUntil(() => card.assignedSlot?.closest('[part="list"]') != null);
    expect(card.getBoundingClientRect().height).to.be.greaterThan(0);
    expect(getComputedStyle(controls).display).to.equal('none');
    expect(control(el, 'merge').getAttribute('aria-pressed')).to.equal('true');

    el.parentElement!.style.width = '700px';
    await waitUntil(() => listed(el).length === 0);
    await waitUntil(() => focusedNode(el) === 'merge');
    expect(card.getBoundingClientRect().width).to.be.greaterThan(0);
    expect(query(el, '[data-node-id="merge"]').style.transform).to.contain('translate');
    expect(getComputedStyle(controls).display).not.to.equal('none');
    // The rebuilt wrappers stay tracked, so a later focus request still finds its control.
    el.focusNode('extract');
    await waitUntil(() => focusedNode(el) === 'extract');
  });

  it('takes the breakpoint from its token and starts in the matching presentation', async () => {
    const box = await fixture<HTMLElement>(html`<div style="width:700px;--lr-flow-canvas-list-breakpoint:50rem">
      <lr-flow-canvas presentation="auto" .nodes=${nodes} .edges=${edges}></lr-flow-canvas></div>`);
    const el = box.querySelector('lr-flow-canvas')!;
    expect(listed(el).length).to.equal(4);
    await aTimeout(50);
    expect(listed(el).length).to.equal(4);
  });

  it('frames the canvas when it is first shown after the list, and lists cyclic graphs once', async () => {
    const el = await canvas({ presentation: 'list' });
    el.edges = [...edges, { id: 'back', source: 'publish', target: 'extract' }];
    await el.updateComplete;
    expect(listed(el).sort()).to.deep.equal(['check', 'extract', 'merge', 'publish']);
    el.presentation = 'canvas';
    await waitUntil(() => {
      const view = query(el, '[part="viewport"]').getBoundingClientRect();
      return [...el.shadowRoot!.querySelectorAll('[part="node"]')].length === 4 &&
        [...el.shadowRoot!.querySelectorAll('[part="node"]')].every((node) => {
          const box = node.getBoundingClientRect();
          return box.width > 0 && box.left >= view.left - 1 && box.right <= view.right + 1;
        });
    });
  });

  it('shows the empty state instead of an empty list', async () => {
    const el = await fixture<LyraFlowCanvas>(html`<lr-flow-canvas presentation="list"></lr-flow-canvas>`);
    expect(el.shadowRoot!.querySelector('[part="list"]') === null).to.equal(true);
    expect(query(el, '[part="empty"]').getBoundingClientRect().height).to.be.greaterThan(0);
  });
});
