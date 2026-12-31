import { aTimeout, expect, fixture, html, nextFrame } from '@open-wc/testing';
import { nothing } from 'lit';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-data-grid.js';
import type { LyraDataGrid } from '../../lr-data-grid.js';
import type { DataGridColumn } from './data-grid-types.js';

interface WideRow {
  readonly id: number;
  readonly team: string;
}
type Grid = LyraDataGrid<WideRow>;
interface ScreenCase {
  readonly name: string;
  readonly left?: number;
  readonly right?: number;
  readonly formatted?: boolean;
  readonly setup?: (grid: Grid) => void;
  readonly count?: number;
  /** Sets the direction in CSS instead of the `dir` attribute. */
  readonly cssDirection?: boolean;
}

const COLUMN_COUNT = 20;

function wideColumns({ left = 0, right = 0, formatted = false }: ScreenCase): DataGridColumn<WideRow>[] {
  return Array.from({ length: COLUMN_COUNT }, (_, index) => ({
    id: `c${index}`,
    label: `H${index}`,
    width: 110,
    footer: `F${index}`,
    pinned: index < left ? 'start' as const : index >= COLUMN_COUNT - right ? 'end' as const : false,
    value: (row: WideRow) => `R${row.id}C${index}`,
    // A formatter lets rows take their height from their content.
    ...(formatted ? { formatter: (value: unknown) => String(value) } : {}),
  }));
}

/** What a user sees: the column under each raster point of the header, footer and every visible row. */
function mismatches(grid: Grid): string[] {
  const root = grid.shadowRoot!;
  const body = root.querySelector<HTMLElement>('[part="body"]')!;
  const area = body.getBoundingClientRect();
  const left = area.left + body.clientLeft;
  const cellAt = (x: number, y: number): HTMLElement | null => {
    let hit = root.elementFromPoint(x, y);
    // An overlay scrollbar reserves no client gutter (clientLeft and offsetWidth - clientWidth stay
    // 0) yet intercepts hit-testing on the scroll container ahead of the cell painted beneath it.
    // Only look past it when the body also appears behind that element, so a real gap still fails.
    if (hit === body) {
      const stack = root.elementsFromPoint(x, y);
      const below = stack.findIndex((element) => element !== body);
      if (below > 0 && stack.indexOf(body, below + 1) > below) hit = stack[below] ?? null;
    }
    return hit?.closest<HTMLElement>('[role="columnheader"], [role="gridcell"], [role="rowheader"]') ?? null;
  };
  const headerY = root.querySelector('[part="header"]')!.getBoundingClientRect();
  const footer = root.querySelector('[part="footer-row"]')!.getBoundingClientRect();
  // Rows cut at the edge of the body could be hit on the header, the footer or a divider.
  const rows = [...body.querySelectorAll<HTMLElement>('[part~="row"]')].filter((row) => {
    const box = row.getBoundingClientRect();
    return box.top >= area.top && box.bottom <= area.top + body.clientHeight;
  });
  const wrong: string[] = [];
  if (rows.length < 2) wrong.push(`only ${rows.length} rows visible`);
  for (let x = left + 6; x < left + body.clientWidth - 4; x += 22) {
    const header = cellAt(x, headerY.top + headerY.height / 2);
    const edges = header?.getBoundingClientRect();
    // Points on a divider may belong to either neighbour.
    if (!edges || x - edges.left < 3 || edges.right - x < 3) {
      if (!edges) wrong.push(`no header at ${Math.round(x - left)}`);
      continue;
    }
    const id = header!.dataset['columnId'];
    const at = Math.round(x - left);
    const foot = cellAt(x, footer.top + footer.height / 2);
    if (foot?.dataset['columnId'] !== id) wrong.push(`footer ${foot?.dataset['columnId']} under ${id} at ${at}`);
    for (const row of rows) {
      const box = row.getBoundingClientRect();
      const cell = cellAt(x, box.top + box.height / 2);
      const seen = cell?.dataset['columnId'];
      const text = cell?.textContent?.trim() ?? '';
      if (!cell || seen !== id) wrong.push(`${cell ? seen : 'nothing'} under ${id} at ${at}`);
      else if (id && !new RegExp(`^R\\d+C${id.slice(1)}$`).test(text)) wrong.push(`"${text}" in ${id}`);
    }
  }
  return wrong;
}

const cases: readonly ScreenCase[] = [
  { name: 'no pins' },
  { name: 'start pins', left: 2 },
  { name: 'start pins, direction from CSS', left: 2, cssDirection: true },
  { name: 'end pins', right: 2 },
  { name: 'pins on both sides', left: 1, right: 1 },
  { name: 'content row heights', left: 1, right: 1, formatted: true },
  { name: 'few rows', left: 1, right: 1, count: 30 },
  { name: 'a resized and a hidden column', left: 1, right: 1, setup: (grid) => {
    grid.columns = grid.columns.map((column) => (column.id === 'c5' ? { ...column, width: 173 } : column));
    grid.toggleColumn('c7', false);
  } },
  { name: 'grouped rows', left: 1, right: 1, count: 60, setup: (grid) => { grid.groupBy = 'team'; } },
  { name: 'open detail rows', left: 1, right: 1, count: 60, setup: (grid) => {
    grid.rowDetail = (row) => `Detail ${row.id}`;
    grid.expandedRowKeys = [1, 4];
  } },
];

describe('data-grid cells on screen', () => {
  for (const entry of cases) {
    for (const dir of ['ltr', 'rtl'] as const) {
      for (const selectable of ['none', 'multiple'] as const) {
        it(`${entry.name}, ${dir}, selection ${selectable}: every visible point shows the column of its header`, async () => {
          const grid = await fixture<Grid>(html`
            <lr-data-grid
              dir=${entry.cssDirection ? nothing : dir}
              label="Screen"
              row-key="id"
              selectable=${selectable}
              style="direction: ${dir}; display: block; width: 620px; --max-height: 260px; --row-height: 36px; --transition-duration: 0s"
              .columns=${wideColumns(entry)}
              .data=${Array.from({ length: entry.count ?? 400 }, (_, id) => ({ id, team: `T${id % 3}` }))}
            ></lr-data-grid>
          `);
          entry.setup?.(grid);
          await grid.updateComplete;
          await aTimeout(50);
          await grid.updateComplete;
          const body = grid.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
          const seen: Record<string, string[]> = {};
          const show = async (step: string, inline: number, top: number): Promise<void> => {
            body.scrollLeft = dir === 'rtl' ? -inline : inline;
            body.scrollTop = top;
            await nextFrame();
            await nextFrame();
            await grid.updateComplete;
            await nextFrame();
            const wrong = mismatches(grid);
            if (wrong.length) seen[step] = wrong.slice(0, 4);
          };
          const end = body.scrollWidth - body.clientWidth;
          await show('start', 0, 0);
          for (const inline of [20, 150, 420, 700]) await show(`step ${inline}`, inline, 0);
          await show('down', 700, 900);
          await show('back', 260, 900);
          await show('jump to the end', end, 300);
          await show('jump to the start', 0, 300);
          expect(seen).to.deep.equal({});
        });
      }
    }
  }

  for (const dir of ['ltr', 'rtl'] as const) {
    it(`a press on a pinned cell reaches it, not the cell scrolled under it (${dir})`, async () => {
      const grid = await fixture<Grid>(html`
        <lr-data-grid
          dir=${dir}
          label="Press"
          row-key="id"
          style="display: block; width: 620px; --max-height: 260px; --row-height: 36px; --transition-duration: 0s"
          .columns=${wideColumns({ name: '', left: 1, right: 1 })}
          .data=${Array.from({ length: 400 }, (_, id) => ({ id, team: 'T' }))}
        ></lr-data-grid>
      `);
      await grid.updateComplete;
      const root = grid.shadowRoot!;
      const body = root.querySelector<HTMLElement>('[part="body"]')!;
      body.scrollLeft = dir === 'rtl' ? -700 : 700;
      await nextFrame();
      await nextFrame();
      await grid.updateComplete;
      const pressed: (string | undefined)[] = [];
      root.addEventListener('pointerdown', (event) => {
        pressed.push((event.target as Element).closest<HTMLElement>('[data-column-id]')?.dataset['columnId']);
      }, { capture: true });
      try {
        // The body comes first: a press on the header sorts, and the redraw would hide a wrong target.
        for (const region of ['[part~="row"][data-visible-index="1"]', '[part="header"]', '[part="footer-row"]']) {
          for (const id of ['c0', 'c19']) {
            const box = root.querySelector(`${region} [data-column-id="${id}"]`)!.getBoundingClientRect();
            const position: [number, number] = [Math.round(box.left + box.width / 2), Math.round(box.top + box.height / 2)];
            await sendMouse({ type: 'click', position });
            expect(pressed.splice(0), `${region} ${id}`).to.deep.equal([id]);
            if (region.includes('row"][')) {
              expect((root.activeElement as HTMLElement).dataset['columnId'], `focus after ${id}`).to.equal(id);
            }
          }
        }
      } finally {
        await resetMouse();
      }
    });
  }
});
