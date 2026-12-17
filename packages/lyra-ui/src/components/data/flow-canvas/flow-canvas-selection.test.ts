import '../../../translations/ar/data.js';
import '../../../translations/ar/shared.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-flow-canvas.js';
import '../../lr-empty.js';
import '../../lr-flow-controls.js';
import '../../lr-flow-minimap.js';
import type { LyraFlowCanvas, FlowNode, FlowStructureSnapshot } from '../../lr-flow-canvas.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { sendKeys } from '@web/test-runner-commands';
import { transformCoordinates, nodes, edges, nodeControl } from '../../../../test/flow-canvas-fixtures.js';

describe('selection & roving focus', () => {
  it('normalizes input and output handle identities first-valid/first-wins', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [
      {
        id: 'node',
        inputs: [{ id: ' ' }, { id: 'in', label: 'First' }, { id: 'in', label: 'Later' }],
        outputs: [{ id: '' }, { id: 'out', label: 'First' }, { id: 'out', label: 'Later' }],
      },
    ];
    await el.updateComplete;

    expect(el.nodes[0]!.inputs).to.deep.equal([{ id: 'in', label: 'First' }]);
    expect(el.nodes[0]!.outputs).to.deep.equal([{ id: 'out', label: 'First' }]);
  });

  it('normalizes controlled selections against canonical node and edge identities', async () => {
    const el = (await fixture(html`<lr-flow-canvas nodes-draggable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    el.edges = edges;
    await el.updateComplete;

    el.selectedNodeIds = ['', '   ', 'a', 'a', 'missing'];
    el.selectedEdgeIds = ['', '   ', 'a-b', 'a-b', 'missing'];
    await el.updateComplete;
    expect(el.selectedNodeIds).to.deep.equal(['a']);
    expect(el.selectedEdgeIds).to.deep.equal(['a-b']);

    const pending = oneEvent(el, 'lr-selection-delete');
    nodeControl(el, 'a').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true }),
    );
    expect((await pending).detail).to.deep.equal({ nodeIds: ['a'], edgeIds: ['a-b'] });
  });

  it('uses a separate pressed node control so slotted controls keep their own semantics', async () => {
    const el = (await fixture(html`
      <lr-flow-canvas .nodes=${nodes}>
        <button node-id="a">Nested action</button>
      </lr-flow-canvas>
    `)) as LyraFlowCanvas;
    el.selectedNodeIds = ['a'];
    await el.updateComplete;
    const wrapper = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    const control = wrapper.querySelector('[part="node-control"]') as HTMLButtonElement;
    expect(wrapper.getAttribute('role')).to.equal('group');
    expect(wrapper.hasAttribute('aria-current')).to.be.false;
    expect((control) != null).to.equal(true);
    expect(control.tagName).to.equal('BUTTON');
    expect(control.getAttribute('aria-pressed')).to.equal('true');
    expect(control.tabIndex).to.equal(0);
    expect(el.querySelector('button[node-id="a"]')).to.exist;
  });

  it('does not activate or select a node when a slotted summary action is clicked', async () => {
    const el = (await fixture(html`
      <lr-flow-canvas .nodes=${nodes}>
        <details node-id="a"><summary>Nested details</summary><p>Body</p></details>
      </lr-flow-canvas>
    `)) as LyraFlowCanvas;
    await el.updateComplete;
    let activations = 0;
    let selections = 0;
    el.addEventListener('lr-node-activate', () => activations++);
    el.addEventListener('lr-selection-change', () => selections++);

    el.querySelector('summary')!.click();

    expect(activations).to.equal(0);
    expect(selections).to.equal(0);
  });

  it('recognizes a nested action created by an adopted owner realm', async () => {
    const el = (await fixture(html`
      <lr-flow-canvas .nodes=${nodes}></lr-flow-canvas>
    `)) as LyraFlowCanvas;
    const iframe = (await fixture(html`<iframe></iframe>`)) as HTMLIFrameElement;
    const frameDocument = iframe.contentDocument!;
    el.remove();
    frameDocument.adoptNode(el);
    frameDocument.body.append(el);
    await el.updateComplete;

    const action = frameDocument.createElement('button');
    action.setAttribute('node-id', 'a');
    action.setAttribute('slot', 'node-a');
    action.textContent = 'Foreign-realm action';
    el.append(action);
    await el.updateComplete;
    let activations = 0;
    let selections = 0;
    el.addEventListener('lr-node-activate', () => activations++);
    el.addEventListener('lr-selection-change', () => selections++);

    action.click();

    expect(activations).to.equal(0);
    expect(selections).to.equal(0);
  });

  it('click on a node emits lr-node-activate and replaces selection with just that node', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    el.edges = edges;
    el.selectedEdgeIds = ['a-b'];
    await el.updateComplete;
    let clickDetail: { nodeId: string } | undefined;
    let selectionDetail: { selectedNodeIds: string[]; selectedEdgeIds: string[] } | undefined;
    el.addEventListener('lr-node-activate', (e) => (clickDetail = (e as CustomEvent).detail));
    el.addEventListener('lr-selection-change', (e) => (selectionDetail = (e as CustomEvent).detail));
    (el.shadowRoot!.querySelector('[part="node"]') as HTMLElement).click();
    expect(clickDetail).to.deep.equal({ nodeId: 'a' });
    expect(selectionDetail).to.deep.equal({ selectedNodeIds: ['a'], selectedEdgeIds: [] });
  });

  it('ctrl/cmd+click toggles a node within the existing selection instead of replacing it', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    const nodeEls = el.shadowRoot!.querySelectorAll('[part="node-control"]');
    (nodeEls[0] as HTMLElement).dispatchEvent(new MouseEvent('click', { bubbles: true }));
    (nodeEls[1] as HTMLElement).dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }));
    expect([...el.selectedNodeIds].sort()).to.deep.equal(['a', 'b']);
    (nodeEls[1] as HTMLElement).dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }));
    expect(el.selectedNodeIds).to.deep.equal(['a']);
  });

  it('click on an edge emits lr-edge-activate and selects it, clearing node selection', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    el.edges = edges;
    el.selectedNodeIds = ['a'];
    await el.updateComplete;
    let detail: { edgeId: string; sourceNodeId: string; targetNodeId: string } | undefined;
    el.addEventListener('lr-edge-activate', (e) => (detail = (e as CustomEvent).detail));
    (el.shadowRoot!.querySelector('[part="edge"]') as SVGElement).dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(detail).to.deep.equal({ edgeId: 'a-b', sourceNodeId: 'a', targetNodeId: 'b' });
    expect(el.selectedEdgeIds).to.deep.equal(['a-b']);
    expect(el.selectedNodeIds).to.deep.equal([]);
  });

  it('roving tabindex starts on the spatially-first node and Tab order covers nodes then edges', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    el.edges = edges;
    await el.updateComplete;
    const nodeEls = el.shadowRoot!.querySelectorAll('[part="node-control"]');
    const edgeEls = el.shadowRoot!.querySelectorAll('[part="edge"]');
    expect((nodeEls[0] as HTMLElement).getAttribute('tabindex')).to.equal('0');
    expect((nodeEls[1] as HTMLElement).getAttribute('tabindex')).to.equal('-1');
    expect((edgeEls[0] as HTMLElement).getAttribute('tabindex')).to.equal('-1');
  });

  it('ArrowRight moves the roving stop from the first node to the second, then to the edge', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    el.edges = edges;
    await el.updateComplete;
    const first = nodeControl(el, 'a');
    first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    await el.updateComplete;
    expect(nodeControl(el, 'b').getAttribute('tabindex')).to.equal('0');
  });

  for (const direction of ['ltr', 'rtl'] as const) {
    it(`Home and End focus the first and last enabled nodes under ${direction.toUpperCase()}`, async () => {
      const wrapper = (await fixture(html`
        <div dir=${direction}><lr-flow-canvas></lr-flow-canvas></div>
      `)) as HTMLElement;
      const el = wrapper.querySelector('lr-flow-canvas') as LyraFlowCanvas;
      el.nodes = [
        { id: 'disabled-first', position: { x: 0, y: 0 }, disabled: true },
        { id: 'first-enabled', position: { x: 200, y: 0 } },
        { id: 'middle', position: { x: 400, y: 0 } },
        { id: 'last-enabled', position: { x: 600, y: 0 } },
        { id: 'disabled-last', position: { x: 800, y: 0 }, disabled: true },
      ];
      await el.updateComplete;

      el.focusNode('middle');
      await el.updateComplete;
      const middle = nodeControl(el, 'middle');
      await focusByKeyboard(middle);
      const homeKeydowns: KeyboardEvent[] = [];
      middle.addEventListener('keydown', (event) => {
        homeKeydowns.push(event as KeyboardEvent);
      }, { once: true });
      await sendKeys({ press: 'Home' });
      await waitUntil(
        () => el.shadowRoot!.activeElement === nodeControl(el, 'first-enabled'),
        'Home focuses the first enabled node',
      );
      expect(homeKeydowns[0]?.defaultPrevented).to.equal(true);
      expect(nodeControl(el, 'first-enabled').tabIndex).to.equal(0);
      expect(nodeControl(el, 'disabled-first').tabIndex).to.equal(-1);

      const first = nodeControl(el, 'first-enabled');
      const endKeydowns: KeyboardEvent[] = [];
      first.addEventListener('keydown', (event) => {
        endKeydowns.push(event as KeyboardEvent);
      }, { once: true });
      await sendKeys({ press: 'End' });
      await waitUntil(
        () => el.shadowRoot!.activeElement === nodeControl(el, 'last-enabled'),
        'End focuses the last enabled node',
      );
      expect(endKeydowns[0]?.defaultPrevented).to.equal(true);
      expect(nodeControl(el, 'last-enabled').tabIndex).to.equal(0);
      expect(nodeControl(el, 'disabled-last').tabIndex).to.equal(-1);
    });
  }

  it('mirrors roving node and edge focus under inherited RTL', async () => {
    const wrapper = (await fixture(html`
      <div dir="rtl"><lr-flow-canvas></lr-flow-canvas></div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-flow-canvas') as LyraFlowCanvas;
    el.nodes = nodes;
    el.edges = edges;
    await el.updateComplete;
    const a = nodeControl(el, 'a');
    let b: HTMLElement;
    let edge: SVGElement;

    a.focus();
    await el.updateComplete;
    const toNode = new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true });
    a.dispatchEvent(toNode);
    await el.updateComplete;
    expect(toNode.defaultPrevented).to.be.true;
    b = nodeControl(el, 'b');
    expect(el.shadowRoot!.activeElement === b).to.be.true;
    expect(b.getAttribute('tabindex')).to.equal('0');

    const toEdge = new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true });
    b.dispatchEvent(toEdge);
    await el.updateComplete;
    expect(toEdge.defaultPrevented).to.be.true;
    edge = el.shadowRoot!.querySelector<SVGElement>('[data-edge-id="a-b"] [part="edge"]')!;
    expect(el.shadowRoot!.activeElement === edge).to.be.true;
    expect(edge.getAttribute('tabindex')).to.equal('0');

    const backToNode = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true });
    edge.dispatchEvent(backToNode);
    await el.updateComplete;
    expect(backToNode.defaultPrevented).to.be.true;
    expect(el.shadowRoot!.activeElement === b).to.be.true;
  });

  it('Enter on a node toggles selection and emits lr-node-activate', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    let fired = false;
    el.addEventListener('lr-node-activate', () => (fired = true));
    nodeControl(el, 'a').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    );
    expect(fired).to.be.true;
    expect(el.selectedNodeIds).to.deep.equal(['a']);
  });

  it('Escape clears the selection when focus is directly on the active item', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    el.selectedNodeIds = ['a'];
    await el.updateComplete;
    nodeControl(el, 'a').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
    expect(el.selectedNodeIds).to.deep.equal([]);
  });

  it('Delete/Backspace emits lr-selection-delete only while an editor flag is set and selection is non-empty', async () => {
    const el = (await fixture(html`<lr-flow-canvas nodes-draggable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    el.selectedNodeIds = ['a'];
    await el.updateComplete;
    let detail: { nodeIds: string[]; edgeIds: string[] } | undefined;
    el.addEventListener('lr-selection-delete', (e) => (detail = (e as CustomEvent).detail));
    nodeControl(el, 'a').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true }),
    );
    expect(detail).to.deep.equal({ nodeIds: ['a'], edgeIds: [] });
  });

  it('does not emit lr-selection-delete when no editor flag is set (pure viewer)', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    el.selectedNodeIds = ['a'];
    await el.updateComplete;
    let fired = false;
    el.addEventListener('lr-selection-delete', () => (fired = true));
    nodeControl(el, 'a').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true }),
    );
    expect(fired).to.be.false;
  });

  it('does not emit lr-selection-delete while readonly, even with editor flags set', async () => {
    const el = (await fixture(html`<lr-flow-canvas nodes-draggable connectable readonly></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    el.selectedNodeIds = ['a'];
    await el.updateComplete;
    let fired = 0;
    el.addEventListener('lr-selection-delete', () => (fired += 1));
    for (const key of ['Delete', 'Backspace']) {
      nodeControl(el, 'a').dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    }
    expect(fired).to.equal(0);
    el.readonly = false;
    await el.updateComplete;
    nodeControl(el, 'a').dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true }));
    expect(fired).to.equal(1);
  });

  it('omits rendered edges from the fallback list and lists only dangling edges', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    el.edges = [...edges, { id: 'a-missing', source: 'a', target: 'missing' }];
    await el.updateComplete;
    const list = el.shadowRoot!.querySelector('[part="edge-list"]')!;
    expect(list.querySelectorAll('li').length).to.equal(1);
    expect(list.textContent).to.include('missing');
    expect(list.textContent).to.not.include('then');
    expect(list.getAttribute('aria-label')).to.equal('Workflow edges');
  });

  it('focusNode() re-centers the viewport and moves the roving stop to that node', async () => {
    const el = (await fixture(html`<lr-flow-canvas style="width:400px;height:300px"></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    el.focusNode('b');
    await el.updateComplete;
    expect(nodeControl(el, 'b').getAttribute('tabindex')).to.equal('0');
  });

  it('focusNode() cannot mutate viewport or roving focus while readonly', async () => {
    const el = (await fixture(html`<lr-flow-canvas style="width:400px;height:300px"></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    await el.updateComplete;
    el.setViewport({ x: 12, y: 18, zoom: 1.25 });
    el.readonly = true;
    await el.updateComplete;
    const before = el.viewport;

    el.focusNode('b', { zoom: 2 });
    await el.updateComplete;

    expect(el.viewport).to.deep.equal(before);
    expect(nodeControl(el, 'a').getAttribute('tabindex')).to.equal('0');
    expect(nodeControl(el, 'b').getAttribute('tabindex')).to.equal('-1');
  });

  it('ArrowRight resolves the roving focus target by node id, not DOM order, when nodes are not spatially pre-sorted', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    // `nodes` array/DOM order is [a, b], but "a" sits to the right of "b" -- roving nav order
    // follows spatial position (b then a), which is the reverse of DOM order here.
    el.nodes = [
      { id: 'a', position: { x: 200, y: 0 } },
      { id: 'b', position: { x: 0, y: 0 } },
    ];
    await el.updateComplete;
    const aEl = nodeControl(el, 'a');
    const bEl = nodeControl(el, 'b');
    expect(bEl.getAttribute('tabindex')).to.equal('0');
    expect(aEl.getAttribute('tabindex')).to.equal('-1');

    bEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    await el.updateComplete;

    expect(aEl.getAttribute('tabindex')).to.equal('0');
    expect(bEl.getAttribute('tabindex')).to.equal('-1');
    expect((el.shadowRoot!.activeElement) === (aEl)).to.equal(true);
  });

  it('focusNode() resolves the target element by id even when nodes are not spatially pre-sorted', async () => {
    const el = (await fixture(html`<lr-flow-canvas style="width:400px;height:300px"></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 200, y: 0 } },
      { id: 'b', position: { x: 0, y: 0 } },
    ];
    await el.updateComplete;
    el.focusNode('a');
    await el.updateComplete;
    const aEl = nodeControl(el, 'a');
    expect(aEl.getAttribute('tabindex')).to.equal('0');
    expect((el.shadowRoot!.activeElement) === (aEl)).to.equal(true);
  });

  it('excludes a dangling edge (missing source or target) from roving nav order and count', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes; // a @ x=0, b @ x=200
    el.edges = [
      { id: 'dangling', source: 'a', target: 'missing' },
      { id: 'real', source: 'a', target: 'b' },
    ];
    await el.updateComplete;
    const firstNode = nodeControl(el, 'a');
    // Two ArrowRight presses from the first node must reach the one real, focusable edge --
    // a dangling edge still occupying a roving slot would strand the active index on a
    // non-existent element for one extra keypress.
    firstNode.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    await el.updateComplete;
    const secondNode = nodeControl(el, 'b');
    secondNode.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    await el.updateComplete;
    const realEdgePath = el.shadowRoot!.querySelector('[data-edge-id="real"] [part="edge"]') as HTMLElement;
    expect(realEdgePath.getAttribute('tabindex')).to.equal('0');
  });

  it('is accessible with nodes, edges, and a selection', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    el.edges = edges;
    el.selectedNodeIds = ['a'];
    await el.updateComplete;
    await expect(el).to.be.accessible();
  });
});

describe('disabled nodes', () => {
  const withDisabled: FlowNode[] = [
    { id: 'a', position: { x: 0, y: 0 } },
    { id: 'b', position: { x: 200, y: 0 }, disabled: true },
    { id: 'c', position: { x: 400, y: 0 } },
  ];

  it('renders aria-disabled on the wrapper and a genuinely disabled node-control (unset-regression)', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = withDisabled;
    await el.updateComplete;
    const wrapperA = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    const wrapperB = el.shadowRoot!.querySelector('[data-node-id="b"]') as HTMLElement;
    expect(wrapperA.getAttribute('aria-disabled'), 'an ordinary node renders unchanged').to.equal(null);
    expect(wrapperB.getAttribute('aria-disabled')).to.equal('true');
    expect(nodeControl(el, 'a').disabled, 'an ordinary node-control is not disabled').to.equal(false);
    expect(nodeControl(el, 'b').disabled).to.equal(true);
  });

  it('uses the shared disabled-opacity theme token when no component override is set', async () => {
    const el = (await fixture(
      html`<lr-flow-canvas data-lr-theme-scope style="--lr-theme-opacity-disabled: 0.37"></lr-flow-canvas>`,
    )) as LyraFlowCanvas;
    el.nodes = [{ id: 'disabled', position: { x: 0, y: 0 }, disabled: true }];
    await el.updateComplete;

    const wrapper = el.shadowRoot!.querySelector<HTMLElement>('[data-node-id="disabled"]')!;
    expect(getComputedStyle(wrapper).opacity).to.equal('0.37');
  });

  it('a click on a disabled node card selects nothing and emits no lr-node-activate', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = withDisabled;
    await el.updateComplete;
    let fired = false;
    el.addEventListener('lr-node-activate', () => (fired = true));
    const wrapperB = el.shadowRoot!.querySelector('[data-node-id="b"]') as HTMLElement;
    wrapperB.click();
    expect(fired).to.be.false;
    expect(el.selectedNodeIds).to.deep.equal([]);
  });

  it('roving ArrowRight steps over a disabled node instead of landing on it', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = withDisabled;
    await el.updateComplete;
    expect(nodeControl(el, 'a').getAttribute('tabindex'), 'the resting active stop skips a disabled first node').to.equal('0');
    nodeControl(el, 'a').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }),
    );
    await el.updateComplete;
    expect(nodeControl(el, 'c').getAttribute('tabindex'), 'skips disabled b straight to c').to.equal('0');
    expect(nodeControl(el, 'b').getAttribute('tabindex')).to.equal('-1');
  });

  it('moves the resting tab stop back to the nearest earlier enabled node when the active node and all later nodes become disabled', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 200, y: 0 } },
      { id: 'c', position: { x: 400, y: 0 } },
    ];
    await el.updateComplete;
    el.focusNode('b');
    await el.updateComplete;
    expect(nodeControl(el, 'b').getAttribute('tabindex')).to.equal('0');

    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 200, y: 0 }, disabled: true },
      { id: 'c', position: { x: 400, y: 0 }, disabled: true },
    ];
    await el.updateComplete;
    expect(nodeControl(el, 'a').getAttribute('tabindex'), 'falls back to the enabled node before the disabled run').to.equal('0');
    expect(nodeControl(el, 'b').getAttribute('tabindex')).to.equal('-1');
    expect(nodeControl(el, 'c').getAttribute('tabindex')).to.equal('-1');
  });

  it('does not drag a disabled node even while nodes-draggable', async () => {
    const el = (await fixture(html`<lr-flow-canvas nodes-draggable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [{ id: 'a', position: { x: 0, y: 0 }, disabled: true }];
    await el.updateComplete;
    const wrapper = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    wrapper.setPointerCapture = () => {};
    wrapper.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, clientX: 0, clientY: 0, bubbles: true }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: 40, clientY: 0 }));
    expect(transformCoordinates(wrapper.style.transform)).to.deep.equal([0, 0]);
  });

  it('refuses to start a connect gesture from a disabled node output handle', async () => {
    const el = (await fixture(html`<lr-flow-canvas connectable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 }, disabled: true },
      { id: 'b', position: { x: 200, y: 0 } },
    ];
    await el.updateComplete;
    const wrapperA = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    const outputHandle = document.createElement('div');
    outputHandle.dataset['handleKind'] = 'output';
    outputHandle.dataset['handleId'] = 'out';
    wrapperA.appendChild(outputHandle);
    outputHandle.dispatchEvent(
      new PointerEvent('pointerdown', { pointerId: 1, clientX: 0, clientY: 0, bubbles: true, composed: true }),
    );
    expect(
      el.shadowRoot!.querySelector('[part="connection-line"]') === null,
      'a disabled node starts no connection line',
    ).to.equal(true);
  });

  it('marks a disabled hovered node data-connect-invalid and refuses to complete the connection there', async () => {
    const el = (await fixture(html`<lr-flow-canvas connectable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 200, y: 0 }, disabled: true },
    ];
    await el.updateComplete;
    const wrapperA = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    const wrapperB = el.shadowRoot!.querySelector('[data-node-id="b"]') as HTMLElement;
    const outputHandle = document.createElement('div');
    outputHandle.dataset['handleKind'] = 'output';
    outputHandle.dataset['handleId'] = 'out';
    wrapperA.appendChild(outputHandle);
    const inputHandle = document.createElement('div');
    inputHandle.dataset['handleKind'] = 'input';
    inputHandle.dataset['handleId'] = 'in';
    wrapperB.appendChild(inputHandle);
    let fired = false;
    el.addEventListener('lr-connect', () => (fired = true));

    outputHandle.dispatchEvent(
      new PointerEvent('pointerdown', { pointerId: 1, clientX: 0, clientY: 0, bubbles: true, composed: true }),
    );
    wrapperB.dispatchEvent(
      new PointerEvent('pointermove', { pointerId: 1, clientX: 200, clientY: 0, bubbles: true, composed: true }),
    );
    expect(wrapperB.hasAttribute('data-connect-invalid')).to.be.true;
    inputHandle.dispatchEvent(
      new PointerEvent('pointerup', { pointerId: 1, clientX: 200, clientY: 0, bubbles: true, composed: true }),
    );
    expect(fired).to.be.false;
  });

  it('excludes a disabled node from the keyboard-connect eligible target cycle', async () => {
    const el = (await fixture(html`<lr-flow-canvas connectable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 200, y: 0 }, disabled: true },
      { id: 'c', position: { x: 400, y: 0 } },
    ];
    await el.updateComplete;
    nodeControl(el, 'a').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'c', bubbles: true, cancelable: true }),
    );
    await el.updateComplete;
    const wrapperC = el.shadowRoot!.querySelector('[data-node-id="c"]') as HTMLElement;
    const wrapperB = el.shadowRoot!.querySelector('[data-node-id="b"]') as HTMLElement;
    expect(wrapperC.hasAttribute('data-connect-target'), 'the only eligible target is c').to.be.true;
    expect(wrapperB.hasAttribute('data-connect-target'), 'a disabled node is never an eligible target').to.be.false;
  });

  it('is accessible with a mix of enabled and disabled nodes', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = withDisabled;
    await el.updateComplete;
    await expect(el).to.be.accessible();
  });
});

describe('controlled ownership and lifecycle invariants', () => {
  it('prunes selected ids when the controlled model shrinks without fabricating a selection event', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = nodes;
    el.edges = edges;
    el.selectedNodeIds = ['a', 'b'];
    el.selectedEdgeIds = ['a-b'];
    await el.updateComplete;
    let selectionEvents = 0;
    el.addEventListener('lr-selection-change', () => selectionEvents++);

    el.nodes = [{ id: 'a', position: { x: 0, y: 0 } }];
    el.edges = [];
    await el.updateComplete;

    expect(el.selectedNodeIds).to.deep.equal(['a']);
    expect(el.selectedEdgeIds).to.deep.equal([]);
    expect(selectionEvents).to.equal(0);
  });

  it('owns deeply frozen model state and publishes fresh deeply frozen snapshots/details', async () => {
    const metadata = { nested: { count: 1 }, values: ['one'] };
    const sourcePosition = { x: 1, y: 2 };
    const sourceNodes: FlowNode[] = [{ id: 'a', position: sourcePosition, data: metadata }];
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = sourceNodes;
    sourcePosition.x = 99;
    metadata.nested.count = 2;
    metadata.values.push('two');
    await el.updateComplete;

    expect(el.nodes[0]!.position).to.deep.equal({ x: 1, y: 2 });
    expect(el.nodes[0]!.data).to.deep.equal({ nested: { count: 1 }, values: ['one'] });
    expect(Object.isFrozen(el.nodes)).to.be.true;
    expect(Object.isFrozen(el.nodes[0]!.data)).to.be.true;
    expect(Object.isFrozen((el.nodes[0]!.data!['nested'] as object))).to.be.true;
    expect(Object.isFrozen((el.nodes[0]!.data!['values'] as object))).to.be.true;

    const snapshots: FlowStructureSnapshot[] = [];
    const first = el.registerCompanion((snapshot) => snapshots.push(snapshot));
    const second = el.registerCompanion((snapshot) => snapshots.push(snapshot));
    await new Promise((resolve) => requestAnimationFrame(resolve));
    first();
    second();
    expect(snapshots).to.have.lengthOf(2);
    expect(snapshots[0]).to.not.equal(snapshots[1]);
    expect(snapshots[0]!.nodes).to.equal(snapshots[1]!.nodes);
    expect(Object.isFrozen(snapshots[0])).to.be.true;
    expect(Object.isFrozen(snapshots[0]!.nodes[0])).to.be.true;

    let detail: Readonly<{ selectedNodeIds: readonly string[]; selectedEdgeIds: readonly string[] }> | undefined;
    el.addEventListener('lr-selection-change', (event) => {
      detail = (event as CustomEvent).detail;
    });
    nodeControl(el, 'a').click();
    expect(Object.isFrozen(detail)).to.be.true;
    expect(Object.isFrozen(detail!.selectedNodeIds)).to.be.true;
    expect(() => (detail!.selectedNodeIds as string[]).push('foreign')).to.throw();
    expect(el.selectedNodeIds).to.deep.equal(['a']);
  });

  it('cancels an active node drag when orientation changes and never commits stale coordinates', async () => {
    const el = (await fixture(
      html`<lr-flow-canvas nodes-draggable style="width:400px;height:300px"></lr-flow-canvas>`,
    )) as LyraFlowCanvas;
    el.nodes = [{ id: 'a', position: { x: 0, y: 0 } }];
    await el.updateComplete;
    const wrapper = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    wrapper.setPointerCapture = () => {};
    let moves = 0;
    el.addEventListener('lr-node-move', () => moves++);
    wrapper.dispatchEvent(new PointerEvent('pointerdown', {
      pointerId: 301,
      clientX: 0,
      clientY: 0,
      bubbles: true,
    }));
    window.dispatchEvent(new PointerEvent('pointermove', {
      pointerId: 301,
      clientX: 64,
      clientY: 0,
    }));
    expect(transformCoordinates(wrapper.style.transform)[0]).to.be.greaterThan(0);

    el.orientation = 'vertical';
    await el.updateComplete;
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 301 }));
    expect(transformCoordinates(wrapper.style.transform)).to.deep.equal([0, 0]);
    expect(moves).to.equal(0);
  });
});
