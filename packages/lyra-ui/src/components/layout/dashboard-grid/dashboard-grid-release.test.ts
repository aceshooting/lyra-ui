import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-dashboard-grid.js';
import type { LyraDashboardGrid } from '../../lr-dashboard-grid.js';

const mount = async (): Promise<{ grid: LyraDashboardGrid; cell: HTMLElement; body: HTMLElement; moves: () => number }> => {
  const grid = await fixture<LyraDashboardGrid>(html`<lr-dashboard-grid cells-draggable style="inline-size: 720px"
    .layout=${[{ cellId: 'a', x: 0, y: 0, w: 2, h: 1, label: 'Alpha' }]}><div cell-id="a">Alpha</div></lr-dashboard-grid>`);
  const body = grid.querySelector<HTMLElement>('div')!;
  let moves = 0;
  grid.addEventListener('lr-cell-move', () => { moves += 1; });
  return { grid, cell: grid.shadowRoot!.querySelector<HTMLElement>('[part="cell"]')!, body, moves: () => moves };
};

it('ends a cell press whose content stops the release', async () => {
  const { cell, body, moves } = await mount();
  body.addEventListener('pointerup', (event) => event.stopPropagation());
  try {
    await hoverUntilMatched(body, 'The cell content receives the pointer');
    await sendMouse({ type: 'down' });
    await waitUntil(() => cell.hasAttribute('data-dragging'), 'the press starts');
    await sendMouse({ type: 'up' });
    await waitUntil(() => !cell.hasAttribute('data-dragging'), 'the release ends it');
    const { left, top } = cell.getBoundingClientRect();
    await sendMouse({ type: 'move', position: [Math.round(left + 400), Math.round(top + 10)] });
    await nextFrame();
    await nextFrame();
    expect(cell.style.gridColumn).to.equal('1 / span 2');
    expect(moves()).to.equal(0);
  } finally {
    await resetMouse();
  }
});

it('ends a cell press at the first mouse move with no button down', async () => {
  const { cell, body, moves } = await mount();
  const send = (target: EventTarget, type: string, clientX: number, buttons: number): void => {
    target.dispatchEvent(new PointerEvent(type, {
      pointerId: 71, pointerType: 'mouse', isPrimary: true, button: 0, buttons, clientX, bubbles: true, composed: true,
    }));
  };
  send(body, 'pointerdown', 10, 1);
  send(window, 'pointermove', 12, 1);
  expect(cell.hasAttribute('data-dragging')).to.equal(true);
  send(window, 'pointermove', 400, 0);
  expect(cell.hasAttribute('data-dragging')).to.equal(false);
  await nextFrame();
  expect(moves()).to.equal(0);
});
