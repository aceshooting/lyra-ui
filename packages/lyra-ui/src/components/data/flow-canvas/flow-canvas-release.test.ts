import { expect, fixture, html } from '@open-wc/testing';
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
