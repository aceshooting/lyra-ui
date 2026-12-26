// A read-only graph inside a scrolling page: shared scrolling, focus return, predecessor names, list.
import { sendKeys } from '@web/test-runner-commands';
import { aTimeout, expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import '../../lr-flow-canvas.js';
import '../../lr-flow-controls.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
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

describe('flow canvas run states in names', () => {
  it('adds the shown state to the control on canvas and list, and follows a change', async () => {
    const el = await canvas();
    el.describePredecessors = true;
    el.nodes = nodes.map((node) => (node.id === 'extract' ? { ...node, accessibleLabel: 'Extract the invoice lines' } : node));
    el.decorations = {
      merge: { status: 'running', statusVariant: 'uncertain', statusLabel: 'Uncertain' },
      extract: { status: 'success' },
    };
    await el.updateComplete;
    const name = (id: string): string | null => control(el, id).getAttribute('aria-label');
    for (const presentation of ['canvas', 'list'] as const) {
      el.presentation = presentation;
      await el.updateComplete;
      expect([name('merge'), name('extract'), name('check')], presentation).to.deep.equal([
        'Node Merge, Uncertain, after Extract and Check',
        'Extract the invoice lines, Success',
        'Node Check',
      ]);
    }
    expect(query(el, '[data-node-id="merge"]').parentElement!.textContent).to.include('After Extract and Check');
    await expect(el).to.be.accessible();
    for (const [status, text] of [['pending', 'Pending'], ['running', 'Running'], ['error', 'Error'], ['denied', 'Denied']] as const) {
      el.decorations = { check: { status } };
      await el.updateComplete;
      expect(name('check')).to.equal(`Node Check, ${text}`);
    }
    el.strings = { flowNodeWithStatus: '{status}: {label}' };
    await el.updateComplete;
    expect(name('check')).to.equal('Denied: Node Check');
  });
});

describe('flow canvas tab stops', () => {
  const press = (target: Element, key: string): void => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  };
  const edge = (el: LyraFlowCanvas): SVGElement => query(el, '[data-edge-id="e1"] [part="edge"]');

  it('drops the viewport stop only while read-only nodes can take focus', async () => {
    const el = await canvas();
    const stop = (): string | null => query(el, '[part="viewport"]').getAttribute('tabindex');
    expect(stop()).to.equal('0');
    el.readonly = true;
    await el.updateComplete;
    expect(stop()).to.equal('-1');
    el.nodes = nodes.map((node) => ({ ...node, disabled: true }));
    el.edges = [];
    await el.updateComplete;
    expect(stop()).to.equal('0');
  });

  it('keeps edges in the arrow order unless without-edge-selection is set', async () => {
    const el = await canvas();
    expect(el.withoutEdgeSelection).to.equal(false);
    press(control(el, 'extract'), 'End');
    await waitUntil(() => el.shadowRoot!.activeElement?.getAttribute('part') === 'edge');

    el.setAttribute('without-edge-selection', '');
    el.selectedEdgeIds = ['e1'];
    await el.updateComplete;
    expect([...el.shadowRoot!.querySelectorAll('[tabindex="0"]')].map((item) => item.getAttribute('part')))
      .to.deep.equal(['viewport', 'node-control']);
    press(control(el, 'extract'), 'End');
    await waitUntil(() => focusedNode(el) === 'publish');
    expect([edge(el).getAttribute('role'), edge(el).getAttribute('aria-label'), edge(el).hasAttribute('tabindex')])
      .to.deep.equal(['img', 'Edge from Node Extract to Node Merge', false]);
    expect(el.shadowRoot!.querySelectorAll('[part="edge-hit-area"]').length).to.equal(0);
    expect([getComputedStyle(edge(el)).pointerEvents, edge(el).hasAttribute('data-selected')]).to.deep.equal(['none', true]);
    let activated = 0;
    el.addEventListener('lr-edge-activate', () => { activated += 1; });
    edge(el).dispatchEvent(new MouseEvent('click', { bubbles: true }));
    edge(el).dispatchEvent(new FocusEvent('focus'));
    press(edge(el), 'Enter');
    expect(activated).to.equal(0);
    await expect(el).to.be.accessible();
  });
});

describe('flow canvas with a long graph', () => {
  const chain = Array.from({ length: 40 }, (_, index) => ({ id: `step_${index}` }));
  const links = chain.slice(1).map(({ id }, index) => ({ id: `link_${index}`, source: `step_${index}`, target: id }));
  async function long(init: Partial<LyraFlowCanvas> = {}, dir = 'ltr'): Promise<LyraFlowCanvas> {
    const box = await fixture<HTMLElement>(html`<div dir=${dir} style="width:700px"></div>`);
    const el = Object.assign(document.createElement('lr-flow-canvas'), { nodes: chain, edges: links, readonly: true, ...init });
    box.append(el);
    await waitUntil(() => el.viewport.x !== 0);
    await el.updateComplete;
    return el;
  }
  const inView = (el: LyraFlowCanvas, id: string): boolean => {
    const view = query(el, '[part="viewport"]').getBoundingClientRect();
    const box = query(el, `[data-node-id="${id}"]`)?.getBoundingClientRect();
    return !!box && box.left >= view.left - 1 && box.right <= view.right + 1 && box.top >= view.top - 1 && box.bottom <= view.bottom + 1;
  };

  it('shrinks to min-zoom by default and starts readable at the first layer with initial-min-zoom', async () => {
    const plain = await long();
    expect([plain.initialMinZoom, plain.viewport.zoom]).to.deep.equal([undefined, 0.25]);
    for (const [dir, orientation] of [['ltr', 'horizontal'], ['rtl', 'horizontal'], ['ltr', 'vertical']] as const) {
      const el = await long({ initialMinZoom: 0.8, orientation }, dir);
      expect(el.viewport.zoom, orientation).to.equal(0.8);
      expect([inView(el, 'step_0'), inView(el, 'step_39')], `${dir} ${orientation}`).to.deep.equal([true, false]);
    }
    const short = await long({ initialMinZoom: 0.8, nodes: chain.slice(0, 2), edges: links.slice(0, 1) });
    expect([inView(short, 'step_0'), inView(short, 'step_1')], 'a short graph stays centered').to.deep.equal([true, true]);
    expect((await long({ initialMinZoom: 9 })).viewport.zoom).to.equal(2);
    expect((await long({ initialMinZoom: Number.NaN })).viewport.zoom).to.equal(0.25);
    const free = await long({ initialMinZoom: 0.8, readonly: false });
    free.fit();
    expect(free.viewport.zoom).to.equal(0.25);
  });

  it('stays locked while read-only unless pan-while-readonly is set', async () => {
    const el = await long({ initialMinZoom: 0.8 });
    const before = el.viewport;
    expect(wheel(el, { deltaX: 200, deltaY: 0 })).to.equal(false);
    expect(el.viewport).to.deep.equal(before);
  });

  for (const dir of ['ltr', 'rtl']) {
    it(`scrolls a read-only graph to its ends without zooming (${dir})`, async () => {
      const el = await long({ initialMinZoom: 0.8, panWhileReadonly: true }, dir);
      const sign = dir === 'rtl' ? -1 : 1;
      const start = el.viewport;
      expect(wheel(el, { deltaX: -200 * sign, deltaY: 0 }), 'at the start the page keeps the wheel').to.equal(false);
      expect(wheel(el, { deltaY: 200 }), 'nothing below').to.equal(false);
      expect(wheel(el, { ctrlKey: true }), 'no zoom').to.equal(false);
      expect(wheel(el, { deltaX: 100 * sign, deltaY: 0 })).to.equal(true);
      expect(el.viewport).to.deep.equal({ ...start, x: start.x - 100 });
      expect(wheel(el, { deltaY: 100 * sign, shiftKey: true })).to.equal(true);
      expect(el.viewport.x).to.equal(start.x - 200);
      expect(wheel(el, { deltaX: 1e6 * sign, deltaY: 0 })).to.equal(true);
      await waitUntil(() => inView(el, 'step_39'));
      expect(wheel(el, { deltaX: 10 * sign, deltaY: 0 }), 'at the end').to.equal(false);

      const surface = query(el, '[part="viewport"]');
      const end = el.viewport;
      press(surface, dir === 'rtl' ? 'ArrowRight' : 'ArrowLeft');
      expect(el.viewport.x).to.equal(end.x + 32);
      press(surface, '-');
      expect(el.viewport.zoom).to.equal(0.8);
      const background = query(el, '[part="background"]');
      const pointer = (type: string, clientX: number): void => {
        (type === 'pointerdown' ? background : window).dispatchEvent(
          new PointerEvent(type, { pointerId: 9, isPrimary: true, button: 0, clientX, bubbles: true, composed: true }),
        );
      };
      pointer('pointerdown', 100);
      pointer('pointermove', 100 + 50 * sign);
      pointer('pointerup', 100 + 50 * sign);
      expect(el.viewport.x).to.equal(end.x + 82);
    });
  }

  it('reaches the viewport of a panning read-only canvas with the Tab key', async () => {
    const el = await long({ initialMinZoom: 0.8, panWhileReadonly: true });
    const before = document.createElement('button');
    el.before(before);
    await focusByKeyboard(before);
    await sendKeys({ press: 'Tab' });
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('viewport');
    const x = el.viewport.x;
    await sendKeys({ press: 'ArrowRight' });
    expect(el.viewport.x).to.equal(x - 32);
  });

  it('leaves vertical scrolling to the page with cooperative gestures', async () => {
    const el = await long({ initialMinZoom: 0.8, panWhileReadonly: true, orientation: 'vertical' });
    expect(getComputedStyle(query(el, '[part="viewport"]')).touchAction).to.equal('none');
    expect(wheel(el, { deltaY: 100 })).to.equal(true);
    expect(wheel(el, { deltaY: 1, deltaMode: 1 })).to.equal(true);
    expect(wheel(el, { deltaY: 1, deltaMode: 2 })).to.equal(true);
    el.cooperativeGestures = true;
    await el.updateComplete;
    expect(wheel(el, { deltaY: 100 })).to.equal(false);
    expect(getComputedStyle(query(el, '[part="viewport"]')).touchAction).to.contain('pan-y');
  });
  const press = (target: Element, key: string): void => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  };
});

describe('flow canvas list presentation', () => {
  it('places the nodes of one layer side by side where they fit', async () => {
    const el = await canvas({ presentation: 'list', width: 900 });
    const top = (id: string): number => Math.round(query(el, `[data-node-id="${id}"]`).getBoundingClientRect().top);
    expect(el.shadowRoot!.querySelectorAll('[part="list-layer"]').length).to.equal(3);
    expect(top('extract')).to.equal(top('check'));
    expect(top('merge')).to.be.greaterThan(top('check'));
    expect(el.scrollWidth).to.be.at.most(el.clientWidth);
    await expect(el).to.be.accessible();
    el.style.setProperty('--lr-flow-canvas-list-item-size', '100%');
    expect(top('check')).to.be.greaterThan(top('extract'));
    el.style.removeProperty('--lr-flow-canvas-list-item-size');
    el.parentElement!.style.width = '320px';
    expect(top('check')).to.be.greaterThan(top('extract'));
  });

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

  it('requests no deletion in the list, and does so again on the canvas', async () => {
    const el = await canvas({ presentation: 'list' });
    el.nodesDraggable = true;
    el.selectedNodeIds = ['extract'];
    await el.updateComplete;
    let deletions = 0;
    el.addEventListener('lr-selection-delete', () => { deletions += 1; });
    const press = (key: string) => control(el, 'extract').dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    press('Delete');
    press('Backspace');
    expect(deletions).to.equal(0);
    el.presentation = 'canvas';
    await el.updateComplete;
    await waitUntil(() => listed(el).length === 0);
    press('Delete');
    expect(deletions).to.equal(1);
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
