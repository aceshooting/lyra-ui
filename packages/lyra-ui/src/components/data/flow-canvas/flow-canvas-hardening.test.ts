import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { twoFrames } from '../../../../test/frames.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import '../../lr-flow-canvas.js';
import type { LyraFlowCanvas } from './flow-canvas.class.js';
import type { FlowEdge, FlowLayoutChangeDetail, FlowNode } from './flow-types.js';
import type { LyraGraphSource } from '../../../data-sources.js';

const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
const part = <T extends Element = HTMLElement>(el: LyraFlowCanvas, selector: string) => el.shadowRoot!.querySelector<T>(selector)!;
const wrapper = (el: LyraFlowCanvas, id: string) =>
  [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="node"]')].find((node) => node.dataset['nodeId'] === id)!;
const control = (el: LyraFlowCanvas, id: string) => wrapper(el, id).querySelector<HTMLButtonElement>('[part="node-control"]')!;
const keydown = (target: EventTarget, key: string, init: KeyboardEventInit = {}) => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
};

async function canvas(template = html`<lr-flow-canvas style="width:600px;height:400px"></lr-flow-canvas>`): Promise<LyraFlowCanvas> {
  return fixture<LyraFlowCanvas>(template);
}

function noCapture(element: Element): void {
  (element as unknown as { setPointerCapture: () => void }).setPointerCapture = () => {};
}

describe('lr-flow-canvas pointer gestures', () => {
  it('does not resolve unmeasured endpoint styles on each node-drag pointermove', async () => {
    const el = await canvas(html`<lr-flow-canvas nodes-draggable style="width:600px;height:400px"
      .nodes=${[{ id: 'a', position: { x: 0, y: 0 } }, { id: 'far', position: { x: 90_000, y: 0 } }]}
      .edges=${[{ id: 'a-far', source: 'a', target: 'far' }]}></lr-flow-canvas>`);
    await frame();
    el.setViewport({ x: 0, y: 0, zoom: 1 });
    await el.updateComplete;
    const node = wrapper(el, 'a');
    noCapture(node);
    node.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 3, clientX: 10, clientY: 10, bubbles: true, composed: true }));
    const original = window.getComputedStyle;
    let calls = 0;
    window.getComputedStyle = function (...args: Parameters<typeof window.getComputedStyle>) {
      calls++;
      return original.apply(window, args);
    };
    try {
      for (let step = 1; step <= 4; step++) {
        window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 3, clientX: 10 + step * 16, clientY: 10 }));
      }
    } finally {
      window.getComputedStyle = original;
      window.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 3 }));
    }
    expect(calls).to.equal(0);
  });

  it('ignores secondary-button presses on the background', async () => {
    const el = await canvas();
    el.nodes = [{ id: 'a', position: { x: 0, y: 0 } }];
    await el.updateComplete;
    el.setViewport({ x: 0, y: 0, zoom: 1 });
    const background = part(el, '[part="background"]');
    noCapture(background);
    background.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 5, button: 2, clientX: 100, clientY: 100, bubbles: true }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 5, clientX: 160, clientY: 140 }));
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 5, clientX: 160, clientY: 140 }));
    expect(el.viewport).to.deep.equal({ x: 0, y: 0, zoom: 1 });
  });

  it('consumes the click that follows a moved node drag', async () => {
    const el = await canvas(html`<lr-flow-canvas nodes-draggable style="width:600px;height:400px"
      .nodes=${[{ id: 'a', position: { x: 0, y: 0 } }]}></lr-flow-canvas>`);
    await el.updateComplete;
    const node = wrapper(el, 'a');
    noCapture(node);
    const events: string[] = [];
    el.addEventListener('lr-node-activate', () => events.push('activate'));
    el.addEventListener('lr-node-move', () => events.push('move'));
    node.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 6, clientX: 10, clientY: 10, bubbles: true, composed: true }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 6, clientX: 60, clientY: 10 }));
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 6, clientX: 60, clientY: 10 }));
    node.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, clientX: 60, clientY: 10 }));
    expect(events).to.deep.equal(['move']);
    await new Promise((resolve) => setTimeout(resolve, 0));
    node.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    expect(events).to.deep.equal(['move', 'activate']);
  });

  for (const ending of ['blur', 'Escape'] as const) {
    it(`cancels an uncaptured connect gesture on window ${ending}`, async () => {
      const el = await canvas(html`<lr-flow-canvas connectable style="width:600px;height:400px"
        .nodes=${[{ id: 'a', position: { x: 0, y: 0 } }, { id: 'b', position: { x: 300, y: 0 } }]}></lr-flow-canvas>`);
      await el.updateComplete;
      const handle = document.createElement('div');
      handle.dataset['handleKind'] = 'output';
      handle.dataset['handleId'] = 'out';
      wrapper(el, 'a').append(handle);
      let connected = 0;
      el.addEventListener('lr-connect', () => connected++);
      handle.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 8, clientX: 0, clientY: 0, bubbles: true, composed: true }));
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="connection-line"]') !== null).to.equal(true);
      if (ending === 'blur') window.dispatchEvent(new FocusEvent('blur'));
      else keydown(window, 'Escape');
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="connection-line"]') === null).to.equal(true);
      window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 8, clientX: 300, clientY: 0 }));
      expect(connected).to.equal(0);
    });
  }

  for (const focused of ['node control', 'edge', 'card content', 'viewport'] as const) {
    it(`cancels only the connect gesture on Escape while the ${focused} has focus`, async () => {
      const el = await canvas(html`<lr-flow-canvas connectable style="width:600px;height:400px"
        .nodes=${[{ id: 'a', position: { x: 0, y: 0 } }, { id: 'b', position: { x: 300, y: 0 } }, { id: 'c', position: { x: 0, y: 200 } }]}
        .edges=${[{ id: 'e', source: 'a', target: 'b' }]}>
        <div node-id="b"><button id="inner">Run</button></div>
      </lr-flow-canvas>`);
      await el.updateComplete;
      await frame();
      await el.updateComplete;
      el.selectedNodeIds = ['c'];
      await el.updateComplete;
      const target = focused === 'node control' ? control(el, 'a')
        : focused === 'edge' ? part(el, '[part="edge"]')
        : focused === 'card content' ? el.querySelector<HTMLElement>('#inner')!
        : part(el, '[part="viewport"]');
      await focusByKeyboard(target);
      const handle = document.createElement('div');
      handle.dataset['handleKind'] = 'output';
      handle.dataset['handleId'] = 'out';
      wrapper(el, 'a').append(handle);
      handle.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 8, clientX: 0, clientY: 0, bubbles: true, composed: true }));
      await el.updateComplete;
      expect(el.shadowRoot!.querySelectorAll('[part="connection-line"]').length).to.equal(1);
      const escapes: boolean[] = [];
      const enclosing = (event: KeyboardEvent): void => {
        if (event.key === 'Escape') escapes.push(event.defaultPrevented);
      };
      document.addEventListener('keydown', enclosing);
      try {
        await sendKeys({ press: 'Escape' });
        await el.updateComplete;
        expect(el.shadowRoot!.querySelectorAll('[part="connection-line"]').length).to.equal(0);
        expect(escapes, 'an enclosing overlay sees a handled key').to.deep.equal([true]);
        expect([...el.selectedNodeIds], 'the selection survives').to.deep.equal(['c']);
      } finally {
        document.removeEventListener('keydown', enclosing);
        window.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 8 }));
      }
    });
  }

  it('abandons an uncaptured pan and node drag when the window loses focus', async () => {
    const el = await canvas(html`<lr-flow-canvas nodes-draggable style="width:600px;height:400px"
      .nodes=${[{ id: 'a', position: { x: 0, y: 0 } }]}></lr-flow-canvas>`);
    await el.updateComplete;
    el.setViewport({ x: 0, y: 0, zoom: 1 });
    const background = part(el, '[part="background"]');
    noCapture(background);
    background.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 21, clientX: 100, clientY: 100, bubbles: true }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 21, clientX: 130, clientY: 100 }));
    expect(el.viewport.x).to.equal(30);
    window.dispatchEvent(new FocusEvent('blur'));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 21, clientX: 190, clientY: 100 }));
    expect(el.viewport.x).to.equal(0);
    expect(part(el, '[part="viewport"]').hasAttribute('data-panning')).to.equal(false);

    let moves = 0;
    el.addEventListener('lr-node-move', () => { moves += 1; });
    const node = wrapper(el, 'a');
    noCapture(node);
    node.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 22, clientX: 10, clientY: 10, bubbles: true, composed: true }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 22, clientX: 60, clientY: 10 }));
    window.dispatchEvent(new FocusEvent('blur'));
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 22, clientX: 60, clientY: 10 }));
    expect(moves).to.equal(0);
    expect(node.style.transform.replace(/\s+/g, '')).to.match(/^translate\(0px(,0px)?\)$/);
  });

  it('keeps a captured pan when the window loses focus', async () => {
    const el = await canvas();
    el.nodes = [{ id: 'a', position: { x: 0, y: 0 } }];
    await el.updateComplete;
    el.setViewport({ x: 0, y: 0, zoom: 1 });
    const background = part(el, '[part="background"]');
    noCapture(background);
    background.hasPointerCapture = () => true;
    background.releasePointerCapture = () => {};
    background.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 23, clientX: 100, clientY: 100, bubbles: true }));
    window.dispatchEvent(new FocusEvent('blur'));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 23, clientX: 130, clientY: 100 }));
    expect(el.viewport.x).to.equal(30);
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 23, clientX: 130, clientY: 100 }));
  });

  it('starts a connection from an output handle while nodes are also draggable', async () => {
    const el = await canvas(html`<lr-flow-canvas nodes-draggable connectable style="width:600px;height:400px"
      .nodes=${[{ id: 'a', position: { x: 0, y: 0 } }, { id: 'b', position: { x: 300, y: 0 } }]}></lr-flow-canvas>`);
    await el.updateComplete;
    const node = wrapper(el, 'a');
    noCapture(node);
    const handle = document.createElement('div');
    handle.dataset['handleKind'] = 'output';
    handle.dataset['handleId'] = 'out';
    node.append(handle);
    const target = document.createElement('div');
    target.dataset['handleKind'] = 'input';
    target.dataset['handleId'] = 'in';
    wrapper(el, 'b').append(target);
    const events: string[] = [];
    el.addEventListener('lr-node-move', () => events.push('move'));
    el.addEventListener('lr-connect', () => events.push('connect'));
    handle.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 9, clientX: 0, clientY: 0, bubbles: true, composed: true }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 9, clientX: 200, clientY: 0 }));
    target.dispatchEvent(new PointerEvent('pointerup', { pointerId: 9, clientX: 300, clientY: 0, bubbles: true, composed: true }));
    expect(events).to.deep.equal(['connect']);
  });
});

describe('lr-flow-canvas coordinates', () => {
  it('returns finite content coordinates for non-finite client points', async () => {
    const el = await canvas();
    el.nodes = [{ id: 'a', position: { x: 0, y: 0 } }];
    await el.updateComplete;
    for (const [x, y] of [[Number.NaN, 4], [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]] as const) {
      const point = el.toContentPoint(x, y);
      expect([Number.isFinite(point.x), Number.isFinite(point.y)]).to.deep.equal([true, true]);
    }
  });

  it('never emits negative zero from a snapped node move', async () => {
    const el = await canvas(html`<lr-flow-canvas nodes-draggable grid="8" style="width:600px;height:400px"
      .nodes=${[{ id: 'a', position: { x: 0, y: 0 } }]}></lr-flow-canvas>`);
    await frame();
    el.setViewport({ x: 0, y: 0, zoom: 1 });
    await el.updateComplete;
    const node = wrapper(el, 'a');
    noCapture(node);
    let position: { x: number; y: number } | undefined;
    el.addEventListener('lr-node-move', (event) => { position = (event as CustomEvent).detail.position; });
    node.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 4, clientX: 10, clientY: 10, bubbles: true, composed: true }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 4, clientX: 9, clientY: 26 }));
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 4, clientX: 9, clientY: 26 }));
    expect(position).to.not.equal(undefined);
    expect(Object.is(position!.x, -0)).to.equal(false);
    expect(position!.y).to.equal(16);
  });

  for (const orientation of ['horizontal', 'vertical'] as const) {
    it(`places node cards in the same content plane as edges under ${orientation} RTL`, async () => {
      const el = await canvas(html`<lr-flow-canvas dir="rtl" orientation=${orientation} style="width:600px;height:400px"
        .nodes=${[{ id: 'a', position: { x: 40, y: 30 } }]}></lr-flow-canvas>`);
      await frame();
      await frame();
      el.setViewport({ x: 0, y: 0, zoom: 1 });
      await el.updateComplete;
      const node = wrapper(el, 'a');
      const rect = node.getBoundingClientRect();
      const center = el.toContentPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      expect(center.x).to.be.closeTo(40 + node.offsetWidth / 2, 1);
      expect(center.y).to.be.closeTo(30 + node.offsetHeight / 2, 1);
    });
  }

  it('keeps the dotted background under the whole viewport at the minimum zoom and far pans', async () => {
    const el = await canvas();
    el.nodes = [{ id: 'a', position: { x: 0, y: 0 } }];
    await el.updateComplete;
    el.setViewport({ x: -9000, y: 7000, zoom: 0.25 });
    await el.updateComplete;
    const viewport = part(el, '[part="viewport"]').getBoundingClientRect();
    const background = part(el, '[part="background"]').getBoundingClientRect();
    expect(background.left).to.be.at.most(viewport.left + 0.5);
    expect(background.top).to.be.at.most(viewport.top + 0.5);
    expect(background.right).to.be.at.least(viewport.right - 0.5);
    expect(background.bottom).to.be.at.least(viewport.bottom - 0.5);
    const hit = el.shadowRoot!.elementFromPoint(viewport.right - 10, viewport.bottom - 10);
    expect(hit?.getAttribute('part')).to.equal('background');
  });
});

describe('lr-flow-canvas hostile keys', () => {
  it('reports a __proto__ node position as an own layout entry without touching the prototype', async () => {
    const el = document.createElement('lr-flow-canvas') as LyraFlowCanvas;
    el.style.cssText = 'width:600px;height:400px';
    let detail: FlowLayoutChangeDetail | undefined;
    el.addEventListener('lr-layout-change', (event) => { detail = (event as CustomEvent<FlowLayoutChangeDetail>).detail; });
    el.nodes = [{ id: '__proto__' }, { id: 'constructor' }];
    await fixture(html`<div></div>`).then((host) => host.append(el));
    await waitUntil(() => detail !== undefined, 'layout');
    expect(Object.getPrototypeOf(detail!.positions)).to.equal(Object.prototype);
    expect(Object.hasOwn(detail!.positions, '__proto__')).to.equal(true);
    expect(Object.hasOwn(detail!.positions, 'constructor')).to.equal(true);
  });

  it('does not read inherited decorations for prototype-named edges and nodes', async () => {
    const el = await canvas();
    el.nodes = [{ id: 'toString', position: { x: 0, y: 0 } }, { id: 'b', position: { x: 300, y: 0 } }];
    el.edges = [{ id: 'constructor', source: 'toString', target: 'b', tone: 'success' }];
    el.decorations = {};
    await el.updateComplete;
    expect(part(el, '[part="edge"]').getAttribute('data-tone')).to.equal('success');
  });
});

describe('lr-flow-canvas accessibility wiring', () => {
  it('forwards a host aria-describedby onto the focusable viewport', async () => {
    const root = await fixture<HTMLElement>(html`<div><p id="canvas-hint">Arrow keys move between steps.</p>
      <lr-flow-canvas aria-describedby="canvas-hint" style="width:400px;height:300px"></lr-flow-canvas></div>`);
    const el = root.querySelector<LyraFlowCanvas>('lr-flow-canvas')!;
    el.nodes = [{ id: 'a', position: { x: 0, y: 0 } }];
    await el.updateComplete;
    const viewport = part(el, '[part="viewport"]') as HTMLElement & { ariaDescribedByElements?: Element[] | null };
    const hint = root.querySelector('#canvas-hint')!;
    if (Reflect.has(viewport, 'ariaDescribedByElements')) {
      await waitUntil(() => (viewport.ariaDescribedByElements ?? []).includes(hint), 'description never reached the viewport');
    } else {
      await waitUntil(() => (viewport.getAttribute('aria-describedby') ?? '').includes('canvas-hint'), 'no fallback description');
    }
  });

  it('names nodes and edges with blank labels from their ids', async () => {
    const el = await canvas();
    el.nodes = [{ id: 'fetch', position: { x: 0, y: 0 }, data: { label: '   ' } }, { id: 'sum', position: { x: 300, y: 0 } }];
    el.edges = [{ id: 'e', source: 'fetch', target: 'sum', label: '  ' }];
    await el.updateComplete;
    expect(control(el, 'fetch').getAttribute('aria-label')).to.equal('Node fetch');
    const card = wrapper(el, 'fetch').querySelector<HTMLElement & { heading: string }>('[data-flow-canvas-default-card]')!;
    expect(card.heading).to.equal('fetch');
    expect(part(el, '[part="edge"]').getAttribute('aria-label')).to.equal('Edge from Node fetch to Node sum');
    expect(el.shadowRoot!.querySelector('[part="edge-label"]') === null).to.equal(true);
  });

  it('forwards string overrides to its fallback node cards', async () => {
    const el = await canvas();
    el.strings = { statusRunning: 'Läuft gerade' };
    el.nodes = [{ id: 'a', position: { x: 0, y: 0 } }];
    el.decorations = { a: { status: 'running' } };
    await el.updateComplete;
    const card = wrapper(el, 'a').querySelector<HTMLElement & { updateComplete: Promise<unknown> }>('[data-flow-canvas-default-card]')!;
    await card.updateComplete;
    expect(card.shadowRoot!.querySelector('[part="status"]')!.textContent).to.contain('Läuft gerade');
  });
});

describe('lr-flow-canvas keyboard connect', () => {
  const connectable = () => canvas(html`<lr-flow-canvas connectable nodes-draggable style="width:600px;height:400px"
    .nodes=${[{ id: 'a', position: { x: 0, y: 0 } }, { id: 'b', position: { x: 300, y: 0 } }, { id: 'c', position: { x: 600, y: 0 } }]}></lr-flow-canvas>`);

  it('cancels keyboard connect when focus moves to another item', async () => {
    const el = await connectable();
    await el.updateComplete;
    await focusByKeyboard(control(el, 'a'));
    keydown(control(el, 'a'), 'c');
    await el.updateComplete;
    const events: string[] = [];
    el.addEventListener('lr-connect', () => events.push('connect'));
    el.addEventListener('lr-node-activate', (event) => events.push(`activate:${(event as CustomEvent).detail.nodeId}`));
    await focusByKeyboard(control(el, 'b'));
    keydown(control(el, 'b'), 'Enter');
    expect(events).to.deep.equal(['activate:b']);
  });

  for (const destination of ['viewport', 'card content', 'page'] as const) {
    it(`cancels keyboard connect when focus moves from the source to the ${destination}`, async () => {
      const host = await fixture<HTMLElement>(html`<div>
        <lr-flow-canvas connectable style="width:600px;height:400px"
          .nodes=${[{ id: 'a', position: { x: 0, y: 0 } }, { id: 'b', position: { x: 300, y: 0 } }]}>
          <div node-id="a"><button id="inner">Run</button></div>
        </lr-flow-canvas><button id="outside">Outside</button>
      </div>`);
      const el = host.querySelector<LyraFlowCanvas>('lr-flow-canvas')!;
      await el.updateComplete;
      await frame();
      await el.updateComplete;
      await focusByKeyboard(control(el, 'a'));
      keydown(control(el, 'a'), 'c');
      await el.updateComplete;
      expect(wrapper(el, 'b').hasAttribute('data-connect-target')).to.equal(true);
      const target = destination === 'viewport' ? part(el, '[part="viewport"]')
        : host.querySelector<HTMLElement>(destination === 'page' ? '#outside' : '#inner')!;
      target.focus();
      await el.updateComplete;
      expect(wrapper(el, 'b').hasAttribute('data-connect-target')).to.equal(false);
      let connected = 0;
      el.addEventListener('lr-connect', () => { connected += 1; });
      keydown(control(el, 'a'), 'Enter');
      expect(connected).to.equal(0);
    });
  }

  it('keeps keyboard connect while the arrow keys cycle its target', async () => {
    const el = await connectable();
    await el.updateComplete;
    await focusByKeyboard(control(el, 'a'));
    await sendKeys({ press: 'c' });
    for (const id of ['b', 'c', 'b']) {
      await el.updateComplete;
      expect(wrapper(el, id).hasAttribute('data-connect-target'), id).to.equal(true);
      await sendKeys({ press: 'ArrowRight' });
    }
  });

  it('does not nudge with Ctrl+Arrow while choosing a connect target', async () => {
    const el = await connectable();
    await el.updateComplete;
    await focusByKeyboard(control(el, 'a'));
    keydown(control(el, 'a'), 'c');
    await el.updateComplete;
    let moved = false;
    el.addEventListener('lr-node-move', () => { moved = true; });
    keydown(control(el, 'a'), 'ArrowRight', { ctrlKey: true });
    expect(moved).to.equal(false);
  });

  it('returns focus to the node control when Escape is pressed inside its card content', async () => {
    const el = await canvas(html`<lr-flow-canvas style="width:600px;height:400px"
      .nodes=${[{ id: 'a', position: { x: 0, y: 0 } }]}>
      <div node-id="a"><button id="inner">Run</button></div>
    </lr-flow-canvas>`);
    await el.updateComplete;
    await Promise.resolve();
    await el.updateComplete;
    const inner = el.querySelector<HTMLButtonElement>('#inner')!;
    await focusByKeyboard(inner);
    await sendKeys({ press: 'Escape' });
    await waitUntil(() => el.shadowRoot!.activeElement === control(el, 'a'), 'Escape never returned focus to the node');
  });
});

describe('lr-flow-canvas focus rescue', () => {
  it('moves focus to the next node when the focused node is removed', async () => {
    const el = await canvas();
    el.nodes = [{ id: 'a', position: { x: 0, y: 0 } }, { id: 'b', position: { x: 300, y: 0 } }];
    await el.updateComplete;
    await focusByKeyboard(control(el, 'a'));
    el.nodes = [{ id: 'b', position: { x: 300, y: 0 } }];
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.activeElement === control(el, 'b'), 'focus fell out of the canvas');
  });

  it('moves focus to the next node even while that node is outside the viewport', async () => {
    // Node wrappers use content-visibility: auto, so the next node, rendered off-screen for the
    // repair, is a skipped subtree: still focusable, but hidden to a check that counts skipped
    // content as invisible.
    const el = await canvas();
    // The first layout fits the view to `a` alone; `b` arrives afterwards, far outside it.
    el.nodes = [{ id: 'a', position: { x: 0, y: 0 } }];
    await el.updateComplete;
    await twoFrames();
    el.nodes = [{ id: 'a', position: { x: 0, y: 0 } }, { id: 'b', position: { x: 6000, y: 0 } }];
    await el.updateComplete;
    await focusByKeyboard(control(el, 'a'));
    await twoFrames();
    el.nodes = [{ id: 'b', position: { x: 6000, y: 0 } }];
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.activeElement === control(el, 'b'), 'focus did not reach the off-screen next node');
  });

  it('moves focus to the next node when the focused node becomes disabled', async () => {
    const el = await canvas();
    el.nodes = [{ id: 'a', position: { x: 0, y: 0 } }, { id: 'b', position: { x: 300, y: 0 } }];
    await el.updateComplete;
    await focusByKeyboard(control(el, 'a'));
    el.nodes = [{ id: 'a', position: { x: 0, y: 0 }, disabled: true }, { id: 'b', position: { x: 300, y: 0 } }];
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.activeElement === control(el, 'b'), 'focus stayed on a disabled control');
  });

  it('moves focus to the next node inside a canvas adopted by another document', async () => {
    const el = await canvas();
    const host = await fixture<HTMLIFrameElement>(html`<iframe title="Flow" width="700" height="500"></iframe>`);
    const destination = host.contentDocument!;
    destination.body.append(destination.adoptNode(el));
    el.nodes = [{ id: 'a', position: { x: 0, y: 0 } }, { id: 'b', position: { x: 300, y: 0 } }];
    await el.updateComplete;
    await focusByKeyboard(control(el, 'a'), destination.body);
    expect(el.shadowRoot!.activeElement === control(el, 'a')).to.equal(true);
    el.nodes = [{ id: 'b', position: { x: 300, y: 0 } }];
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.activeElement === control(el, 'b'), 'focus fell out of the adopted canvas');
  });

  it('moves focus to the next node when the focused one was rendered before another document adopted the canvas', async () => {
    const el = await canvas(html`<lr-flow-canvas style="width:600px;height:400px"
      .nodes=${[{ id: 'a', position: { x: 0, y: 0 } }, { id: 'b', position: { x: 300, y: 0 } }]}></lr-flow-canvas>`);
    await el.updateComplete;
    const host = await fixture<HTMLIFrameElement>(html`<iframe title="Flow" width="700" height="500"></iframe>`);
    const destination = host.contentDocument!;
    const rendered = control(el, 'a');
    destination.body.append(destination.adoptNode(el));
    await el.updateComplete;
    expect(control(el, 'a') === rendered, 'the adopted canvas keeps its rendered node').to.equal(true);
    await focusByKeyboard(control(el, 'a'), destination.body);
    expect(el.shadowRoot!.activeElement === control(el, 'a')).to.equal(true);
    el.nodes = [{ id: 'b', position: { x: 300, y: 0 } }];
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.activeElement === control(el, 'b'), 'focus fell out of the adopted canvas');
  });

  it('moves focus to the viewport when the focused edge disappears', async () => {
    const el = await canvas();
    el.nodes = [{ id: 'a', position: { x: 0, y: 0 } }, { id: 'b', position: { x: 300, y: 0 } }];
    el.edges = [{ id: 'e', source: 'a', target: 'b' }];
    await el.updateComplete;
    await focusByKeyboard(el.shadowRoot!.querySelector<SVGElement>('[part="edge"]')!);
    el.nodes = [];
    el.edges = [];
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.activeElement === part(el, '[part="viewport"]'), 'focus fell out of the canvas');
  });
});

type Source = LyraGraphSource<FlowNode, FlowEdge>;

function source(): { source: Source } {
  const row = (index: number) => ({
    key: `node:${index}`,
    order: index,
    value: { kind: 'node' as const, value: { id: String(index), accessibleLabel: `Node ${index}` } },
  });
  const state = {
    source: {
      revision: 1,
      records: {
        revision: 1,
        query: async (request: { pageNumber: number; pageSize: number; query: { kind: string } }) => {
          if (request.query.kind === 'edges') return { rows: [], total: 0, summary: { nodes: 3, edges: 0 } };
          const rows = Array.from({ length: 3 }, (_, index) => row(index)).slice((request.pageNumber - 1) * request.pageSize, request.pageNumber * request.pageSize);
          return { rows, total: 3, summary: { nodes: 3, edges: 0 } };
        },
        lookup: async (keys: readonly string[]) => keys.map((key) => row(Number(key.slice(5)))),
        locate: async (key: string) => Number(key.slice(5)),
      },
      scene: async () => ({
        nodes: [{ key: 'node:0', value: { id: '0' }, position: { x: 0, y: 0 } }],
        edges: [],
        coverage: 'complete' as const,
        total: { nodes: 3, edges: 0 },
        worldBounds: { x: 0, y: 0, width: 200, height: 100 },
      }),
    } as unknown as Source,
  };
  return state;
}

describe('lr-flow-canvas source navigator', () => {
  it('restores the controlled search text after a stale edit is rejected', async () => {
    const data = source();
    const el = await canvas(html`<lr-flow-canvas style="width:640px;height:480px" .graphSource=${data.source}></lr-flow-canvas>`);
    await waitUntil(() => el.shadowRoot!.querySelector('[data-source-key]') !== null, 'records');
    const search = part<HTMLInputElement>(el, '[data-source-search]');
    (data.source as { revision: number }).revision = 2;
    search.value = 'stale';
    search.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    el.requestUpdate('test', 0);
    await el.updateComplete;
    expect(part<HTMLInputElement>(el, '[data-source-search]').value).to.equal('');
  });

  it('keeps focus in the navigator when its focused scope control removes itself', async () => {
    const data = source();
    const el = await canvas(html`<lr-flow-canvas style="width:640px;height:480px" .graphSource=${data.source}></lr-flow-canvas>`);
    await waitUntil(() => el.shadowRoot!.querySelector('[data-source-key]') !== null, 'records');
    const scope = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="source-record"] button + button')!;
    await focusByKeyboard(scope);
    scope.click();
    const allSelector = '[part="source-navigator"] > [part="source-controls"]:first-child > button';
    await waitUntil(() => el.shadowRoot!.querySelector(allSelector) !== null, 'scoped query');
    const all = el.shadowRoot!.querySelector<HTMLButtonElement>(allSelector)!;
    await focusByKeyboard(all);
    all.click();
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.querySelector(allSelector) === null, 'all records');
    const active = el.shadowRoot!.activeElement;
    expect(active !== null && part(el, '[part="source-navigator"]').contains(active)).to.equal(true);
  });
});

describe('lr-flow-canvas drop target', () => {
  afterEach(async () => {
    await setForcedColors('none');
  });

  it('keeps the drop highlight while a drag moves over a node inside the viewport', async () => {
    const el = await canvas(html`<lr-flow-canvas droppable style="width:600px;height:400px"
      .nodes=${[{ id: 'a', position: { x: 0, y: 0 } }]}></lr-flow-canvas>`);
    await el.updateComplete;
    const viewport = part(el, '[part="viewport"]');
    viewport.setAttribute('data-drop-active', '');
    viewport.dispatchEvent(new DragEvent('dragleave', { bubbles: true, relatedTarget: wrapper(el, 'a') }));
    expect(viewport.hasAttribute('data-drop-active')).to.equal(true);
    viewport.dispatchEvent(new DragEvent('dragleave', { bubbles: true, relatedTarget: document.body }));
    expect(viewport.hasAttribute('data-drop-active')).to.equal(false);
  });

  it('keeps the drop highlight over a card that belongs to the document the canvas was adopted by', async () => {
    const el = await canvas(html`<lr-flow-canvas droppable style="width:600px;height:400px"
      .nodes=${[{ id: 'a', position: { x: 0, y: 0 } }]}></lr-flow-canvas>`);
    const host = await fixture<HTMLIFrameElement>(html`<iframe title="Flow" width="700" height="500"></iframe>`);
    const destination = host.contentDocument!;
    const card = destination.createElement('div');
    card.slot = 'node-a';
    destination.body.append(destination.adoptNode(el));
    el.append(card);
    await el.updateComplete;
    const viewport = part(el, '[part="viewport"]');
    viewport.setAttribute('data-drop-active', '');
    viewport.dispatchEvent(new DragEvent('dragleave', { bubbles: true, relatedTarget: card }));
    expect(viewport.hasAttribute('data-drop-active')).to.equal(true);
    viewport.dispatchEvent(new DragEvent('dragleave', { bubbles: true, relatedTarget: destination.body }));
    expect(viewport.hasAttribute('data-drop-active')).to.equal(false);
  });

  it('keeps a focus indicator on the active drop target in forced colors', async () => {
    const el = await canvas(html`<lr-flow-canvas droppable style="width:600px;height:400px"
      .nodes=${[{ id: 'a', position: { x: 0, y: 0 } }]}></lr-flow-canvas>`);
    await el.updateComplete;
    const viewport = part(el, '[part="viewport"]');
    await focusByKeyboard(viewport);
    viewport.setAttribute('data-drop-active', '');
    await setForcedColors('active');
    await twoFrames();
    expect(matchMedia('(forced-colors: active)').matches).to.equal(true);
    const ring = getComputedStyle(viewport, '::after');
    expect(ring.borderTopStyle).to.equal('solid');
    expect(parseFloat(ring.borderTopWidth)).to.be.greaterThan(0);
  });
});
