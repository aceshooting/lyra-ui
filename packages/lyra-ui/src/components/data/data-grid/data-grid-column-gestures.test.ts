import { expect, html } from '@open-wc/testing';
import { columns, dataGrid, header, rows } from '../../../../test/data-grid.js';
import { roundedCenterOf } from '../../../../test/geometry.js';

for (const scale of [1, 0.5, 1.5]) for (const dir of ['ltr', 'rtl']) {
  describe(`data-grid column gestures at scale ${scale} in ${dir}`, () => {
    const grid = () => dataGrid(html`
      <lr-data-grid label="People" dir=${dir} resizable reorderable .columns=${columns} .data=${rows}
        style="inline-size: 483px; transform-origin: top left; transform: scale(${scale})"></lr-data-grid>
    `);

    it('moves the column edge by the distance the pointer travels', async () => {
      const element = await grid();
      const cell = header(element, 'name');
      const handle = cell.querySelector<HTMLElement>('[part="resize-handle"]')!;
      const [start] = roundedCenterOf(handle);
      const edge = dir === 'rtl' ? 'left' : 'right';
      const before = cell.getBoundingClientRect();
      const delta = dir === 'rtl' ? -24 : 24;
      const pointer = (type: string, clientX: number) =>
        handle.dispatchEvent(new PointerEvent(type, { pointerId: 7, clientX, bubbles: true }));
      pointer('pointerdown', start);
      pointer('pointermove', start + delta);
      pointer('pointerup', start + delta);
      await element.updateComplete;
      expect(header(element, 'name').getBoundingClientRect()[edge]).to.be.closeTo(before[edge] + delta, 1);
      expect(element.getState().widths?.['name']).to.be.closeTo((before.width + 24) / scale, 0.1);
    });

    it('reports the layout width and steps from it on the first arrow key', async () => {
      const element = await grid();
      const cell = header(element, 'name');
      const handle = cell.querySelector<HTMLElement>('[part="resize-handle"]')!;
      const width = cell.getBoundingClientRect().width / scale;
      const reported = Number(handle.getAttribute('aria-valuenow'));
      const key = dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
      handle.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      await element.updateComplete;
      expect(header(element, 'name').getBoundingClientRect().width).to.be.closeTo((width + 10) * scale, 1);
      expect(reported).to.be.closeTo(width, 1);
    });

    it('keeps the drag preview at the pointer on both axes', async () => {
      const element = await grid();
      const source = header(element, 'team');
      const [clientX, clientY] = roundedCenterOf(source);
      const dataTransfer = new DataTransfer();
      source.dispatchEvent(new DragEvent('dragstart', { clientX, clientY, dataTransfer, bubbles: true }));
      await element.updateComplete;
      await element.updateComplete;
      const ghost = element.shadowRoot!.querySelector<HTMLElement>('[part="drag-ghost"]')!;
      const start = ghost.getBoundingClientRect();
      expect(start.width).to.be.greaterThan(0);
      expect(start.left).to.be.closeTo(clientX, 1);
      expect(start.top).to.be.closeTo(clientY, 1);
      source.dispatchEvent(new DragEvent('dragover', {
        clientX: clientX - 24, clientY: clientY + 32, dataTransfer, bubbles: true,
      }));
      const moved = ghost.getBoundingClientRect();
      expect(moved.left).to.be.closeTo(clientX - 24, 1);
      expect(moved.top).to.be.closeTo(clientY + 32, 1);
    });
  });
}
