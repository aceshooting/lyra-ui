import '../../../translations/ar/data.js';
import '../../../translations/ar/shared.js';
import { fixture, expect, html } from '@open-wc/testing';
import '../../lr-flow-canvas.js';
import '../../lr-empty.js';
import '../../lr-flow-controls.js';
import '../../lr-flow-minimap.js';
import type { LyraFlowCanvas } from '../../lr-flow-canvas.js';
import { FLOW_PALETTE_MIME_TYPE } from '../../lr-flow-canvas.js';
import { transformCoordinates, nodeControl, makeDropEvent } from '../../../../test/flow-canvas-fixtures.js';

describe('node drag', () => {
  it('pointer-drags a node (grid-snapped) and emits lr-node-move on release', async () => {
    const el = (await fixture(html`<lr-flow-canvas nodes-draggable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [{ id: 'a', position: { x: 0, y: 0 } }];
    await el.updateComplete;
    const wrapper = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    wrapper.setPointerCapture = () => {};
    wrapper.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, clientX: 0, clientY: 0, bubbles: true }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: 21, clientY: 5 }));
    let detail: { nodeId: string; position: { x: number; y: number }; previous: { x: number; y: number } } | undefined;
    el.addEventListener('lr-node-move', (e) => (detail = (e as CustomEvent).detail));
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, clientX: 21, clientY: 5 }));
    expect(detail).to.deep.equal({ nodeId: 'a', position: { x: 24, y: 8 }, previous: { x: 0, y: 0 } });
  });

  it('snaps the wrapper back to the data position when the host does not update nodes on release', async () => {
    const el = (await fixture(html`<lr-flow-canvas nodes-draggable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [{ id: 'a', position: { x: 0, y: 0 } }];
    await el.updateComplete;
    const wrapper = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    wrapper.setPointerCapture = () => {};
    wrapper.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, clientX: 0, clientY: 0, bubbles: true }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: 40, clientY: 0 }));
    expect(transformCoordinates(wrapper.style.transform)).to.deep.equal([40, 0]);
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, clientX: 40, clientY: 0 }));
    await el.updateComplete;
    expect(transformCoordinates(wrapper.style.transform)).to.deep.equal([0, 0]);
  });

  it('rolls back node and edge previews without emitting a move when the drag is canceled', async () => {
    for (const [index, endType] of (['pointercancel', 'lostpointercapture'] as const).entries()) {
      const el = (await fixture(html`<lr-flow-canvas nodes-draggable></lr-flow-canvas>`)) as LyraFlowCanvas;
      el.nodes = [
        { id: 'a', position: { x: 0, y: 0 } },
        { id: 'b', position: { x: 200, y: 0 } },
      ];
      el.edges = [{ id: 'a-b', source: 'a', target: 'b' }];
      await el.updateComplete;
      const wrapper = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
      const path = el.shadowRoot!.querySelector('[part="edge"]') as SVGPathElement;
      wrapper.setPointerCapture = () => {};
      const originalPath = path.getAttribute('d');
      let moves = 0;
      el.addEventListener('lr-node-move', () => moves++);
      const pointerId = 30 + index;

      wrapper.dispatchEvent(
        new PointerEvent('pointerdown', { pointerId, clientX: 0, clientY: 0, bubbles: true }),
      );
      window.dispatchEvent(new PointerEvent('pointermove', { pointerId, clientX: 40, clientY: 0 }));
      expect(transformCoordinates(wrapper.style.transform), endType).to.deep.equal([40, 0]);
      expect(path.getAttribute('d'), endType).to.not.equal(originalPath);

      window.dispatchEvent(new PointerEvent(endType, { pointerId }));
      await el.updateComplete;

      expect(moves, endType).to.equal(0);
      expect(transformCoordinates(wrapper.style.transform), endType).to.deep.equal([0, 0]);
      expect(path.getAttribute('d'), endType).to.equal(originalPath);
      window.dispatchEvent(new PointerEvent('pointermove', { pointerId, clientX: 80, clientY: 0 }));
      expect(transformCoordinates(wrapper.style.transform), endType).to.deep.equal([0, 0]);
    }
  });

  it('does not drag when nodes-draggable is unset', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [{ id: 'a', position: { x: 0, y: 0 } }];
    await el.updateComplete;
    const wrapper = el.shadowRoot!.querySelector('[part="node"]') as HTMLElement;
    wrapper.setPointerCapture = () => {};
    wrapper.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, clientX: 0, clientY: 0, bubbles: true }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: 40, clientY: 0 }));
    expect(transformCoordinates(wrapper.style.transform)).to.deep.equal([0, 0]);
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, clientX: 40, clientY: 0 }));
  });

  it('does not drag when readonly, even with nodes-draggable set', async () => {
    const el = (await fixture(html`<lr-flow-canvas nodes-draggable readonly></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [{ id: 'a', position: { x: 0, y: 0 } }];
    await el.updateComplete;
    const wrapper = el.shadowRoot!.querySelector('[part="node"]') as HTMLElement;
    wrapper.setPointerCapture = () => {};
    wrapper.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, clientX: 0, clientY: 0, bubbles: true }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: 40, clientY: 0 }));
    expect(transformCoordinates(wrapper.style.transform)).to.deep.equal([0, 0]);
  });

  it('a live readonly transition rolls back and retires an active node drag', async () => {
    const el = (await fixture(html`<lr-flow-canvas nodes-draggable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [{ id: 'a', position: { x: 0, y: 0 } }];
    await el.updateComplete;
    const wrapper = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    wrapper.setPointerCapture = () => {};
    let moves = 0;
    el.addEventListener('lr-node-move', () => moves++);
    wrapper.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 52, clientX: 0, clientY: 0, bubbles: true }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 52, clientX: 40, clientY: 0 }));
    expect(transformCoordinates(wrapper.style.transform)).to.deep.equal([40, 0]);

    el.readonly = true;
    await el.updateComplete;
    expect(transformCoordinates(wrapper.style.transform)).to.deep.equal([0, 0]);
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 52, clientX: 80, clientY: 0 }));
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 52, clientX: 80, clientY: 0 }));
    expect(transformCoordinates(wrapper.style.transform)).to.deep.equal([0, 0]);
    expect(moves).to.equal(0);
  });

  it('immediately retires an active node drag when made readonly before the next pointer event', async () => {
    const el = (await fixture(html`
      <lr-flow-canvas nodes-draggable></lr-flow-canvas>
    `)) as LyraFlowCanvas;
    el.nodes = [{ id: 'a', position: { x: 0, y: 0 } }];
    await el.updateComplete;
    const wrapper = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    wrapper.setPointerCapture = () => {};
    let moves = 0;
    el.addEventListener('lr-node-move', () => moves++);
    wrapper.dispatchEvent(new PointerEvent('pointerdown', {
      pointerId: 57, clientX: 0, clientY: 0, bubbles: true,
    }));

    el.readonly = true;
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 57, clientX: 40, clientY: 0 }));
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 57, clientX: 40, clientY: 0 }));

    expect(transformCoordinates(wrapper.style.transform)).to.deep.equal([0, 0]);
    expect(moves).to.equal(0);
    await el.updateComplete;
  });

  it('replacing the controlled node model rolls back and retires an active node drag', async () => {
    const el = (await fixture(html`<lr-flow-canvas nodes-draggable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [{ id: 'a', position: { x: 0, y: 0 } }];
    await el.updateComplete;
    const staleWrapper = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    staleWrapper.setPointerCapture = () => {};
    let moves = 0;
    el.addEventListener('lr-node-move', () => moves++);
    staleWrapper.dispatchEvent(new PointerEvent('pointerdown', {
      pointerId: 54, clientX: 0, clientY: 0, bubbles: true,
    }));
    window.dispatchEvent(new PointerEvent('pointermove', {
      pointerId: 54, clientX: 40, clientY: 0,
    }));
    expect(transformCoordinates(staleWrapper.style.transform)).to.deep.equal([40, 0]);

    el.nodes = [{ id: 'b', position: { x: 200, y: 0 } }];
    await el.updateComplete;
    expect(transformCoordinates(staleWrapper.style.transform)).to.deep.equal([0, 0]);
    window.dispatchEvent(new PointerEvent('pointermove', {
      pointerId: 54, clientX: 80, clientY: 0,
    }));
    window.dispatchEvent(new PointerEvent('pointerup', {
      pointerId: 54, clientX: 80, clientY: 0,
    }));
    expect(transformCoordinates(staleWrapper.style.transform)).to.deep.equal([0, 0]);
    expect(moves).to.equal(0);
  });

  it('Ctrl/Cmd+Arrow nudges the focused node by grid and emits lr-node-move', async () => {
    const el = (await fixture(html`<lr-flow-canvas nodes-draggable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [{ id: 'a', position: { x: 40, y: 40 } }];
    await el.updateComplete;
    const wrapper = nodeControl(el, 'a');
    let detail: { nodeId: string; position: { x: number; y: number }; previous: { x: number; y: number } } | undefined;
    el.addEventListener('lr-node-move', (e) => (detail = (e as CustomEvent).detail));
    wrapper.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', ctrlKey: true, bubbles: true, cancelable: true }),
    );
    // `LyraFlowCanvasEventMap` and the sibling pointer-drag test require `previous` on every
    // lr-node-move emission, and `nudgeNode()` deliberately computes and includes it.
    expect(detail).to.deep.equal({ nodeId: 'a', position: { x: 48, y: 40 }, previous: { x: 40, y: 40 } });
  });

  it('Ctrl/Cmd+Arrow nudges the focused node in the remaining three directions', async () => {
    const el = (await fixture(html`<lr-flow-canvas nodes-draggable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [{ id: 'a', position: { x: 40, y: 40 } }];
    await el.updateComplete;
    const wrapper = nodeControl(el, 'a');
    let detail: { nodeId: string; position: { x: number; y: number }; previous: { x: number; y: number } } | undefined;
    el.addEventListener('lr-node-move', (e) => (detail = (e as CustomEvent).detail));
    const fire = (key: string) =>
      wrapper.dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey: true, bubbles: true, cancelable: true }));
    // Each nudge is computed fresh from the unchanged `node.position` data (the component never
    // mutates `nodes` itself), so every direction below is relative to the same { x: 40, y: 40 }.
    fire('ArrowLeft');
    expect(detail).to.deep.equal({ nodeId: 'a', position: { x: 32, y: 40 }, previous: { x: 40, y: 40 } });
    fire('ArrowDown');
    expect(detail).to.deep.equal({ nodeId: 'a', position: { x: 40, y: 48 }, previous: { x: 40, y: 40 } });
    fire('ArrowUp');
    expect(detail).to.deep.equal({ nodeId: 'a', position: { x: 40, y: 32 }, previous: { x: 40, y: 40 } });
  });

  it('retains a controlled negative coordinate after a Ctrl/Cmd+Arrow nudge', async () => {
    const el = (await fixture(html`<lr-flow-canvas nodes-draggable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 40 } },
      { id: 'b', position: { x: 200, y: 40 } },
    ];
    el.addEventListener('lr-node-move', (event) => {
      const detail = (event as CustomEvent<{ nodeId: string; position: { x: number; y: number } }>).detail;
      el.nodes = el.nodes.map((node) =>
        node.id === detail.nodeId ? { ...node, position: detail.position } : node);
    });
    await el.updateComplete;

    nodeControl(el, 'a').dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'ArrowLeft',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      }),
    );
    await el.updateComplete;

    expect(el.nodes[0]!.position).to.deep.equal({ x: -8, y: 40 });
    const wrapper = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    expect(transformCoordinates(wrapper.style.transform)).to.deep.equal([-8, 40]);
  });

  it('rewrites an incident edge path live during a node drag without a Lit re-render', async () => {
    const el = (await fixture(html`<lr-flow-canvas nodes-draggable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 200, y: 0 } },
    ];
    el.edges = [{ id: 'a-b', source: 'a', target: 'b' }];
    await el.updateComplete;
    const pathEl = el.shadowRoot!.querySelector('[part="edge"]') as SVGPathElement;
    const before = pathEl.getAttribute('d');
    const wrapper = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    wrapper.setPointerCapture = () => {};
    wrapper.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, clientX: 0, clientY: 0, bubbles: true }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: 50, clientY: 0 }));
    expect(pathEl.getAttribute('d')).to.not.equal(before);
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, clientX: 50, clientY: 0 }));
  });

  it('also rewrites the edge-label position live during a node drag when the edge has a label', async () => {
    const el = (await fixture(html`<lr-flow-canvas nodes-draggable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 200, y: 0 } },
    ];
    el.edges = [{ id: 'a-b', source: 'a', target: 'b', label: 'then' }];
    await el.updateComplete;
    const labelEl = el.shadowRoot!.querySelector('[part="edge-label"]') as SVGTextElement;
    const beforeX = labelEl.getAttribute('x');
    const wrapper = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    wrapper.setPointerCapture = () => {};
    wrapper.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, clientX: 0, clientY: 0, bubbles: true }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: 50, clientY: 0 }));
    expect(labelEl.getAttribute('x')).to.not.equal(beforeX);
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, clientX: 50, clientY: 0 }));
  });

  it('counter-mirrors the live-dragged edge label under orientation="horizontal" + dir="rtl"', async () => {
    const container = (await fixture(html`
      <div dir="rtl"><lr-flow-canvas nodes-draggable></lr-flow-canvas></div>
    `)) as HTMLElement;
    const el = container.querySelector('lr-flow-canvas') as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 200, y: 0 } },
    ];
    el.edges = [{ id: 'a-b', source: 'a', target: 'b', label: 'then' }];
    await el.updateComplete;
    const labelEl = el.shadowRoot!.querySelector('[part="edge-label"]') as SVGTextElement;
    // The static (non-drag) render already counter-mirrors RTL labels; the drag-time imperative
    // rewrite in updateIncidentEdges() must keep doing so with the live dragged coordinates.
    const beforeTransform = labelEl.getAttribute('transform');
    expect(beforeTransform).to.include('scale(-1 1)');
    const wrapper = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    wrapper.setPointerCapture = () => {};
    wrapper.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, clientX: 0, clientY: 0, bubbles: true }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: 50, clientY: 0 }));
    expect(labelEl.getAttribute('transform')).to.include('scale(-1 1)');
    expect(labelEl.getAttribute('transform')).to.not.equal(beforeTransform);
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, clientX: 50, clientY: 0 }));
  });
});

function makeHandle(kind: 'input' | 'output', id: string): HTMLElement {
  const el = document.createElement('div');
  el.dataset['handleKind'] = kind;
  el.dataset['handleId'] = id;
  return el;
}

describe('connect gesture', () => {
  it('rejects drops on a different canvas even when node IDs overlap', async () => {
    const nodes = [{ id: 'a', position: { x: 0, y: 0 } }, { id: 'b', position: { x: 200, y: 0 } }];
    const canvas = await fixture<LyraFlowCanvas>(html`<lr-flow-canvas connectable .nodes=${nodes}></lr-flow-canvas>`);
    const other = await fixture<LyraFlowCanvas>(html`<lr-flow-canvas .nodes=${nodes}></lr-flow-canvas>`);
    const output = makeHandle('output', 'out');
    canvas.shadowRoot!.querySelector('[data-node-id="a"]')!.append(output);
    const targets: string[] = [];
    canvas.addEventListener('lr-connect', event => targets.push(event.detail.target));
    for (const destination of [other, canvas]) {
      const init = { pointerId: 1, bubbles: true, composed: true };
      output.dispatchEvent(new PointerEvent('pointerdown', init));
      destination.shadowRoot!.querySelector('[data-node-id="b"]')!.dispatchEvent(new PointerEvent('pointerup', init));
      await canvas.updateComplete;
    }
    expect(targets).to.deep.equal(['b']);
  });

  it('rechecks both endpoints against a model assigned just before release', async () => {
    const nodes = [{ id: 'a', position: { x: 0, y: 0 } }, { id: 'b', position: { x: 200, y: 0 } }];
    for (const remaining of nodes) {
      const canvas = await fixture<LyraFlowCanvas>(html`<lr-flow-canvas connectable .nodes=${nodes}></lr-flow-canvas>`);
      const output = makeHandle('output', 'out');
      canvas.shadowRoot!.querySelector('[data-node-id="a"]')!.append(output);
      let links = 0;
      canvas.addEventListener('lr-connect', () => links++);
      const init = { pointerId: 1, bubbles: true, composed: true };
      output.dispatchEvent(new PointerEvent('pointerdown', init));
      canvas.nodes = [remaining];
      canvas.shadowRoot!.querySelector('[data-node-id="b"]')!.dispatchEvent(new PointerEvent('pointerup', init));
      expect(links).to.equal(0);
    }
  });

  it('pointer-drags from an output handle to an input handle and emits lr-connect', async () => {
    const el = (await fixture(html`<lr-flow-canvas connectable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 200, y: 0 } },
    ];
    await el.updateComplete;
    const wrapperA = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    const wrapperB = el.shadowRoot!.querySelector('[data-node-id="b"]') as HTMLElement;
    const outputHandle = makeHandle('output', 'out');
    wrapperA.appendChild(outputHandle);
    const inputHandle = makeHandle('input', 'in');
    wrapperB.appendChild(inputHandle);

    let detail: { source: string; target: string; sourceHandle: string; targetHandle: string } | undefined;
    el.addEventListener('lr-connect', (e) => (detail = (e as CustomEvent).detail));

    outputHandle.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, clientX: 0, clientY: 0, bubbles: true, composed: true }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: 150, clientY: 0 }));
    inputHandle.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, clientX: 200, clientY: 0, bubbles: true, composed: true }));

    expect(detail).to.deep.equal({ source: 'a', target: 'b', sourceHandle: 'out', targetHandle: 'in' });
  });

  it('marks the hovered card data-connect-invalid when it is the source node itself, and emits nothing on release there', async () => {
    const el = (await fixture(html`<lr-flow-canvas connectable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [{ id: 'a', position: { x: 0, y: 0 } }];
    await el.updateComplete;
    const wrapperA = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    const outputHandle = makeHandle('output', 'out');
    wrapperA.appendChild(outputHandle);
    let fired = false;
    el.addEventListener('lr-connect', () => (fired = true));
    outputHandle.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, clientX: 0, clientY: 0, bubbles: true, composed: true }));
    outputHandle.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: 2, clientY: 0, bubbles: true, composed: true }));
    expect(wrapperA.hasAttribute('data-connect-invalid')).to.be.true;
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, clientX: 2, clientY: 0 }));
    expect(fired).to.be.false;
  });

  it('does not start a connect gesture when connectable is unset or the canvas is readonly', async () => {
    const el = (await fixture(html`<lr-flow-canvas></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [{ id: 'a', position: { x: 0, y: 0 } }];
    await el.updateComplete;
    const wrapperA = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    const outputHandle = makeHandle('output', 'out');
    wrapperA.appendChild(outputHandle);
    outputHandle.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, clientX: 0, clientY: 0, bubbles: true, composed: true }));
    expect((el.shadowRoot!.querySelector('[part="connection-line"]')) == null).to.be.true;
  });

  it('a live readonly transition retires an active pointer connect without committing', async () => {
    const el = (await fixture(html`<lr-flow-canvas connectable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 200, y: 0 } },
    ];
    await el.updateComplete;
    const wrapperA = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    const wrapperB = el.shadowRoot!.querySelector('[data-node-id="b"]') as HTMLElement;
    const outputHandle = makeHandle('output', 'out');
    const inputHandle = makeHandle('input', 'in');
    wrapperA.append(outputHandle);
    wrapperB.append(inputHandle);
    let connects = 0;
    el.addEventListener('lr-connect', () => connects++);
    outputHandle.dispatchEvent(new PointerEvent('pointerdown', {
      pointerId: 53, clientX: 0, clientY: 0, bubbles: true, composed: true,
    }));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="connection-line"]').length).to.equal(1);

    el.readonly = true;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="connection-line"]').length).to.equal(0);
    inputHandle.dispatchEvent(new PointerEvent('pointerup', {
      pointerId: 53, clientX: 200, clientY: 0, bubbles: true, composed: true,
    }));
    expect(connects).to.equal(0);
  });

  it('immediately retires an active pointer connect when made readonly before the next pointer event', async () => {
    const el = (await fixture(html`
      <lr-flow-canvas connectable></lr-flow-canvas>
    `)) as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 200, y: 0 } },
    ];
    await el.updateComplete;
    const wrapperA = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    const outputHandle = makeHandle('output', 'out');
    wrapperA.append(outputHandle);
    let connects = 0;
    el.addEventListener('lr-connect', () => connects++);
    outputHandle.dispatchEvent(new PointerEvent('pointerdown', {
      pointerId: 58, clientX: 0, clientY: 0, bubbles: true, composed: true,
    }));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="connection-line"]').length).to.equal(1);

    el.readonly = true;
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 58, clientX: 100, clientY: 0 }));
    await el.updateComplete;

    expect(el.shadowRoot!.querySelectorAll('[part="connection-line"]').length).to.equal(0);
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 58, clientX: 200, clientY: 0 }));
    expect(connects).to.equal(0);
  });

  it('cancels rather than commits when readonly flips true in the same tick as the release pointerup, before willUpdate can retire the gesture', async () => {
    const el = (await fixture(html`
      <lr-flow-canvas connectable></lr-flow-canvas>
    `)) as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 200, y: 0 } },
    ];
    await el.updateComplete;
    const wrapperA = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    const outputHandle = makeHandle('output', 'out');
    wrapperA.append(outputHandle);
    let connects = 0;
    el.addEventListener('lr-connect', () => connects++);
    outputHandle.dispatchEvent(new PointerEvent('pointerdown', {
      pointerId: 61, clientX: 0, clientY: 0, bubbles: true, composed: true,
    }));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="connection-line"]').length).to.equal(1);

    // Property setters schedule an async Lit update; willUpdate (which would otherwise retire the
    // gesture) has not run yet, so connectState is still populated when this pointerup arrives.
    el.readonly = true;
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 61, clientX: 200, clientY: 0 }));
    expect(connects).to.equal(0);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="connection-line"]').length).to.equal(0);
  });

  it('cancels rather than commits when connectable flips false in the same tick as the release pointerup', async () => {
    const el = (await fixture(html`<lr-flow-canvas connectable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 200, y: 0 } },
    ];
    await el.updateComplete;
    const wrapperA = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    const outputHandle = makeHandle('output', 'out');
    wrapperA.append(outputHandle);
    let connects = 0;
    el.addEventListener('lr-connect', () => connects++);
    outputHandle.dispatchEvent(new PointerEvent('pointerdown', {
      pointerId: 62, clientX: 0, clientY: 0, bubbles: true, composed: true,
    }));
    await el.updateComplete;

    el.connectable = false;
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 62, clientX: 200, clientY: 0 }));
    expect(connects).to.equal(0);
  });

  it('replacing the controlled node model retires an active pointer connect', async () => {
    const el = (await fixture(html`<lr-flow-canvas connectable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 200, y: 0 } },
    ];
    await el.updateComplete;
    const sourceWrapper = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    const outputHandle = makeHandle('output', 'out');
    sourceWrapper.append(outputHandle);
    let connects = 0;
    el.addEventListener('lr-connect', () => connects++);
    outputHandle.dispatchEvent(new PointerEvent('pointerdown', {
      pointerId: 55, clientX: 0, clientY: 0, bubbles: true, composed: true,
    }));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="connection-line"]').length).to.equal(1);

    el.nodes = [{ id: 'b', position: { x: 200, y: 0 } }];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="connection-line"]').length).to.equal(0);
    const targetWrapper = el.shadowRoot!.querySelector('[data-node-id="b"]') as HTMLElement;
    const inputHandle = makeHandle('input', 'in');
    targetWrapper.append(inputHandle);
    inputHandle.dispatchEvent(new PointerEvent('pointerup', {
      pointerId: 55, clientX: 200, clientY: 0, bubbles: true, composed: true,
    }));
    expect(connects).to.equal(0);
  });

  it('keyboard: "c" on a focused node starts connect mode, arrows cycle targets, Enter commits', async () => {
    const el = (await fixture(html`<lr-flow-canvas connectable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 200, y: 0 } },
    ];
    await el.updateComplete;
    const controlA = nodeControl(el, 'a');
    let detail: { source: string; target: string; sourceHandle: string; targetHandle: string } | undefined;
    el.addEventListener('lr-connect', (e) => (detail = (e as CustomEvent).detail));
    controlA.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true, cancelable: true }));
    controlA.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    // `commitKeyboardConnect()`, the `LyraFlowCanvasEventMap` type
    // (`'lr-connect': CustomEvent<{ source; target; sourceHandle; targetHandle }>`), the
    // class JSDoc (`@event lr-connect - detail: { source, target, sourceHandle, targetHandle }`),
    // and the pointer-gesture connect test just above all agree the emitted detail always carries
    // `sourceHandle`/`targetHandle`, so the keyboard gesture asserts the complete event contract.
    expect(detail).to.deep.equal({ source: 'a', target: 'b', sourceHandle: 'out', targetHandle: 'in' });
  });

  it('keyboard: arrow keys cycle the connect target forward and backward while connect mode is active', async () => {
    const el = (await fixture(html`<lr-flow-canvas connectable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 200, y: 0 } },
      { id: 'c', position: { x: 400, y: 0 } },
    ];
    await el.updateComplete;
    const wrapperB = el.shadowRoot!.querySelector('[data-node-id="b"]') as HTMLElement;
    const wrapperC = el.shadowRoot!.querySelector('[data-node-id="c"]') as HTMLElement;
    const controlA = nodeControl(el, 'a');

    controlA.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true, cancelable: true }));
    await el.updateComplete;
    expect(wrapperB.hasAttribute('data-connect-target')).to.be.true;

    controlA.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    await el.updateComplete;
    expect(wrapperC.hasAttribute('data-connect-target')).to.be.true;
    expect(wrapperB.hasAttribute('data-connect-target')).to.be.false;

    controlA.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
    await el.updateComplete;
    expect(wrapperB.hasAttribute('data-connect-target')).to.be.true;

    // An unrelated key while connect mode is active falls through every case and is swallowed
    // rather than leaking to node activation/roving-nav handling below.
    controlA.dispatchEvent(new KeyboardEvent('keydown', { key: 'x', bubbles: true, cancelable: true }));
    await el.updateComplete;
    expect(wrapperB.hasAttribute('data-connect-target')).to.be.true;

    let detail: { source: string; target: string; sourceHandle: string; targetHandle: string } | undefined;
    el.addEventListener('lr-connect', (e) => (detail = (e as CustomEvent).detail));
    controlA.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(detail).to.deep.equal({ source: 'a', target: 'b', sourceHandle: 'out', targetHandle: 'in' });
  });

  it('mirrors keyboard connection cycling under inherited RTL and safely retires stale targets', async () => {
    const wrapper = (await fixture(html`
      <div dir="rtl"><lr-flow-canvas connectable></lr-flow-canvas></div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-flow-canvas') as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 200, y: 0 } },
      { id: 'c', position: { x: 400, y: 0 } },
    ];
    await el.updateComplete;
    const controlA = nodeControl(el, 'a');
    const wrapperB = () => el.shadowRoot!.querySelector<HTMLElement>('[data-node-id="b"]');
    const wrapperC = () => el.shadowRoot!.querySelector<HTMLElement>('[data-node-id="c"]');

    const start = new KeyboardEvent('keydown', { key: 'c', bubbles: true, cancelable: true });
    controlA.dispatchEvent(start);
    await el.updateComplete;
    expect(start.defaultPrevented).to.be.true;
    expect(Boolean(wrapperB()?.hasAttribute('data-connect-target'))).to.be.true;

    const forward = new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true });
    controlA.dispatchEvent(forward);
    await el.updateComplete;
    expect(forward.defaultPrevented).to.be.true;
    expect(Boolean(wrapperC()?.hasAttribute('data-connect-target'))).to.be.true;
    expect(Boolean(wrapperB()?.hasAttribute('data-connect-target'))).to.be.false;

    const backward = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true });
    controlA.dispatchEvent(backward);
    await el.updateComplete;
    expect(backward.defaultPrevented).to.be.true;
    expect(Boolean(wrapperB()?.hasAttribute('data-connect-target'))).to.be.true;

    // A controlled edges update can make every target unavailable while the source remains in
    // keyboard connect mode. The next mirrored arrow and Enter must stay harmless instead of
    // retaining or emitting a stale target.
    el.edges = [
      { id: 'a-b', source: 'a', target: 'b' },
      { id: 'a-c', source: 'a', target: 'c' },
    ];
    await el.updateComplete;
    const staleCycle = new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true });
    controlA.dispatchEvent(staleCycle);
    await el.updateComplete;
    expect(staleCycle.defaultPrevented).to.be.true;
    expect(el.shadowRoot!.querySelectorAll('[data-connect-target]').length).to.equal(0);

    let connects = 0;
    el.addEventListener('lr-connect', () => connects++);
    const commit = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    controlA.dispatchEvent(commit);
    expect(commit.defaultPrevented).to.be.true;
    expect(connects).to.equal(0);
  });

  it('announces keyboard connection targets and commits with accessible node labels', async () => {
    const el = (await fixture(html`
      <lr-flow-canvas
        connectable
        .strings=${{
          flowConnectTarget: 'TARGET {source} -> {target} ({index}/{total})',
          flowConnectCommitted: 'DONE {source} -> {target}',
        }}
      ></lr-flow-canvas>
    `)) as LyraFlowCanvas;
    el.nodes = [
      { id: 'opaque-a', accessibleLabel: 'Readable source', position: { x: 0, y: 0 } },
      { id: 'opaque-b', accessibleLabel: 'Readable target', position: { x: 200, y: 0 } },
    ];
    await el.updateComplete;
    (el as unknown as { announcer: { throttleMs: number } }).announcer.throttleMs = 0;
    const control = el.shadowRoot!.querySelector('[data-node-id="opaque-a"] [part="node-control"]') as HTMLElement;
    control.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true, cancelable: true }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="live-region"]')!.textContent!.trim()).to.equal(
      'TARGET Readable source -> Readable target (1/1)',
    );

    control.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="live-region"]')!.textContent!.trim()).to.equal(
      'DONE Readable source -> Readable target',
    );
  });

  it('does not enter connect mode via keyboard when there are no eligible targets', async () => {
    const el = (await fixture(html`<lr-flow-canvas connectable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [{ id: 'a', position: { x: 0, y: 0 } }];
    await el.updateComplete;
    const wrapperA = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    const controlA = nodeControl(el, 'a');
    controlA.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true, cancelable: true }));
    await el.updateComplete;
    expect(wrapperA.hasAttribute('data-connect-target')).to.be.false;
    let fired = false;
    el.addEventListener('lr-connect', () => (fired = true));
    controlA.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(fired).to.be.false;
  });

  it('does not emit lr-connect on commit when the cycled target disappears from nodes first', async () => {
    const el = (await fixture(html`<lr-flow-canvas connectable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 200, y: 0 } },
    ];
    await el.updateComplete;
    const controlA = nodeControl(el, 'a');
    controlA.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true, cancelable: true }));
    await el.updateComplete;
    // 'b' was the only eligible target when connect mode started; removing it from `nodes` (a
    // controlled component never resets keyboard-connect state on its own here) leaves the commit
    // with no resolvable target at all.
    el.nodes = [{ id: 'a', position: { x: 0, y: 0 } }];
    await el.updateComplete;
    let fired = false;
    el.addEventListener('lr-connect', () => (fired = true));
    controlA.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(fired).to.be.false;
  });

  it('clears keyboard-connect source and target state when the node model refreshes', async () => {
    const el = (await fixture(html`<lr-flow-canvas connectable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 200, y: 0 } },
    ];
    await el.updateComplete;
    nodeControl(el, 'a').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'c', bubbles: true, cancelable: true }),
    );
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[data-connect-target]').length).to.equal(1);

    el.nodes = [
      { id: 'b', position: { x: 200, y: 0 } },
      { id: 'c', position: { x: 400, y: 0 } },
    ];
    await el.updateComplete;

    expect(el.shadowRoot!.querySelectorAll('[data-connect-target]').length).to.equal(0);
    let connects = 0;
    el.addEventListener('lr-connect', () => connects++);
    nodeControl(el, 'b').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    );
    expect(connects).to.equal(0);
  });

  it('clears keyboard-connect state across disconnect and reconnect', async () => {
    const el = (await fixture(html`<lr-flow-canvas connectable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 200, y: 0 } },
    ];
    await el.updateComplete;
    nodeControl(el, 'a').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'c', bubbles: true, cancelable: true }),
    );
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[data-connect-target]').length).to.equal(1);

    const parent = el.parentElement!;
    el.remove();
    parent.append(el);
    await el.updateComplete;

    expect(el.shadowRoot!.querySelectorAll('[data-connect-target]').length).to.equal(0);
  });

  it('falls back to out/in handle ids when the source/target node has an empty handle array', async () => {
    const el = (await fixture(html`<lr-flow-canvas connectable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 }, outputs: [] },
      { id: 'b', position: { x: 200, y: 0 }, inputs: [] },
    ];
    await el.updateComplete;
    const wrapperA = nodeControl(el, 'a');
    let detail: { source: string; target: string; sourceHandle: string; targetHandle: string } | undefined;
    el.addEventListener('lr-connect', (e) => (detail = (e as CustomEvent).detail));
    wrapperA.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true, cancelable: true }));
    wrapperA.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(detail).to.deep.equal({ source: 'a', target: 'b', sourceHandle: 'out', targetHandle: 'in' });
  });

  it('marks an already-connected hovered node invalid, and clears the marker when hovering a different node', async () => {
    const el = (await fixture(html`<lr-flow-canvas connectable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 200, y: 0 } },
      { id: 'c', position: { x: 400, y: 0 } },
    ];
    // a->b already exists, so hovering b during a new gesture from a must be marked invalid --
    // not because b is the source (it isn't), but because the edge would be a duplicate.
    el.edges = [{ id: 'a-b', source: 'a', target: 'b' }];
    await el.updateComplete;
    const wrapperA = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    const wrapperB = el.shadowRoot!.querySelector('[data-node-id="b"]') as HTMLElement;
    const wrapperC = el.shadowRoot!.querySelector('[data-node-id="c"]') as HTMLElement;
    const outputHandle = makeHandle('output', 'out');
    wrapperA.appendChild(outputHandle);

    outputHandle.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, clientX: 0, clientY: 0, bubbles: true, composed: true }));
    wrapperB.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: 200, clientY: 0, bubbles: true, composed: true }));
    expect(wrapperB.hasAttribute('data-connect-invalid')).to.be.true;

    wrapperC.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: 400, clientY: 0, bubbles: true, composed: true }));
    expect(wrapperB.hasAttribute('data-connect-invalid')).to.be.false;
    expect(wrapperC.hasAttribute('data-connect-invalid')).to.be.false;

    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, clientX: 400, clientY: 0 }));
  });

  it('pointercancel ends the connect gesture without committing', async () => {
    const el = (await fixture(html`<lr-flow-canvas connectable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 200, y: 0 } },
    ];
    await el.updateComplete;
    const wrapperA = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    const wrapperB = el.shadowRoot!.querySelector('[data-node-id="b"]') as HTMLElement;
    const outputHandle = makeHandle('output', 'out');
    wrapperA.appendChild(outputHandle);
    const inputHandle = makeHandle('input', 'in');
    wrapperB.appendChild(inputHandle);
    let fired = false;
    el.addEventListener('lr-connect', () => (fired = true));

    outputHandle.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, clientX: 0, clientY: 0, bubbles: true, composed: true }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: 150, clientY: 0 }));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="connection-line"]')).to.exist;

    // A touch scroll takeover / the browser reclaiming the pointer fires pointercancel, never
    // pointerup: the ghost connection line must go away and the gesture must not stay armed.
    window.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 1 }));
    await el.updateComplete;
    expect((el.shadowRoot!.querySelector('[part="connection-line"]')) == null).to.be.true;

    // A later unrelated pointerup over a valid input handle must not commit against stale state.
    inputHandle.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, clientX: 200, clientY: 0, bubbles: true, composed: true }));
    expect(fired).to.be.false;
  });

  it('retints the in-progress connection line from --lr-flow-canvas-connection-line-color', async () => {
    const el = (await fixture(
      html`<lr-flow-canvas
        connectable
        style="--lr-flow-canvas-connection-line-color: rgb(9, 8, 7);"
      ></lr-flow-canvas>`,
    )) as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 200, y: 0 } },
    ];
    await el.updateComplete;
    const wrapperA = el.shadowRoot!.querySelector('[data-node-id="a"]') as HTMLElement;
    const outputHandle = makeHandle('output', 'out');
    wrapperA.appendChild(outputHandle);

    outputHandle.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, clientX: 0, clientY: 0, bubbles: true, composed: true }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: 150, clientY: 0 }));
    await el.updateComplete;
    const line = el.shadowRoot!.querySelector('[part="connection-line"]') as SVGPathElement;
    expect(getComputedStyle(line).stroke).to.equal('rgb(9, 8, 7)');

    window.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 1 }));
  });

  it('keyboard: Escape cancels connect mode without emitting', async () => {
    const el = (await fixture(html`<lr-flow-canvas connectable></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 200, y: 0 } },
    ];
    await el.updateComplete;
    const controlA = nodeControl(el, 'a');
    let fired = false;
    el.addEventListener('lr-connect', () => (fired = true));
    controlA.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true, cancelable: true }));
    controlA.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    controlA.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(fired).to.be.false;
  });
});

function makeRawDropEvent(raw: string): DragEvent {
  const dataTransfer = new DataTransfer();
  dataTransfer.setData(FLOW_PALETTE_MIME_TYPE, raw);
  return new DragEvent('drop', {
    bubbles: true,
    cancelable: true,
    clientX: 10,
    clientY: 10,
    dataTransfer,
  });
}

describe('droppable', () => {
  it('accepts the first FLOW_PALETTE_MIME_TYPE drop on an empty canvas and emits lr-node-add with a grid-snapped position', async () => {
    const el = (await fixture(
      html`<lr-flow-canvas droppable style="width:400px;height:300px"></lr-flow-canvas>`,
    )) as LyraFlowCanvas;
    const viewportEl = el.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]');
    expect(viewportEl?.getAttribute('part')).to.equal('viewport');
    const empty = el.shadowRoot!.querySelector<HTMLElement>('[part="empty"]');
    expect(empty?.getAttribute('part')).to.equal('empty');
    const rect = viewportEl!.getBoundingClientRect();
    let detail: { type: string; position: { x: number; y: number } } | undefined;
    el.addEventListener('lr-node-add', (e) => (detail = (e as CustomEvent).detail));
    empty!.dispatchEvent(makeDropEvent('http-request', rect.left + 21, rect.top + 5));
    expect(detail?.type).to.equal('http-request');
    expect(detail!.position.x % el.grid).to.equal(0);
    expect(detail!.position.y % el.grid).to.equal(0);
  });

  it('ignores a drop when droppable is unset or the canvas is readonly', async () => {
    const el = (await fixture(html`<lr-flow-canvas style="width:400px;height:300px"></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [{ id: 'seed', position: { x: 0, y: 0 } }];
    await el.updateComplete;
    const viewportEl = el.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement;
    let fired = false;
    el.addEventListener('lr-node-add', () => (fired = true));
    viewportEl.dispatchEvent(makeDropEvent('http-request', 10, 10));
    expect(fired).to.be.false;
  });

  it('ignores a drop whose payload is not valid JSON', async () => {
    const el = (await fixture(html`<lr-flow-canvas droppable style="width:400px;height:300px"></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [{ id: 'seed', position: { x: 0, y: 0 } }];
    await el.updateComplete;
    const viewportEl = el.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement;
    const dataTransfer = new DataTransfer();
    dataTransfer.setData(FLOW_PALETTE_MIME_TYPE, '{not valid json');
    let fired = false;
    el.addEventListener('lr-node-add', () => (fired = true));
    viewportEl.dispatchEvent(
      new DragEvent('drop', { bubbles: true, cancelable: true, clientX: 10, clientY: 10, dataTransfer }),
    );
    expect(fired).to.be.false;
  });

  it('rejects null/nonrecord/bad-type and oversized external payloads before emitting', async () => {
    const el = (await fixture(
      html`<lr-flow-canvas droppable style="width:400px;height:300px"></lr-flow-canvas>`,
    )) as LyraFlowCanvas;
    el.nodes = [{ id: 'seed', position: { x: 0, y: 0 } }];
    await el.updateComplete;
    const viewport = el.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement;
    const details: unknown[] = [];
    el.addEventListener('lr-node-add', (event) => details.push((event as CustomEvent).detail));

    for (const raw of [
      'null',
      '[]',
      '{"type":{"nested":true}}',
      '{"type":""}',
      `{"type":"${'x'.repeat(129)}"}`,
      `{"type":"${'é'.repeat(2050)}"}`,
      `{"type":"ok","padding":"${'x'.repeat(4096)}"}`,
    ]) {
      viewport.dispatchEvent(makeRawDropEvent(raw));
    }
    expect(details).to.deep.equal([]);

    viewport.dispatchEvent(makeRawDropEvent('{"type":"  http-request  "}'));
    expect(details).to.have.lengthOf(1);
    expect((details[0] as { type: string }).type).to.equal('http-request');
    expect(Object.isFrozen(details[0])).to.be.true;
    expect(Object.isFrozen((details[0] as { position: object }).position)).to.be.true;
  });

  it('marks data-drop-active on dragover with the recognized MIME type and clears it on dragleave/drop', async () => {
    const el = (await fixture(html`<lr-flow-canvas droppable style="width:400px;height:300px"></lr-flow-canvas>`)) as LyraFlowCanvas;
    el.nodes = [{ id: 'seed', position: { x: 0, y: 0 } }];
    await el.updateComplete;
    const viewportEl = el.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement;
    const dataTransfer = new DataTransfer();
    dataTransfer.setData(FLOW_PALETTE_MIME_TYPE, JSON.stringify({ type: 'x' }));
    viewportEl.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer }));
    expect(viewportEl.hasAttribute('data-drop-active')).to.be.true;
    viewportEl.dispatchEvent(new DragEvent('dragleave', { bubbles: true, cancelable: true, dataTransfer }));
    expect(viewportEl.hasAttribute('data-drop-active')).to.be.false;
  });
});
