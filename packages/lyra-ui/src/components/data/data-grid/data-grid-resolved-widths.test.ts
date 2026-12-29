import { expect, fixture, html, nextFrame } from '@open-wc/testing';
import '../../lr-data-grid.js';
import type { LyraDataGrid } from '../../lr-data-grid.js';
import type { DataGridColumn } from './data-grid-types.js';

type Row = { id: number; name: string };
const data = Array.from({ length: 120 }, (_, id) => ({ id, name: String(id) }));

for (const change of ['unpin', 'remove columns']) {
  for (const dir of ['ltr', 'rtl']) {
    it(`keeps pooled cells aligned with flexible headers after ${change} and resize in ${dir}`, async () => {
      const columns: DataGridColumn<Row>[] = Array.from({ length: change === 'unpin' ? 4 : 55 }, (_, i) => ({
        id: `c${i}`, field: 'name', label: `Col ${i}`, minWidth: 80,
        pinned: change === 'unpin' && i === 0 ? 'start' : false,
      }));
      const grid = await fixture<LyraDataGrid<Row>>(html`
        <lr-data-grid label="Scores" dir=${dir} row-key="id" .columns=${columns} .data=${data}
          style="display: block; inline-size: 800px; --max-height: 220px; --row-height: 36px"></lr-data-grid>
      `);
      const root = grid.shadowRoot!;
      const header = (index: number) => root.querySelector<HTMLElement>(
        `[part="header"] [data-column-id="c${index}"]`,
      )!.getBoundingClientRect();
      await nextFrame();
      await grid.updateComplete;
      const initial = header(0).width;
      if (change === 'unpin') grid.pinColumn('c0', false);
      else grid.columns = columns.slice(0, 4);
      await grid.updateComplete;
      grid.style.inlineSize = '540px';
      await nextFrame();
      await grid.updateComplete;
      const row = root.querySelector<HTMLElement>('[data-virtual-pooled][data-visible-index="0"]')!;
      expect(Math.abs(initial - header(0).width), 'the track changed size').to.be.greaterThan(10);
      for (let i = 0; i < 4; i++) {
        const cell = row.querySelector<HTMLElement>(`[data-column-id="c${i}"]`)!.getBoundingClientRect();
        expect(cell.width, `column ${i} width`).to.be.closeTo(header(i).width, 1);
        expect(cell.left, `column ${i} position`).to.be.closeTo(header(i).left, 1);
      }
    });
  }
}
