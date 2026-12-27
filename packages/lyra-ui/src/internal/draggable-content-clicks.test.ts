import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { resetMouse, sendMouse } from '../../test/wtr-mouse.js';
import '../components/lr-checkbox.js';
import '../components/lr-dashboard-grid.js';
import '../components/lr-flow-canvas.js';
import '../components/lr-switch.js';
import type { LyraDashboardGrid } from '../components/lr-dashboard-grid.js';
import type { LyraFlowCanvas } from '../components/lr-flow-canvas.js';

const content = html`
  <label id="native">Native<input type="checkbox"></label>
  <lr-checkbox>Checkbox</lr-checkbox>
  <lr-switch>Switch</lr-switch>
  <div id="plain">Plain</div>
`;

function center(target: Element): [number, number] {
  const { left, top, width, height } = target.getBoundingClientRect();
  return [left + width / 2, top + height / 2];
}

async function expectContentClicks(root: HTMLElement): Promise<void> {
  const label = (name: string): Element => root.querySelector(name)!.shadowRoot!.querySelector('[part~="label"]')!;
  const checked = (name: string): boolean => root.querySelector<HTMLElement & { checked: boolean }>(name)!.checked;
  const plain = root.querySelector<HTMLElement>('#plain')!;
  let clicks = 0;
  plain.addEventListener('click', () => { clicks += 1; });
  await waitUntil(() => plain.getBoundingClientRect().height > 0);
  await sendMouse({ type: 'click', position: center(plain) });
  expect(clicks, 'an element with its own click listener').to.equal(1);
  await sendMouse({ type: 'click', position: center(label('lr-checkbox')) });
  expect(checked('lr-checkbox'), 'lr-checkbox').to.equal(true);
  await sendMouse({ type: 'click', position: center(label('lr-switch')) });
  expect(checked('lr-switch'), 'lr-switch').to.equal(true);
  const native = root.querySelector('#native')!.getBoundingClientRect();
  await sendMouse({ type: 'click', position: [native.left + 6, native.top + native.height / 2] });
  expect(root.querySelector<HTMLInputElement>('#native input')!.checked, 'a native label').to.equal(true);
}

async function drag(from: Element, dx: number, dy: number): Promise<void> {
  const [x, y] = center(from);
  await sendMouse({ type: 'move', position: [x, y] });
  await sendMouse({ type: 'down' });
  await sendMouse({ type: 'move', position: [x + dx / 2, y + dy / 2] });
  await sendMouse({ type: 'move', position: [x + dx, y + dy] });
  await sendMouse({ type: 'up' });
}

describe('clicks on content inside draggable surfaces', () => {
  afterEach(() => resetMouse());

  it('lr-flow-canvas delivers them, and a longer movement still drags the node', async () => {
    const el = await fixture<LyraFlowCanvas>(html`<lr-flow-canvas nodes-draggable style="width:600px;height:400px"
      .nodes=${[{ id: 'a', position: { x: 20, y: 20 } }]}><div node-id="a">${content}</div></lr-flow-canvas>`);
    el.setViewport({ x: 0, y: 0, zoom: 1 });
    await el.updateComplete;
    const moves: unknown[] = [];
    el.addEventListener('lr-node-move', (event) => { moves.push(event.detail); });
    await expectContentClicks(el);
    expect(moves.length, 'a click is not a drag').to.equal(0);
    await drag(el.querySelector('#plain')!, 60, 30);
    expect(moves.length).to.equal(1);
  });

  it('lr-dashboard-grid delivers them, and a longer movement still drags the cell', async () => {
    const el = await fixture<LyraDashboardGrid>(html`<lr-dashboard-grid columns="4" cells-draggable style="width:600px"
      .layout=${[{ cellId: 'c1', x: 0, y: 0, w: 1, h: 2 }]}><div slot="cell-c1">${content}</div></lr-dashboard-grid>`);
    await el.updateComplete;
    const moves: unknown[] = [];
    el.addEventListener('lr-cell-move', (event) => { moves.push(event.detail); });
    await expectContentClicks(el);
    expect(moves.length, 'a click is not a drag').to.equal(0);
    await drag(el.querySelector('#plain')!, 170, 0);
    expect(moves.length).to.equal(1);
  });
});
