import { expect } from '@open-wc/testing';
import { drawGraphScene, LabelGrid, type CanvasNodeLabel, type CanvasScene } from './graph-canvas.js';

const CELL = 128;
/** One label in the middle of each cell of a `columns` by `rows` block. */
function labels(columns: number, rows: number, priority: (column: number, row: number) => number | undefined): CanvasNodeLabel[] {
  return Array.from({ length: columns * rows }, (_, index) => {
    const column = index % columns, row = Math.floor(index / columns), value = priority(column, row);
    return { x: (column + 0.5) * CELL, y: (row + 0.5) * CELL, text: `${column}:${row}`, ...(value === undefined ? {} : { priority: value }) } as CanvasNodeLabel;
  });
}
function visible(grid: LabelGrid, columns: number, rows: number, k: number): string[] {
  const seen: string[] = [];
  const drawn = grid.forEachVisible(0, 0, columns * CELL - 1, rows * CELL - 1, k, 4, label => { seen.push(label.text); });
  expect(drawn).to.equal(seen.length);
  return seen;
}

describe('graph label limits', () => {
  it('thins ordinary labels when zoomed out but always keeps the prioritized one', () => {
    const seen = visible(new LabelGrid(labels(10, 10, (column, row) => column === 1 && row === 1 ? 1_000_000 : undefined)), 10, 10, 0.1);
    expect(seen).to.include('1:1');
    expect(seen).to.include('0:0');
    expect(seen).to.not.include('1:0');
    expect(seen).to.not.include('2:1');
  });

  it('applies the same thinning when few of the visible cells hold a label', () => {
    const sparse = labels(20, 20, (column, row) => column === 1 && row === 1 ? 1_000_000 : undefined)
      .filter(label => label.text === '0:0' || label.text === '19:19' || label.text.startsWith('1:') || label.text.endsWith(':3') || label.text.startsWith('6:') || label.text.startsWith('8:'));
    const seen = visible(new LabelGrid(sparse), 20, 20, 0.1);
    expect(seen).to.include('1:1');
    expect(seen).to.include('0:0');
    expect(seen).to.not.include('1:0');
  });

  it('stops at 400 labels even when every one is prioritized', () => {
    expect(visible(new LabelGrid(labels(30, 30, () => 1_000_000)), 30, 30, 0.1).length).to.equal(400);
  });
});

it('paints the arrow of a selected, dimmed link in the selection color at the dimmed opacity', () => {
  const canvas = document.createElement('canvas');
  canvas.width = 200; canvas.height = 100;
  const ctx = canvas.getContext('2d')!;
  const fills: { alpha: number; stroke: string }[] = [];
  const fill = ctx.fill.bind(ctx) as (path?: Path2D) => void;
  ctx.fill = ((path?: Path2D) => { fills.push({ alpha: ctx.globalAlpha, stroke: String(ctx.strokeStyle) }); if (path) fill(path); else fill(); }) as typeof ctx.fill;
  const scene: CanvasScene = {
    hulls: [], edgeLabels: [], nodes: [], nodeLabels: [], showNodeLabels: false, haloColor: '#0000ff', selectedColor: '#ff0000',
    labelColor: '#000000', labelHaloColor: '#ffffff', font: '12px sans-serif', dimmedOpacity: 0.25,
    links: [
      { x1: 20, y1: 20, x2: 180, y2: 20, color: '#008000', width: 2, directed: true, selected: true, dimmed: true },
      { x1: 20, y1: 80, x2: 180, y2: 80, color: '#008000', width: 2, directed: true },
    ],
  };
  drawGraphScene(ctx, { x: 0, y: 0, k: 1 }, scene, { width: 200, height: 100 });
  expect(fills).to.deep.equal([{ alpha: 0.25, stroke: '#ff0000' }, { alpha: 1, stroke: '#008000' }]);
});
