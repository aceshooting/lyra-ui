import { aTimeout, fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-heatmap.js';
import '../../../translations/de/data.js';
import '../../../translations/fr/data.js';
import type { CalendarCellPos, LyraHeatmap, MatrixCellPos } from '../../lr-heatmap.js';
import { resolveRgb } from '../../lr-heatmap.js';
import type { LyraHeatmapStickyLabels as RootHeatmapStickyLabels } from '../../../lyra.js';
import { setMatrixData, setCalendarData, resolveTokenRgb, pixelRgb, expectCloseRgb } from '../../../../test/heatmap-fixtures.js';

// Labels were painted into the same bitmap as the cells, so neither axis could be frozen: a tall
// matrix scrolled its column header out of view and the only workaround was a light-DOM mirror row
// that had to hardcode the gutter width and cell size (mutually exclusive with row-label-width
// ="auto"). `sticky-labels` paints the bands into their own layers instead.
describe('matrix frozen label bands (sticky-labels)', () => {
  const LONG = 'Bosnia and Herzegovina';
  const LONGER = 'The United Kingdom of Great Britain and Northern Ireland';

  async function matrixWith(
    attrs: Record<string, string> = {},
    rowLabels: readonly string[] = ['a', 'b'],
  ): Promise<LyraHeatmap> {
    const el = (await fixture(html`<lr-heatmap cell-size="20"></lr-heatmap>`)) as LyraHeatmap;
    for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
    setMatrixData(el, {
      rowLabels: [...rowLabels],
      colLabels: ['x', 'y'],
      values: rowLabels.map((_label, r) => [r, r + 1]),
    });
    await el.updateComplete;
    await aTimeout(0);
    return el;
  }

  const part = (el: LyraHeatmap, name: string): HTMLElement | null =>
    el.shadowRoot!.querySelector<HTMLElement>(`[part="${name}"]`);

  const bandBox = (el: LyraHeatmap, name: string): { w: number; h: number } => {
    const band = part(el, name) as HTMLCanvasElement | null;
    if (!band) throw new Error(`missing frozen band: ${name}`);
    return { w: parseFloat(band.style.width), h: parseFloat(band.style.height) };
  };

  it('defaults to none and renders neither a scrollport nor a frozen band (unset regression)', async () => {
    const el = await matrixWith();
    expect(el.stickyLabels).to.equal('none');
    expect(
      part(el, 'grid') === null,
      'no scroll container is introduced for an existing consumer',
    ).to.be.true;
    expect(el.shadowRoot!.querySelectorAll('canvas').length, 'one canvas, as before').to.equal(1);
    expect(part(el, 'canvas')!.parentElement!.getAttribute('part')).to.equal('base');
    expect(
      part(el, 'tooltip')!.parentElement!.getAttribute('part'),
      'the tooltip only moves into the scrollport that the frozen modes introduce',
    ).to.equal('base');
  });

  it('freezes the row gutter at exactly the painted padLeft under sticky-labels="rows"', async () => {
    const el = await matrixWith({ 'sticky-labels': 'rows', 'row-label-width': '140' });
    const canvas = part(el, 'canvas') as HTMLCanvasElement;
    const band = bandBox(el, 'row-labels');
    expect(el.matrixGeometry!.padLeft).to.equal(140);
    expect(band.w, 'the frozen gutter is exactly the painted gutter').to.equal(140);
    expect(band.h, 'it spans the full grid height, so it scrolls vertically with the rows').to.equal(
      parseFloat(canvas.style.height),
    );
    expect(part(el, 'col-labels') === null, 'only the requested axis is frozen').to.be.true;
    const bandStyle = getComputedStyle(part(el, 'row-labels')!);
    expect(bandStyle.position, 'a band that is not sticky is not frozen at all').to.equal('sticky');
    expect(bandStyle.left, 'frozen against the physical left, where the gutter is painted').to.equal(
      '0px',
    );
  });

  it('freezes the column band at exactly the painted padTop under sticky-labels="cols"', async () => {
    const el = await matrixWith({ 'sticky-labels': 'cols', 'col-label-height': '48' });
    const canvas = part(el, 'canvas') as HTMLCanvasElement;
    const band = bandBox(el, 'col-labels');
    expect(el.matrixGeometry!.padTop).to.equal(48);
    expect(band.h).to.equal(48);
    expect(band.w, 'it spans the full grid width, so it scrolls horizontally with the columns').to.equal(
      parseFloat(canvas.style.width),
    );
    expect(part(el, 'row-labels') === null).to.be.true;
  });

  it('freezes both axes at once under sticky-labels="both"', async () => {
    const el = await matrixWith({ 'sticky-labels': 'both' });
    expect(part(el, 'grid'), 'the bands need a scrollport to stick to').to.not.equal(null);
    expect(bandBox(el, 'row-labels').w).to.equal(el.matrixGeometry!.padLeft);
    expect(bandBox(el, 'col-labels').h).to.equal(el.matrixGeometry!.padTop);
  });

  it('follows a row-label-width="auto" re-resolution instead of a hardcoded gutter', async () => {
    const el = await matrixWith({ 'sticky-labels': 'rows', 'row-label-width': 'auto' }, [LONG]);
    const first = el.matrixGeometry!.padLeft;
    expect(first, 'the measured gutter grew past the built-in 60').to.be.greaterThan(60);
    expect(bandBox(el, 'row-labels').w).to.equal(first);

    setMatrixData(el, { rowLabels: [LONGER], values: [[1, 2]] });
    await el.updateComplete;
    await aTimeout(0);
    const second = el.matrixGeometry!.padLeft;
    expect(second, 'a longer label re-resolves the gutter').to.be.greaterThan(first);
    expect(
      bandBox(el, 'row-labels').w,
      'the frozen band tracks the re-resolution, so auto and a frozen axis are not exclusive',
    ).to.equal(second);
  });

  it('keeps each band pixel-aligned with the cell canvas', async () => {
    const el = await matrixWith({ 'sticky-labels': 'both' });
    const canvas = (part(el, 'canvas') as HTMLCanvasElement).getBoundingClientRect();
    const row = part(el, 'row-labels')!.getBoundingClientRect();
    const col = part(el, 'col-labels')!.getBoundingClientRect();
    expect(row.left, 'row band shares the canvas origin').to.be.closeTo(canvas.left, 0.5);
    expect(row.top).to.be.closeTo(canvas.top, 0.5);
    expect(col.left).to.be.closeTo(canvas.left, 0.5);
    expect(col.top, 'column band shares the canvas origin').to.be.closeTo(canvas.top, 0.5);
  });

  // Silently-inert CSS looks exactly like working CSS, and `position: sticky` inside a container
  // that turns out not to be a scrollport is the classic case -- so scroll it for real and compare
  // rendered boxes, rather than trusting the computed `position` the test above reads.
  it('holds each band in place while the cells scroll out from under it', async () => {
    const el = (await fixture(html`<lr-heatmap
      cell-size="40"
      sticky-labels="both"
      style="inline-size: 240px; --lr-heatmap-grid-max-block-size: 120px"
    ></lr-heatmap>`)) as LyraHeatmap;
    const labels = Array.from({ length: 10 }, (_value, index) => `n${index}`);
    setMatrixData(el, {
      rowLabels: labels,
      colLabels: labels,
      values: labels.map((_row, r) => labels.map((_col, c) => r + c)),
    });
    await el.updateComplete;
    await aTimeout(0);

    const grid = part(el, 'grid')!;
    const canvas = part(el, 'canvas') as HTMLCanvasElement;
    const rowBand = part(el, 'row-labels')!;
    const colBand = part(el, 'col-labels')!;
    expect(grid.scrollHeight, 'the fixture must actually overflow both axes').to.be.greaterThan(
      grid.clientHeight,
    );
    expect(grid.scrollWidth).to.be.greaterThan(grid.clientWidth);

    grid.scrollTop = 100;
    grid.scrollLeft = 120;
    await aTimeout(0);

    const port = grid.getBoundingClientRect();
    const canvasBox = canvas.getBoundingClientRect();
    expect(canvasBox.top, 'the cells really did scroll').to.be.lessThan(port.top - 50);
    expect(canvasBox.left).to.be.lessThan(port.left - 50);
    expect(
      colBand.getBoundingClientRect().top,
      'the column band stays at the top of the scrollport',
    ).to.be.closeTo(port.top, 1);
    expect(
      rowBand.getBoundingClientRect().left,
      'the row gutter stays at the inline-start edge of the scrollport',
    ).to.be.closeTo(port.left, 1);
    expect(
      rowBand.getBoundingClientRect().top,
      'but the gutter still scrolls vertically, so each label keeps its own row',
    ).to.be.closeTo(canvasBox.top, 1);
    expect(
      colBand.getBoundingClientRect().left,
      'and the band still scrolls horizontally, so each label keeps its own column',
    ).to.be.closeTo(canvasBox.left, 1);
  });

  it('repaints the bands when a redraw changes the geometry', async () => {
    const el = await matrixWith({ 'sticky-labels': 'both' });
    expect(bandBox(el, 'col-labels').w).to.equal(el.matrixGeometry!.padLeft + 2 * 20);
    el.setAttribute('cell-size', '40');
    await el.updateComplete;
    await aTimeout(0);
    expect(el.matrixGeometry!.cellSize).to.equal(40);
    expect(bandBox(el, 'col-labels').w).to.equal(el.matrixGeometry!.padLeft + 2 * 40);
    expect(bandBox(el, 'row-labels').h).to.equal(el.matrixGeometry!.padTop + 2 * 40);
  });

  it('paints an opaque band so the scrolled-away canvas labels cannot show through', async () => {
    const el = await matrixWith({ 'sticky-labels': 'both' });
    const band = part(el, 'col-labels') as HTMLCanvasElement;
    const ctx = band.getContext('2d')!;
    const alpha = ctx.getImageData(1, 1, 1, 1).data[3];
    expect(alpha, 'a translucent band would let two label rows overlap while scrolling').to.equal(
      255,
    );
  });

  it('stays on the physical inline-start edge under dir="rtl"', async () => {
    const wrapper = (await fixture(
      html`<div dir="rtl"><lr-heatmap cell-size="20" sticky-labels="rows"></lr-heatmap></div>`,
    )) as HTMLElement;
    const el = wrapper.querySelector('lr-heatmap') as LyraHeatmap;
    setMatrixData(el, { rowLabels: ['a', 'b'], colLabels: ['x', 'y'], values: [[1, 2], [3, 4]] });
    await el.updateComplete;
    await aTimeout(0);
    const canvas = (part(el, 'canvas') as HTMLCanvasElement).getBoundingClientRect();
    const band = part(el, 'row-labels')!.getBoundingClientRect();
    expect(
      band.left,
      'the grid keeps physical LTR geometry, so the frozen gutter stays where the labels are painted',
    ).to.be.closeTo(canvas.left, 0.5);
  });

  it('scrolls inside the component at a 320px allocation instead of overflowing it', async () => {
    const el = (await fixture(
      html`<lr-heatmap cell-size="40" sticky-labels="both" style="inline-size: 320px"></lr-heatmap>`,
    )) as LyraHeatmap;
    const colLabels = Array.from({ length: 12 }, (_value, index) => `c${index}`);
    setMatrixData(el, {
      rowLabels: ['a'],
      colLabels,
      values: [colLabels.map((_label, index) => index)],
    });
    await el.updateComplete;
    await aTimeout(0);
    const grid = part(el, 'grid')!;
    expect(grid.clientWidth, 'the scrollport is bounded by the host allocation').to.be.at.most(320);
    expect(grid.scrollWidth, 'the wide matrix scrolls inside it').to.be.greaterThan(
      grid.clientWidth,
    );
  });

  it('keeps the accessible-cells overlay inside the scrollport so cells scroll with the canvas', async () => {
    const el = await matrixWith({ 'sticky-labels': 'both', 'accessible-cells': '' });
    const cells = part(el, 'cells');
    expect(cells, 'the semantic grid still renders').to.not.equal(null);
    expect(part(el, 'grid')!.contains(cells!)).to.equal(true);
    // The overlay positions its buttons in canvas coordinates, so a wrapper that shifted its origin
    // would put every cell button somewhere the cell it describes is not.
    const overlay = cells!.getBoundingClientRect();
    const canvas = part(el, 'canvas')!.getBoundingClientRect();
    expect(overlay.left, 'the overlay keeps the canvas origin').to.be.closeTo(canvas.left, 0.5);
    expect(overlay.top).to.be.closeTo(canvas.top, 0.5);
  });

  it('is ignored in calendar mode, which has its own axes', async () => {
    const el = (await fixture(
      html`<lr-heatmap sticky-labels="both"></lr-heatmap>`,
    )) as LyraHeatmap;
    setCalendarData(el, { days: [{ date: '2024-01-01', value: 1 }] });
    await el.updateComplete;
    await aTimeout(0);
    expect(el.stickyLabels, 'the property still reports what the consumer set').to.equal('both');
    expect(part(el, 'grid') === null, 'calendar output is unchanged').to.be.true;
    expect(el.shadowRoot!.querySelectorAll('canvas').length).to.equal(1);
  });

  it('normalizes an unsupported sticky-labels value to none', async () => {
    const el = await matrixWith({ 'sticky-labels': 'diagonal' });
    expect(el.stickyLabels).to.equal('none');
    expect(el.getAttribute('sticky-labels')).to.equal('none');
    expect(part(el, 'grid') === null).to.be.true;

    el.stickyLabels = 'sideways' as unknown as LyraHeatmap['stickyLabels'];
    await el.updateComplete;
    expect(el.stickyLabels).to.equal('none');
  });

  // The hover tooltip and the keyboard focus ring are both positioned in canvas-local
  // coordinates, so a scrollport between the canvas and the host is exactly what can desynchronize
  // them from what the consumer sees. 10 x 10 cells of 40px inside a 240 x 120 window overflows
  // both axes for real.
  async function scrollingMatrix(): Promise<LyraHeatmap> {
    const el = (await fixture(html`<lr-heatmap
      cell-size="40"
      sticky-labels="both"
      style="inline-size: 240px; --lr-heatmap-grid-max-block-size: 120px"
    ></lr-heatmap>`)) as LyraHeatmap;
    const labels = Array.from({ length: 10 }, (_value, index) => `n${index}`);
    setMatrixData(el, {
      rowLabels: labels,
      colLabels: labels,
      values: labels.map((_row, r) => labels.map((_col, c) => r + c)),
    });
    await el.updateComplete;
    await aTimeout(0);
    return el;
  }

  /** Viewport box of one matrix cell, derived from the geometry the canvas was really painted
   *  with -- so the expectations below never restate the padding/cell-size arithmetic. */
  const cellBox = (el: LyraHeatmap, row: number, col: number): DOMRect => {
    const geometry = el.matrixGeometry!;
    const canvas = (part(el, 'canvas') as HTMLCanvasElement).getBoundingClientRect();
    return new DOMRect(
      canvas.left + geometry.padLeft + col * geometry.cellSize,
      canvas.top + geometry.padTop + row * geometry.cellSize,
      geometry.cellSize,
      geometry.cellSize,
    );
  };

  const hoverCell = async (el: LyraHeatmap, row: number, col: number): Promise<void> => {
    const canvas = part(el, 'canvas') as HTMLCanvasElement;
    const box = cellBox(el, row, col);
    canvas.dispatchEvent(
      new PointerEvent('pointermove', {
        clientX: box.left + box.width / 2,
        clientY: box.top + box.height / 2,
        bubbles: true,
      }),
    );
    await el.updateComplete;
    await aTimeout(0);
  };

  it('anchors the hover tooltip to the hovered cell after the scrollport has scrolled', async () => {
    const el = await scrollingMatrix();
    const grid = part(el, 'grid')!;
    grid.scrollLeft = 120;
    grid.scrollTop = 100;
    await aTimeout(0);
    await hoverCell(el, 3, 4);

    const tooltip = part(el, 'tooltip')!;
    expect(tooltip.hidden, 'sanity: the hover really landed on a cell').to.equal(false);
    expect(tooltip.textContent?.trim(), 'sanity: and on the cell this test reasons about').to.equal(
      'Row n3, Col n4: 7',
    );
    const tip = tooltip.getBoundingClientRect();
    const cell = cellBox(el, 3, 4);
    expect(
      tip.left + tip.width / 2,
      'the tooltip reads canvas-local coordinates, so a scrolled scrollport must carry it too',
    ).to.be.closeTo(cell.left + cell.width / 2, 1);
  });

  it('keeps the tooltip clear of the frozen bands and inside the scrolled window', async () => {
    const el = await scrollingMatrix();
    const grid = part(el, 'grid')!;
    grid.scrollLeft = 120;
    grid.scrollTop = 100;
    await aTimeout(0);
    // Row 3 / column 3 is the first cell clear of both frozen bands at this offset: a tooltip
    // drawn above it lands under the opaque column band, and one centred on it runs off the
    // inline-start edge -- and `overflow: auto` on the scrollport clips whatever leaves it.
    await hoverCell(el, 3, 3);

    const geometry = el.matrixGeometry!;
    const port = grid.getBoundingClientRect();
    const tip = part(el, 'tooltip')!.getBoundingClientRect();
    expect(
      tip.width,
      'sanity: the label fits the band-free window, so containment is a real claim',
    ).to.be.lessThan(port.width - geometry.padLeft);
    expect(
      tip.top,
      'a tooltip under the opaque frozen column band is as invisible as a clipped one',
    ).to.be.at.least(port.top + geometry.padTop - 0.5);
    expect(tip.left, 'and one under the frozen row gutter likewise').to.be.at.least(
      port.left + geometry.padLeft - 0.5,
    );
    expect(tip.bottom, 'the scrollport clips anything past its block end').to.be.at.most(
      port.bottom + 0.5,
    );
    expect(tip.right, 'and anything past its inline end').to.be.at.most(port.right + 0.5);
  });

  it('keeps an unfrozen edge cell tooltip inside the host instead of hanging past it', async () => {
    const el = (await fixture(html`<lr-heatmap
      cell-size="40"
      style="inline-size: 320px"
    ></lr-heatmap>`)) as LyraHeatmap;
    const labels = Array.from({ length: 6 }, (_value, index) => `n${index}`);
    setMatrixData(el, {
      rowLabels: labels,
      colLabels: labels,
      values: labels.map((_row, r) => labels.map((_col, c) => r + c)),
    });
    el.cellText = (_pos, value) => `Long caption for cell value ${value}`;
    await el.updateComplete;
    await aTimeout(0);
    const base = part(el, 'base')!.getBoundingClientRect();
    const boxes: Record<string, boolean> = {};
    for (const col of [0, 5]) {
      await hoverCell(el, 0, col);
      await aTimeout(0);
      await el.updateComplete;
      const tip = part(el, 'tooltip')!.getBoundingClientRect();
      boxes[`col${col}`] =
        tip.width < base.width &&
        tip.left >= base.left - 0.5 &&
        tip.right <= base.right + 0.5 &&
        tip.top >= base.top - 0.5;
    }
    expect(boxes).to.deep.equal({ col0: true, col5: true });
  });

  it('scrolls the keyboard-focused cell into the scrollport, and stays axe-clean there', async () => {
    const el = await scrollingMatrix();
    const grid = part(el, 'grid')!;
    const canvas = part(el, 'canvas') as HTMLCanvasElement;
    canvas.focus();
    // The first ArrowRight only adopts the first interactive cell, so nine presses land on column
    // 8 -- 380..420px along a window 240px wide that has never scrolled.
    for (let index = 0; index < 9; index++) {
      canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      await el.updateComplete;
    }
    for (let index = 0; index < 8; index++) {
      canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
      await el.updateComplete;
    }
    await aTimeout(0);

    const geometry = el.matrixGeometry!;
    const cellLeft = geometry.padLeft + 8 * geometry.cellSize;
    const cellTop = geometry.padTop + 8 * geometry.cellSize;
    // The painted cell box, which is what the focus ring is drawn inside: matrix cells keep a 1px
    // separator, so a cell occupies `cellSize - 1` of its own pitch.
    const painted = geometry.cellSize - 1;
    expect(
      grid.scrollLeft,
      'the canvas calls preventDefault() on the arrows, so nothing else can reveal the cell',
    ).to.be.greaterThan(0);
    expect(
      grid.scrollLeft + geometry.padLeft,
      'the focused cell never hides under the frozen row gutter',
    ).to.be.at.most(cellLeft);
    expect(
      grid.scrollLeft + grid.clientWidth,
      'nor past the inline end of the window',
    ).to.be.at.least(cellLeft + painted);
    expect(
      grid.scrollTop + geometry.padTop,
      'nor under the frozen column band',
    ).to.be.at.most(cellTop);
    expect(
      grid.scrollTop + grid.clientHeight,
      'nor past the block end of the window',
    ).to.be.at.least(cellTop + painted);
    await expect(el).to.be.accessible();
  });

  // Scrolling forward only ever has to clear the *end* edges of the window; arrowing back towards
  // the origin is what can park a cell under a frozen band, which hides it exactly as thoroughly.
  it('reveals a focused cell that would sit under a frozen band when arrowing back', async () => {
    const el = await scrollingMatrix();
    const grid = part(el, 'grid')!;
    const canvas = part(el, 'canvas') as HTMLCanvasElement;
    const arrow = async (key: string, times: number): Promise<void> => {
      for (let index = 0; index < times; index++) {
        canvas.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
        await el.updateComplete;
      }
    };
    canvas.focus();
    await arrow('ArrowRight', 9);
    await arrow('ArrowDown', 8);
    await aTimeout(0);
    expect(grid.scrollLeft, 'sanity: the grid really scrolled away from the origin').to.be.greaterThan(0);
    expect(grid.scrollTop).to.be.greaterThan(0);

    await arrow('ArrowLeft', 8);
    await arrow('ArrowUp', 8);
    await aTimeout(0);

    const geometry = el.matrixGeometry!;
    expect(
      grid.scrollLeft + geometry.padLeft,
      'cell 0 is exactly as wide as the frozen gutter, so a scroll that only clears the window edge leaves it covered',
    ).to.be.at.most(geometry.padLeft);
    expect(grid.scrollTop + geometry.padTop, 'and likewise under the frozen column band').to.be.at.most(
      geometry.padTop,
    );
  });

  it('re-exports its closed sticky-labels set from the package root', async () => {
    const el = await matrixWith({ 'sticky-labels': 'cols' });
    // A compile-level surface: tsconfig.test.json type-checks this file, so the annotation below
    // only resolves while `lyra.ts` re-exports the union -- the same package-root reachability
    // every other closed set in the library has (HeatmapMode, LyraPaginationFormat, ...).
    const fromRoot: RootHeatmapStickyLabels = el.stickyLabels;
    const everyMember: RootHeatmapStickyLabels[] = ['none', 'rows', 'cols', 'both'];
    expect(fromRoot).to.equal('cols');
    expect(everyMember).to.have.lengthOf(4);
  });

  it('hides the duplicated bands from assistive technology and stays axe-clean', async () => {
    const el = await matrixWith({ 'sticky-labels': 'both' });
    expect(part(el, 'row-labels')!.getAttribute('aria-hidden')).to.equal('true');
    expect(part(el, 'col-labels')!.getAttribute('aria-hidden')).to.equal('true');
    expect(
      part(el, 'canvas')!.getAttribute('role'),
      'the cell canvas keeps its own accessible representation',
    ).to.equal('application');
    await expect(el).to.be.accessible();
  });
});

describe('bounded heatmap fallback paths', () => {
  it('normalizes discrete midpoint, gutter, label, and sparse-cell boundaries', () => {
    const el = document.createElement('lr-heatmap') as LyraHeatmap;
    el.midpoint = 0;
    expect((el as unknown as {
      rampBucket(value: number, lo: number, hi: number, steps: number): number;
    }).rampBucket(0, -10, 10, 7)).to.equal(3);

    el.rowLabelWidth = -1;
    el.colLabelHeight = -1;
    expect((el as unknown as { matrixPadLeft: number }).matrixPadLeft).to.equal(60);
    expect((el as unknown as { matrixPadTop: number }).matrixPadTop).to.equal(20);
    expect((el as unknown as { rowYFor(index: number): number }).rowYFor(99)).to.equal(16);
    expect((el as unknown as { valueAt(pos: MatrixCellPos): number }).valueAt({ row: 99, col: 99 }))
      .to.equal(-1);

    const context = document.createElement('canvas').getContext('2d')!;
    const ellipsize = (label: string, width: number) => (
      el as unknown as {
        ellipsize(ctx: CanvasRenderingContext2D, value: string, maxWidth: number): string;
      }
    ).ellipsize(context, label, width);
    expect(ellipsize('label', 0)).to.equal('');
    const ellipsisWidth = context.measureText('…').width;
    expect(ellipsize('WW', ellipsisWidth)).to.equal('…');
    expect(ellipsize('WW', 0.1)).to.equal('');

    let detail: unknown;
    el.addEventListener('lr-cell-activate', (event) => {
      detail = (event as CustomEvent).detail;
    });
    (el as unknown as { emitCellClick(pos: MatrixCellPos): void }).emitCellClick({
      row: 99,
      col: 99,
    });
    expect(detail).to.deep.equal({ row: 99, col: 99, value: -1 });
  });

  it('paints signed negative sqrt cells in matrix and calendar modes', async () => {
    // A negative has no square root, so the cell takes the no-data fill rather than being left unpainted.
    const expectNoDataFill = async (el: LyraHeatmap, x: number, y: number): Promise<void> => {
      const ctx = (el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement).getContext('2d')!;
      const dpr = window.devicePixelRatio || 1;
      const alpha = () => ctx.getImageData(Math.round(x * dpr), Math.round(y * dpr), 1, 1).data[3]!;
      await waitUntil(() => alpha() > 0);
      expectCloseRgb(pixelRgb(ctx, x, y), resolveTokenRgb(el, '--lr-heatmap-no-data-fill'));
    };

    const matrix = (await fixture(html`<lr-heatmap scale="sqrt"></lr-heatmap>`)) as LyraHeatmap;
    matrix.domain = [-1, 1];
    matrix.data = {
      kind: 'matrix',
      rowLabels: ['row'],
      colLabels: ['column'],
      values: [[-1]],
    };
    await matrix.updateComplete;
    await expectNoDataFill(matrix, 62, 22);
    (matrix as unknown as { focusedCell: MatrixCellPos | null }).focusedCell = { row: 0, col: 0 };
    await matrix.updateComplete;
    await expectNoDataFill(matrix, 62, 22);

    const calendar = (await fixture(html`<lr-heatmap scale="sqrt"></lr-heatmap>`)) as LyraHeatmap;
    calendar.domain = [-1, 1];
    calendar.data = {
      kind: 'calendar',
      days: [{ date: '2026-08-21', value: -1 }],
    };
    await calendar.updateComplete;
    const { padLeft, padTop, cellSize, cellGapY } = calendar.calendarGeometry!;
    // 2026-08-21 is a Friday: weekday row 5 of the Sunday-first week 0.
    const y = padTop + 5 * (cellSize + cellGapY) + 2;
    await expectNoDataFill(calendar, padLeft + 2, y);
    const position = (calendar as unknown as {
      cachedCalendarGrid: { cells: CalendarCellPos[] };
    }).cachedCalendarGrid.cells[0]!;
    (calendar as unknown as { focusedCell: CalendarCellPos | null }).focusedCell = position;
    await calendar.updateComplete;
    await expectNoDataFill(calendar, padLeft + 2, y);
  });

  it('restores accessible focus when identity disappears or a stored cell leaves the grid', async () => {
    const el = (await fixture(html`<lr-heatmap></lr-heatmap>`)) as LyraHeatmap;
    el.data = {
      kind: 'matrix',
      rowLabels: ['row'],
      colLabels: ['column'],
      values: [[1]],
    };
    el.accessibleCells = true;
    await el.updateComplete;
    const cell = el.shadowRoot!.querySelector<HTMLElement>('[part="cell"]')!;
    cell.focus();
    delete cell.dataset['cellIdentity'];
    el.data = {
      kind: 'matrix',
      rowLabels: ['row'],
      colLabels: ['column'],
      values: [[2]],
    };
    await el.updateComplete;
    await aTimeout(0);

    el.accessibleCells = false;
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector<HTMLCanvasElement>('[part="canvas"]')!;
    (el as unknown as { focusedCell: MatrixCellPos | null }).focusedCell = { row: 99, col: 99 };
    canvas.focus();
    el.accessibleCells = true;
    await el.updateComplete;
    await aTimeout(0);
    expect((el as unknown as { focusedCell: MatrixCellPos | null }).focusedCell).to.deep.equal({
      row: 0,
      col: 0,
    });
  });

  it('measures a rendered tooltip without an owner window and tolerates a missing band context', async () => {
    const el = (await fixture(html`<lr-heatmap sticky-labels="both"></lr-heatmap>`)) as LyraHeatmap;
    el.data = {
      kind: 'matrix',
      rowLabels: ['row'],
      colLabels: ['column'],
      values: [[1]],
    };
    (el as unknown as { hoverCell: MatrixCellPos | null }).hoverCell = { row: 0, col: 0 };
    await el.updateComplete;

    const canvas = document.createElement('canvas');
    const originalGetContext = canvas.getContext.bind(canvas);
    canvas.getContext = (() => null) as typeof canvas.getContext;
    expect(() => (
      el as unknown as {
        paintFrozenBand(
          target: HTMLCanvasElement,
          width: number,
          height: number,
          dpr: number,
          backdrop: string,
          paint: (context: CanvasRenderingContext2D) => void,
        ): void;
      }
    ).paintFrozenBand(canvas, 10, 10, 1, '#fff', () => undefined)).to.not.throw();
    canvas.getContext = originalGetContext as typeof canvas.getContext;

    const detachedDocument = document.implementation.createHTMLDocument('heatmap-ownerless');
    detachedDocument.adoptNode(el);
    expect(detachedDocument.defaultView).to.equal(null);
    const root = el.shadowRoot!;
    if (!root.querySelector('[part="grid"]')) {
      const grid = detachedDocument.createElement('div');
      grid.setAttribute('part', 'grid');
      root.append(grid);
    }
    let tooltip = root.querySelector<HTMLElement>('[part="tooltip"]');
    if (!tooltip) {
      tooltip = detachedDocument.createElement('div');
      tooltip.setAttribute('part', 'tooltip');
      root.append(tooltip);
    }
    tooltip.hidden = false;
    expect(() => (el as unknown as { measureTooltip(): void }).measureTooltip()).to.not.throw();
    document.adoptNode(el);
    el.remove();
  });

  it('falls back once when a fresh owner document cannot create a canvas context', () => {
    const owner = document.implementation.createHTMLDocument('heatmap-no-canvas');
    const createElement = owner.createElement.bind(owner);
    owner.createElement = ((name: string, options?: ElementCreationOptions) => {
      const element = createElement(name, options);
      if (name === 'canvas') {
        (element as HTMLCanvasElement).getContext = (() => null) as typeof HTMLCanvasElement.prototype.getContext;
      }
      return element;
    }) as typeof owner.createElement;
    const originalWarn = console.warn;
    const warnings: unknown[][] = [];
    console.warn = (...args: unknown[]) => warnings.push(args);
    try {
      expect(resolveRgb('red', '#123456', owner)).to.deep.equal([18, 52, 86, 1]);
      expect(resolveRgb('blue', '#123456', owner)).to.deep.equal([18, 52, 86, 1]);
      expect(warnings).to.have.length(1);
    } finally {
      console.warn = originalWarn;
    }
  });

  it('falls back to the base focus target when the accessible grid becomes empty', async () => {
    const el = (await fixture(html`<lr-heatmap></lr-heatmap>`)) as LyraHeatmap;
    el.data = {
      kind: 'matrix',
      rowLabels: [],
      colLabels: [],
      values: [],
    };
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector<HTMLCanvasElement>('[part="canvas"]')!;
    (el as unknown as { focusedCell: MatrixCellPos | null }).focusedCell = { row: 5, col: 5 };
    canvas.focus();
    el.accessibleCells = true;
    await el.updateComplete;
    await aTimeout(0);
    expect((el as unknown as { focusedCell: MatrixCellPos | null }).focusedCell).to.equal(null);
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.contain('base');
  });
});

describe("retired lr-cell-click event", () => {
  const matrixHeatmap = async (): Promise<LyraHeatmap> => {
    const el = (await fixture(html`<lr-heatmap cell-size="22"></lr-heatmap>`)) as LyraHeatmap;
    setMatrixData(el, { rowLabels: ["Mon", "Tue"] });
    setMatrixData(el, { colLabels: ["0h", "1h"] });
    setMatrixData(el, {
      values: [
        [3, 7],
        [1, 2],
      ],
    });
    await el.updateComplete;
    return el;
  };
  const clickCell = (el: LyraHeatmap): void => {
    const canvas = el.shadowRoot!.querySelector("canvas") as HTMLCanvasElement;
    const rect = canvas.getBoundingClientRect();
    canvas.dispatchEvent(
      new MouseEvent("click", {
        clientX: rect.left + 60 + 11,
        clientY: rect.top + 20 + 33,
        bubbles: true,
      })
    );
  };

  it("emits only lr-cell-activate with the activated cell detail", async () => {
    const el = await matrixHeatmap();
    const order: string[] = [];
    const events: CustomEvent[] = [];
    for (const type of ["lr-cell-activate", "lr-cell-click"]) {
      el.addEventListener(type, (e) => {
        order.push(type);
        events.push(e as CustomEvent);
      });
    }
    clickCell(el);
    expect(order).to.deep.equal(["lr-cell-activate"]);
    expect(events[0]!.detail).to.deep.equal({ row: 1, col: 0, value: 1 });
    expect(events.map((e) => [e.bubbles, e.composed, e.cancelable])).to.deep.equal([
      [true, true, false],
    ]);
  });

  it("does not notify a retired event listener", async () => {
    const el = await matrixHeatmap();
    let detail: unknown;
    el.addEventListener("lr-cell-click", (e) => (detail = (e as CustomEvent).detail));
    clickCell(el);
    expect(detail).to.equal(undefined);
  });
});

describe("tooltip colors and retired token isolation", () => {
  const tooltipColor = async (style: string): Promise<string> => {
    const el = (await fixture(html`<lr-heatmap style=${style}></lr-heatmap>`)) as LyraHeatmap;
    const tooltip = el.shadowRoot!.querySelector('[part="tooltip"]') as HTMLElement;
    return getComputedStyle(tooltip).color;
  };

  it("ignores the retired tooltip token while canonical color paints", async () => {
    expect(await tooltipColor("--lr-heatmap-tooltip-color: rgb(1, 2, 3)")).to.equal("rgb(1, 2, 3)");
    expect(await tooltipColor("--lr-heatmap-tooltip-text: rgb(4, 5, 6)")).to.equal(await tooltipColor(""));
    expect(
      await tooltipColor("--lr-heatmap-tooltip-color: rgb(1, 2, 3); --lr-heatmap-tooltip-text: rgb(4, 5, 6)")
    ).to.equal("rgb(1, 2, 3)");
    expect(await tooltipColor("")).to.equal(await tooltipColor("--lr-heatmap-tooltip-color: var(--lr-color-text)"));
  });
});
