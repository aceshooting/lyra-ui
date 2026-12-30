import { expect, nextFrame, waitUntil } from '@open-wc/testing';
import '../../lr-data-grid.js';
import type { LyraDataGrid } from '../../lr-data-grid.js';
import type { DataGridColumn } from './data-grid-types.js';
import { dataGrid, measurementAccess } from '../../../../test/data-grid.js';

interface Row { readonly id: number; readonly name: string }
type Align = 'start' | 'center' | 'end';

const columns: DataGridColumn<Row>[] = [{ field: 'name', label: 'Name' }];
const data: Row[] = Array.from({ length: 100 }, (_value, id) => ({ id, name: `Row ${id}` }));
// Rows much taller than the estimate, and of two heights: every measurement moves the rows below.
const rowHeights = `
  [part~="row"][data-visible-index] { min-block-size: 26.4px !important; }
  [part~="row"][data-visible-index$="3"], [part~="row"][data-visible-index$="8"] { min-block-size: 53px !important; }
`;

const frames = async (count: number): Promise<void> => {
  for (let index = 0; index < count; index += 1) await nextFrame();
};

const bodyOf = (grid: LyraDataGrid<Row>): HTMLElement => grid.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;

/** Runs `act` while the given follow-up render of the first measurements is due. */
function duringRender(grid: LyraDataGrid<Row>, turn: number, act: () => void): () => boolean {
  let due = 0;
  let done = false;
  grid.addController({
    hostUpdated() {
      let checks = 0;
      const check = (): void => {
        if (done) return;
        if (!grid.isUpdatePending) {
          checks += 1;
          if (checks < 20) queueMicrotask(check);
          return;
        }
        due += 1;
        if (due < turn) return;
        done = true;
        act();
      };
      queueMicrotask(check);
    },
  });
  return () => done;
}

/** Distance of the row from the edge that the jump asked for, or `undefined` without the row. */
function distance(grid: LyraDataGrid<Row>, index: number, align: Align): number | undefined {
  const row = grid.shadowRoot!.querySelector(`[part~="row"][data-visible-index="${index}"]`)?.getBoundingClientRect();
  if (!row) return undefined;
  const body = bodyOf(grid);
  const top = body.getBoundingClientRect().top + body.clientTop;
  if (align === 'start') return row.top - top;
  if (align === 'end') return row.bottom - top - body.clientHeight;
  return (row.top + row.bottom) / 2 - top - body.clientHeight / 2;
}

for (const place of ['page', 'iframe'] as const) {
  describe(`a jump while a data grid measures its first rows (${place})`, () => {
    let frame: HTMLIFrameElement | undefined;
    let grid: LyraDataGrid<Row>;
    let show: () => void;

    beforeEach(async () => {
      grid = await dataGrid<Row>();
      let home = grid.parentElement!;
      grid.remove();
      if (place === 'iframe') {
        frame = document.createElement('iframe');
        frame.style.cssText = 'inline-size: 420px; block-size: 420px';
        document.body.append(frame);
        home = frame.contentDocument!.body;
        frame.contentDocument!.adoptNode(grid);
      }
      const sheet = grid.ownerDocument.createElement('style');
      sheet.textContent = rowHeights;
      grid.shadowRoot!.append(sheet);
      grid.style.cssText = '--row-height: 9px; --max-height: 200px; display: block; inline-size: 220px';
      grid.columns = columns;
      grid.rowKey = 'id';
      if (!frame) {
        grid.data = data;
        show = () => home.append(grid);
        return;
      }
      // WebKit styles an adopted element late, and without its styles the grid shows every row.
      home.append(grid);
      await waitUntil(() => frame!.contentWindow!.getComputedStyle(bodyOf(grid)).overflowY === 'auto', 'the grid has its styles');
      show = () => { grid.data = data; };
    });

    afterEach(() => {
      grid.remove();
      frame?.remove();
      frame = undefined;
    });

    for (const align of ['start', 'center', 'end'] as const) for (const index of [50, 90, 97]) {
      it(`puts row ${index} at the ${align}`, async () => {
        const jumped = duringRender(grid, 1, () => grid.scrollToIndex(index, { align }));
        show();
        await waitUntil(jumped, 'the grid measures its rows again');
        await frames(12);
        const body = bodyOf(grid);
        const atEnd = Math.abs(body.scrollHeight - body.clientHeight - body.scrollTop) <= 1;
        const offset = distance(grid, index, align);
        expect(offset, 'the row is rendered').to.not.equal(undefined);
        // The last rows cannot reach the start or the middle of the body.
        if (atEnd && align !== 'end') expect(offset).to.be.at.least(-1.5);
        else expect(offset).to.be.closeTo(0, 1.5);
        const reached = body.scrollTop;
        await frames(12);
        expect(body.scrollTop, 'it stays there').to.equal(reached);
      });
    }

    it('leaves the grid to a scroll that comes before the jump has settled', async () => {
      const jumped = duringRender(grid, 1, () => grid.scrollToIndex(90, { align: 'start' }));
      const scrolled = duringRender(grid, 2, () => { bodyOf(grid).scrollTop = 300; });
      show();
      await waitUntil(() => jumped() && scrolled(), 'the grid measures its rows again');
      await frames(12);
      expect(distance(grid, 90, 'start'), 'row 90 is far away').to.equal(undefined);
      expect(bodyOf(grid).scrollTop).to.be.lessThan(900);
    });

    it('leaves the grid to a user who scrolls after the jump', async () => {
      const jumped = duringRender(grid, 1, () => grid.scrollToIndex(90, { align: 'start' }));
      show();
      await waitUntil(jumped, 'the grid measures its rows again');
      await frames(12);
      const body = bodyOf(grid);
      expect(distance(grid, 90, 'start')).to.be.closeTo(0, 1.5);
      body.scrollTop = 300;
      await frames(12);
      expect(distance(grid, 90, 'start'), 'row 90 is far away').to.equal(undefined);
      expect(body.scrollTop).to.be.lessThan(900);
    });
  });
}

describe('a jump that a data grid has finished', () => {
  const plainRows: Row[] = Array.from({ length: 200 }, (_value, id) => ({ id, name: `Row ${id}` }));
  const settled = async (maxHeight = '200px'): Promise<LyraDataGrid<Row>> => {
    const grid = await dataGrid<Row>();
    grid.style.cssText = `--row-height: 40px; --max-height: ${maxHeight}; display: block; inline-size: 320px`;
    grid.columns = columns;
    grid.rowKey = 'id';
    grid.data = plainRows;
    await frames(6);
    return grid;
  };

  for (const align of ['start', 'center', 'end'] as const) {
    it(`is not repeated when its row moves in the data (${align})`, async () => {
      const grid = await settled();
      grid.scrollToIndex(100, { align });
      await frames(6);
      expect(distance(grid, 100, align)).to.be.closeTo(0, 1.5);
      const { scrollTop } = bodyOf(grid);

      const swapped = [...plainRows];
      [swapped[0], swapped[100]] = [plainRows[100]!, plainRows[0]!];
      grid.data = swapped;
      await frames(6);
      expect(bodyOf(grid).scrollTop).to.be.closeTo(scrollTop, 1);
    });
  }

  it('leaves nothing to do for a row that was in view already', async () => {
    const grid = await settled();
    grid.scrollToIndex(2);
    await frames(6);
    expect(measurementAccess(grid).pendingVirtualScroll).to.equal(undefined);
    expect(bodyOf(grid).scrollTop).to.equal(0);
  });

  it('goes on when a hidden grid is shown, and then ends', async () => {
    const grid = await settled();
    grid.style.display = 'none';
    await frames(2);
    grid.scrollToIndex(100, { align: 'start' });
    await frames(6);
    grid.style.display = 'block';
    await frames(12);
    expect(distance(grid, 100, 'start')).to.be.closeTo(0, 1.5);
    expect(measurementAccess(grid).pendingVirtualScroll).to.equal(undefined);
  });

  it('preserves pending virtual jumps across hidden updates and stops chasing after MAX_PENDING_MOVES', async () => {
    // 1. Grid hidden across 5 framed updates hits #moveToPendingRow viewportHeight===0 guard without burning moves (L234).
    const hiddenGrid = await settled();
    hiddenGrid.style.display = 'none';
    await frames(2);
    hiddenGrid.scrollToIndex(100, { align: 'start' });
    bodyOf(hiddenGrid).dispatchEvent(new Event('scroll'));
    await frames(2);
    for (let i = 0; i < 5; i += 1) {
      hiddenGrid.selectedKeys = [i];
      await hiddenGrid.updateComplete;
      await nextFrame();
    }
    hiddenGrid.style.display = 'block';
    await frames(12);
    expect(distance(hiddenGrid, 100, 'start')).to.be.closeTo(0, 1.5);

    // 2. Prepending rows before each render keeps target offscreen so #moveToPendingRow hits MAX_PENDING_MOVES (4) (L238-240).
    const capped = await dataGrid<Row>();
    capped.label = 'Capped jump';
    capped.rowKey = 'id';
    capped.style.cssText = '--row-height: 40px; --max-height: 200px; display: block; inline-size: 320px';
    capped.columns = [{ field: 'name', label: 'Name', formatter: (v: unknown) => String(v) }];
    const exactStyle = document.createElement('style');
    exactStyle.textContent = '[part~="row"][data-visible-index] { block-size: 40px !important; min-block-size: 40px !important; max-block-size: 40px !important; box-sizing: border-box !important; }';
    capped.shadowRoot!.append(exactStyle);
    let rows = [...plainRows];
    capped.data = rows;
    await frames(6);
    let nextNegId = -1;
    let lastMoves = -1;
    let prepends = 0;
    const prependBatch = (): void => {
      prepends += 1;
      const extra: Row[] = Array.from({ length: 50 }, () => {
        const id = nextNegId--;
        return { id, name: `Pre ${id}` };
      });
      rows = [...extra, ...rows];
      capped.data = rows;
    };
    capped.addController({
      hostUpdated() {
        // Queued before updated()'s queueRemeasure microtask so each prepend lands after isUpdatePending clears
        // and shifts the target row offscreen before the next render settles it.
        queueMicrotask(() => {
          const cur = measurementAccess(capped).pendingVirtualScroll as { readonly moves: number } | undefined;
          if (!cur || prepends >= 7 || cur.moves === lastMoves) return;
          lastMoves = cur.moves;
          prependBatch();
        });
      },
    });
    capped.scrollToIndex(100, { align: 'start' });
    expect(measurementAccess(capped).pendingVirtualScroll !== undefined).to.equal(true);
    lastMoves = 0;
    prependBatch();
    await waitUntil(() => !capped.isUpdatePending && (measurementAccess(capped).pendingVirtualScroll === undefined || prepends >= 7), 'capped jump settled');
    await frames(4);
    expect(measurementAccess(capped).pendingVirtualScroll).to.equal(undefined);
    expect(lastMoves).to.equal(4);
    const stoppedTop = bodyOf(capped).scrollTop;
    await frames(4);
    expect(bodyOf(capped).scrollTop).to.equal(stoppedTop);
  });
});
