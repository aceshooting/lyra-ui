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

it('leaves a drag to cell content that handles and stops its own pointer moves', async () => {
  const { grid, cell, body, moves } = await mount();
  body.style.blockSize = '80px';
  let handled = 0;
  body.addEventListener('pointermove', (event) => { handled += event.buttons; event.stopPropagation(); });
  try {
    await hoverUntilMatched(body, 'The cell content receives the pointer');
    const { left, top, width, height } = body.getBoundingClientRect();
    const at = (part: number): [number, number] => [Math.round(left + width * part), Math.round(top + height * part)];
    await sendMouse({ type: 'move', position: at(0.1) });
    await sendMouse({ type: 'down' });
    await sendMouse({ type: 'move', position: at(0.5) });
    await sendMouse({ type: 'move', position: at(0.9) });
    await waitUntil(() => handled > 1, 'the content receives both moves');
    await nextFrame();
    expect(cell.style.gridColumn).to.equal('1 / span 2');
    await sendMouse({ type: 'up' });
    await waitUntil(() => !cell.hasAttribute('data-dragging'), 'the release ends the press');
    expect(moves()).to.equal(0);
    expect(grid.layout[0]!.x).to.equal(0);
  } finally {
    await resetMouse();
  }
});

it('ends an uncaptured cell press or resize when the window loses focus', async () => {
  const { grid, cell, body } = await mount();
  grid.cellsResizable = true;
  await grid.updateComplete;
  const handle = grid.shadowRoot!.querySelector<HTMLElement>('[part="resize-handle"]')!;
  for (const [target, state] of [[body, 'data-dragging'], [handle, 'data-resizing']] as const) {
    target.dispatchEvent(new PointerEvent('pointerdown', {
      pointerId: 73, pointerType: 'mouse', isPrimary: true, button: 0, buttons: 1, clientX: 10, bubbles: true, composed: true,
    }));
    expect(cell.hasAttribute(state)).to.equal(true);
    window.dispatchEvent(new Event('blur'));
    expect(cell.hasAttribute(state)).to.equal(false);
  }
});

it('keeps a captured cell drag when the window loses focus', async () => {
  const { cell, body, moves } = await mount();
  try {
    await hoverUntilMatched(body, 'The cell content receives the pointer');
    const { left, top, width } = cell.getBoundingClientRect();
    await sendMouse({ type: 'move', position: [Math.round(left + 10), Math.round(top + 10)] });
    await sendMouse({ type: 'down' });
    await sendMouse({ type: 'move', position: [Math.round(left + 10 + width / 2), Math.round(top + 10)] });
    await waitUntil(() => cell.style.gridColumn !== '1 / span 2', 'the drag moves the cell');
    window.dispatchEvent(new Event('blur'));
    expect(cell.hasAttribute('data-dragging')).to.equal(true);
    await sendMouse({ type: 'up' });
    await waitUntil(() => moves() === 1, 'the release places the cell');
  } finally {
    await resetMouse();
  }
});

it('previews the same collision as the drop when a wider cell must shift inside the grid', async () => {
  const { grid } = await mount();
  grid.cellsResizable = true;
  grid.columns = 4;
  grid.gap = 0;
  grid.layout = [
    { cellId: 'a', x: 3, y: 0, w: 1, h: 1 },
    { cellId: 'b', x: 2, y: 0, w: 1, h: 1 },
  ];
  await grid.updateComplete;
  const cell = grid.shadowRoot!.querySelector<HTMLElement>('[data-cell-id="a"]')!;
  const handle = cell.querySelector<HTMLElement>('[part="resize-handle"]')!;
  const collisions: string[] = [];
  grid.addEventListener('lr-collision', event => collisions.push(...event.detail.collidedCellIds));
  handle.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 74, isPrimary: true }));
  window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 74, clientX: 180 }));
  await nextFrame();
  const preview = [cell.style.gridColumn, cell.hasAttribute('data-collision')];
  window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 74, clientX: 180 }));
  expect(collisions).to.deep.equal(['b']);
  expect(preview).to.deep.equal(['3 / span 2', true]);
  expect(cell.style.gridColumn).to.equal('4 / span 1');
});

it('discards a pending move or resize when the host repositions the cell just before release', async () => {
  const { grid, cell } = await mount();
  grid.cellsResizable = true;
  await grid.updateComplete;
  const proposals: string[] = [];
  grid.addEventListener('lr-layout-change', () => proposals.push('layout'));
  for (const target of [cell, cell.querySelector<HTMLElement>('[part="resize-handle"]')!]) {
    target.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 75, isPrimary: true }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 75, clientY: 88 }));
    const current = grid.layout[0]!;
    grid.layout = [{ ...current, x: current.x + 1 }];
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 75, clientY: 88 }));
    await grid.updateComplete;
  }
  expect(proposals).to.deep.equal([]);
});

it('ignores a press on a cell awaiting its replacement geometry', async () => {
  const { grid, cell } = await mount();
  grid.layout = [{ ...grid.layout[0]!, x: 2 }];
  cell.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 76, isPrimary: true }));
  expect(cell.hasAttribute('data-dragging')).to.equal(false);
});
