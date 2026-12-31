import { aTimeout, expect, fixture, html } from '@open-wc/testing';
import '../../lr-data-grid.js';
import type { LyraDataGrid } from '../../lr-data-grid.js';

interface Row {
  readonly id: number;
}

/** Distance of the middle of the text from the middle of its row, one value for each cell of the second row. */
function textOffsets(grid: LyraDataGrid<Row>): number[] {
  const row = grid.shadowRoot!.querySelectorAll<HTMLElement>('[part="body"] [part~="row"]')[1]!;
  const box = row.getBoundingClientRect();
  return [...row.querySelectorAll<HTMLElement>('[part~="cell"]')].map((cell) => {
    const range = document.createRange();
    range.selectNodeContents(cell);
    const text = range.getBoundingClientRect();
    return text.top + text.height / 2 - (box.top + box.height / 2);
  });
}

describe('data-grid text in low rows', () => {
  for (const height of [28, 36, 60]) {
    it(`centers the text of pinned and other cells alike in a row of ${height}px`, async () => {
      const grid = await fixture<LyraDataGrid<Row>>(html`
        <lr-data-grid
          label="Low rows"
          row-key="id"
          style="display: block; width: 500px; --max-height: 200px; --row-height: ${height}px"
          .columns=${['a', 'b', 'c'].map((id) => ({
            id, label: id, width: 120, pinned: id === 'a' ? 'start' as const : false, value: (row: Row) => `${id}${row.id}`,
          }))}
          .data=${Array.from({ length: 300 }, (_, id) => ({ id }))}
        ></lr-data-grid>
      `);
      await grid.updateComplete;
      await aTimeout(50);
      const offsets = textOffsets(grid);
      expect(offsets.length).to.equal(3);
      for (const offset of offsets) expect(Math.abs(offset), offsets.join(' ')).to.be.at.most(1.5);
    });
  }
});
