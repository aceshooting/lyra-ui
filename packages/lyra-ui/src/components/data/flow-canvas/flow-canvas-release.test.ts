import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-flow-canvas.js';
import type { LyraFlowCanvas } from '../../lr-flow-canvas.js';

const send = (target: EventTarget, type: string, clientX: number, buttons: number): void => {
  target.dispatchEvent(new PointerEvent(type, {
    pointerId: 72, pointerType: 'mouse', isPrimary: true, button: 0, buttons, clientX, clientY: 5,
    bubbles: true, composed: true, cancelable: true,
  }));
};

for (const release of ['a release its content stops', 'a move with no button down']) {
  it(`ends a node press on ${release}`, async () => {
    const el = await fixture<LyraFlowCanvas>(html`<lr-flow-canvas nodes-draggable style="width:600px;height:300px"
      .nodes=${[{ id: 'a', position: { x: 0, y: 0 }, data: { label: 'Fetch' } }]}></lr-flow-canvas>`);
    const node = el.shadowRoot!.querySelector<HTMLElement>('[part="node"][data-node-id="a"]')!;
    let moves = 0;
    el.addEventListener('lr-node-move', () => { moves += 1; });
    const before = node.style.transform;
    node.addEventListener('pointerup', (event) => event.stopPropagation());
    send(node, 'pointerdown', 10, 1);
    if (release.startsWith('a release')) {
      send(node, 'pointerup', 10, 0);
      send(window, 'pointermove', 200, 1);
    } else {
      send(window, 'pointermove', 200, 0);
    }
    expect(node.style.transform).to.equal(before);
    send(window, 'pointerup', 200, 0);
    expect(moves).to.equal(0);
  });
}

it('ends a pan on a move with no button down and goes back to its start', async () => {
  const el = await fixture<LyraFlowCanvas>(html`<lr-flow-canvas style="width:600px;height:300px"
    .nodes=${[{ id: 'a', position: { x: 0, y: 0 }, data: { label: 'Fetch' } }]}></lr-flow-canvas>`);
  const surface = el.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!;
  const before = { ...el.viewport };
  send(el.shadowRoot!.querySelector('[part="background"]')!, 'pointerdown', 10, 1);
  send(window, 'pointermove', 60, 1);
  expect(surface.hasAttribute('data-panning')).to.equal(true);
  expect(el.viewport.x).not.to.equal(before.x);
  send(window, 'pointermove', 200, 0);
  expect(surface.hasAttribute('data-panning')).to.equal(false);
  send(window, 'pointermove', 300, 0);
  expect(el.viewport).to.deep.equal(before);
});

for (const draggable of [true, false]) {
  it(`leaves a drag to content that stops its own pointer moves, nodes-draggable ${draggable}`, async () => {
    const el = await fixture<LyraFlowCanvas>(html`<lr-flow-canvas ?nodes-draggable=${draggable} style="width:600px;height:300px"
      .nodes=${[{ id: 'a', position: { x: 0, y: 0 }, data: { label: 'Fetch' } }]}>
      <div slot="node-a" style="inline-size:160px;block-size:80px">Scrubber</div></lr-flow-canvas>`);
    const content = el.querySelector<HTMLElement>('div')!;
    const node = el.shadowRoot!.querySelector<HTMLElement>('[part="node"][data-node-id="a"]')!;
    let handled = 0;
    let moves = 0;
    el.addEventListener('lr-node-move', () => { moves += 1; });
    content.addEventListener('pointermove', (event) => { handled += event.buttons; event.stopPropagation(); });
    const position = node.style.transform;
    try {
      await hoverUntilMatched(content, 'The node content receives the pointer');
      const before = { ...el.viewport };
      const { left, top, width, height } = content.getBoundingClientRect();
      const at = (part: number): [number, number] => [Math.round(left + width * part), Math.round(top + height * part)];
      await sendMouse({ type: 'move', position: at(0.2) });
      await sendMouse({ type: 'down' });
      await sendMouse({ type: 'move', position: at(0.5) });
      await sendMouse({ type: 'move', position: at(0.8) });
      await waitUntil(() => handled > 1, 'the content receives both moves');
      await nextFrame();
      await sendMouse({ type: 'up' });
      await nextFrame();
      expect(node.style.transform).to.equal(position);
      expect(el.viewport).to.deep.equal(before);
      expect(moves).to.equal(0);
    } finally {
      await resetMouse();
    }
  });
}
