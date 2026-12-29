import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-table.js';
import type { LyraTable } from '../../lr-table.js';
import { columns, priorityColumns, rows, type Row } from '../../../../test/table.js';

async function resizableTable(scale: number, dir: string) {
  const wrapper = await fixture<HTMLElement>(html`
    <div style="width: 500px; transform: scale(${scale}); transform-origin: top left">
      <lr-table aria-label="Scores" dir=${dir} layout="fixed"
        .columns=${[{ ...columns[0]!, resizable: true }, columns[1]]} .rows=${rows}></lr-table>
    </div>
  `);
  const table = wrapper.querySelector<LyraTable<Row>>('lr-table')!;
  await table.updateComplete;
  const handle = table.shadowRoot!.querySelector<HTMLElement>('[part="resize-handle"]')!;
  return { table, handle, header: handle.closest('th')! };
}

for (const scale of [1, 0.5, 1.5]) {
  it(`keeps fitting priority columns visible as the container grows at scale ${scale}`, async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div style="width: 500px; transform: scale(${scale})">
        <lr-table aria-label="Scores" .columns=${priorityColumns} .rows=${rows}></lr-table>
      </div>
    `);
    const table = wrapper.querySelector<LyraTable<Row>>('lr-table')!;
    await table.updateComplete;
    const low = table.shadowRoot!.querySelector('th[data-priority="low"]')!;
    const medium = table.shadowRoot!.querySelector('th[data-priority="medium"]')!;
    await waitUntil(() => table.hasHiddenPriorityColumns);
    expect(low.getBoundingClientRect().width).to.equal(0);
    expect(medium.getBoundingClientRect().width).to.be.greaterThan(0);
    wrapper.style.width = '1000px';
    await waitUntil(() => !table.hasHiddenPriorityColumns);
    expect(low.getBoundingClientRect().width).to.be.greaterThan(0);
  });

  it(`announces and steps from the layout width at scale ${scale}`, async () => {
    const { table, handle, header } = await resizableTable(scale, 'rtl');
    const start = header.offsetWidth;
    const announced = Number(handle.getAttribute('aria-valuenow'));
    handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    await table.updateComplete;
    expect(header.offsetWidth).to.equal(start + 10);
    expect(announced).to.equal(start);
  });

  for (const dir of ['ltr', 'rtl']) {
    it(`tracks the pointer with the ${dir} column edge at scale ${scale}`, async () => {
      const { table, handle, header } = await resizableTable(scale, dir);
      const edge = () => header.getBoundingClientRect()[dir === 'rtl' ? 'left' : 'right'];
      const start = edge();
      const travel = dir === 'rtl' ? -30 : 30;
      const clientX = Math.round(start);
      handle.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 7, clientX }));
      window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 7, clientX: clientX + travel }));
      const preview = edge();
      window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 7, clientX: clientX + travel }));
      await table.updateComplete;
      expect(preview - start).to.be.closeTo(travel, 1);
      expect(edge() - start).to.be.closeTo(travel, 1);
    });
  }
}
