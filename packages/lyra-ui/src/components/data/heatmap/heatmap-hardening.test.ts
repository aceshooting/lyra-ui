import { aTimeout, expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import type { ReactiveController, ReactiveControllerHost } from 'lit';
import '../../lr-heatmap.js';
import type { LyraHeatmap } from '../../lr-heatmap.js';
import type { HeatmapCalendarData, HeatmapMatrixData, HeatmapSelectedCell, HeatmapSelectionChangeDetail } from './heatmap-model.js';
import type { HeatmapSourceCell, LyraHeatmapMatrixSource, LyraHeatmapMatrixViewport, LyraHeatmapTile } from './heatmap-matrix-source.js';
import { HeatmapMatrixSourceController } from './heatmap-matrix-source-controller.js';
import { hitTestMatrix } from './heatmap-grid-navigation.js';
import { midpointAlpha, midpointBucket } from './heatmap-scale.js';
import { hexToRgb, resolveRgb } from './heatmap-colors.js';
import { getScratchCtx } from '../../../internal/canvas.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { captureDevWarnings } from '../../../../test/expected-dev-warnings.js';
import { LYRA_DEFAULT_STRINGS, registerLyraLocale } from '../../../internal/localization.js';

const matrix: HeatmapMatrixData = {
  kind: 'matrix',
  rowLabels: ['Monday', 'Tuesday'],
  colLabels: ['Morning', 'Noon', 'Evening'],
  values: [[1, 2, 3], [4, 5, 6]],
};

function grid(rows: number, cols: number): HeatmapMatrixData {
  return {
    kind: 'matrix',
    rowLabels: Array.from({ length: rows }, (_, row) => `R${row}`),
    colLabels: Array.from({ length: cols }, (_, col) => `C${col}`),
    values: Array.from({ length: rows }, (_, row) => Array.from({ length: cols }, (_, col) => row * cols + col + 1)),
  };
}

function calendar(count: number): HeatmapCalendarData {
  const start = Date.UTC(2024, 0, 1);
  return {
    kind: 'calendar',
    days: Array.from({ length: count }, (_, index) => ({
      date: new Date(start + index * 86_400_000).toISOString().slice(0, 10),
      value: index + 1,
    })),
  };
}

const root = (el: LyraHeatmap): ShadowRoot => el.shadowRoot!;
const part = <T extends Element = HTMLElement>(el: LyraHeatmap, selector: string): T | null => root(el).querySelector<T>(selector);
type Internals = Record<string, unknown>;
const internals = (el: LyraHeatmap): Internals => el as unknown as Internals;
const activeKey = (el: LyraHeatmap): string | undefined => (root(el).activeElement as HTMLElement | null)?.dataset['cellKey'];

function describedIds(control: Element): string[] {
  const reflected = (control as Element & { ariaDescribedByElements?: readonly Element[] | null }).ariaDescribedByElements;
  return [...(reflected ?? [])].map((element) => element.id);
}
const supportsElementReflection = 'ariaDescribedByElements' in Element.prototype;

function matrixSource(rows: number, cols: number) {
  const reads: [number, number][] = [];
  const source: LyraHeatmapMatrixSource = {
    revision: 1, rowCount: rows, columnCount: cols, domain: { min: 0, max: rows * cols },
    query(request) {
      const { rowStart, rowEnd, columnStart, columnEnd } = request;
      const tiles: LyraHeatmapTile[] = [];
      for (let row = rowStart; row < rowEnd; row++) {
        for (let col = columnStart; col < columnEnd; col++) {
          const value = row * cols + col;
          tiles.push({ rowStart: row, rowEnd: row + 1, columnStart: col, columnEnd: col + 1, count: 1, validCount: 1, min: value, max: value, sum: value });
        }
      }
      return tiles;
    },
    getCell(row, col) {
      reads.push([row, col]);
      return { value: row * cols + col, rowLabel: `Row ${row}`, columnLabel: `Column ${col}` };
    },
  };
  return { source, reads };
}

async function sourceReady(el: LyraHeatmap): Promise<void> {
  await waitUntil(() => el.exportData('csv') !== '' &&
    part(el, '[part="base"]')?.getAttribute('aria-busy') === 'false', 'matrix tiles are ready');
  await el.updateComplete;
}

function controllerOf(el: LyraHeatmap): HeatmapMatrixSourceController {
  return internals(el)['matrixController'] as HeatmapMatrixSourceController;
}

afterEach(async () => resetMouse());

describe('lr-heatmap hardening: calendar geometry', () => {
  it('repaints a calendar when cellGapX and cellGapY are explicitly set to their matrix default of 1', async () => {
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap .data=${calendar(35)}></lr-heatmap>`);
    await waitUntil(() => el.calendarGeometry !== undefined, 'first calendar draw');
    expect([el.calendarGeometry!.cellGapX, el.calendarGeometry!.cellGapY]).to.deep.equal([2, 2]);
    // wait-reason: let the initial resize-observer delivery settle, so only the assignment itself
    // can repaint.
    await aTimeout(100);
    el.cellGapX = 1;
    el.cellGapY = 1;
    await el.updateComplete;
    await nextFrame();
    expect([el.calendarGeometry!.cellGapX, el.calendarGeometry!.cellGapY]).to.deep.equal([1, 1]);
  });

  it('keeps a fitted calendar within its host when an explicit cellGapX exceeds the default cell', async () => {
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap style="display:block;width:300px" fit-to-width cell-gap-x="20"
      .data=${calendar(35)}></lr-heatmap>`);
    await waitUntil(() => el.calendarGeometry !== undefined, 'first calendar draw');
    const canvas = part<HTMLCanvasElement>(el, '[part="canvas"]')!;
    expect(el.calendarGeometry!.cellGapX).to.equal(20);
    expect(Number.parseFloat(canvas.style.width)).to.be.at.most(el.clientWidth + 0.5);
  });

  it('labels Monday, Wednesday and Friday on an empty calendar', async () => {
    const painted: string[] = [];
    const fillText = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (this: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth?: number) {
      painted.push(String(text));
      return maxWidth === undefined ? fillText.call(this, text, x, y) : fillText.call(this, text, x, y, maxWidth);
    };
    try {
      const el = await fixture<LyraHeatmap>(html`<lr-heatmap locale="en" .data=${{ kind: 'calendar', days: [] }}></lr-heatmap>`);
      await waitUntil(() => el.calendarGeometry !== undefined, 'first calendar draw');
      expect(painted).to.include.members(['Mon', 'Wed', 'Fri']);
      expect(painted).to.not.include.members(['Sun', 'Tue']);
    } finally {
      CanvasRenderingContext2D.prototype.fillText = fillText;
    }
  });

  it('keeps the auto row-label gutter at its 60px floor on a narrow host', async () => {
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap style="display:block;width:100px" row-label-width="auto"
      .data=${{ ...matrix, rowLabels: ['A very long weekday label', 'Another long label'] }}></lr-heatmap>`);
    await waitUntil(() => el.matrixGeometry !== undefined, 'first matrix draw');
    expect(el.matrixGeometry!.padLeft).to.equal(60);
  });

  it('reflects only valid row-label widths', async () => {
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap .data=${matrix}></lr-heatmap>`);
    for (const value of [-1, Number.NaN, 'bad', null]) {
      el.rowLabelWidth = 84;
      await el.updateComplete;
      el.rowLabelWidth = value as unknown as number;
      await el.updateComplete;
      expect(el.hasAttribute('row-label-width'), String(value)).to.equal(false);
    }
  });
});

describe('lr-heatmap hardening: labels and descriptions', () => {
  it('falls back to the localized value label when the value-label attribute is removed', async () => {
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap value-label="Load" .data=${matrix}></lr-heatmap>`);
    expect(el.getAttribute('aria-label')).to.contain('Load range');
    el.removeAttribute('value-label');
    await el.updateComplete;
    expect(el.getAttribute('aria-label')).to.contain('cells, value range');
    expect(part(el, '[part="legend-value-label"]')!.textContent).to.equal('value');
  });

  it('formats the source domain with valueFormatter and keeps an empty valueLabel literal', async () => {
    const { source } = matrixSource(4, 4);
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap style="width:320px" value-label=""
      .valueFormatter=${(value: number) => `${value} u`} .matrixSource=${source}></lr-heatmap>`);
    await sourceReady(el);
    const summary = part(el, '[part="source-summary"]')!.textContent!;
    expect(summary).to.contain('cells,  range 0 u–16 u');
  });

  it('rejects non-integer selectedCell coordinates in the accessible name', async () => {
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap .data=${matrix}></lr-heatmap>`);
    for (const selectedCell of [{ row: 0.5, col: 0 }, { row: Number.NaN, col: 1 }, { row: 1, col: 1.25 }]) {
      el.selectedCell = selectedCell;
      await el.updateComplete;
      expect(el.getAttribute('aria-label'), JSON.stringify(selectedCell)).to.not.contain('Selected');
    }
    el.selectedCell = { row: 1, col: 1 };
    await el.updateComplete;
    expect(el.getAttribute('aria-label')).to.contain('Selected');
  });

  it('keeps internal descriptions beside a host aria-describedby on every role owner', async function () {
    if (!supportsElementReflection) this.skip();
    const wrap = await fixture<HTMLElement>(html`<div><p id="ext-note">External note</p><p id="ext-other">Other</p>
      <lr-heatmap aria-describedby="ext-note" description="Internal detail" .data=${matrix}></lr-heatmap></div>`);
    const el = wrap.querySelector<LyraHeatmap>('lr-heatmap')!;
    await el.updateComplete;
    await nextFrame();
    const canvas = part(el, '[part="canvas"]')!;
    expect(describedIds(canvas)).to.include.members(['ext-note', 'description']);
    el.accessibleCells = true;
    await el.updateComplete;
    await nextFrame();
    const cells = part(el, '[part="cells"]')!;
    expect(describedIds(cells)).to.include.members(['ext-note', 'description']);
    expect(describedIds(part(el, '[part="canvas"]')!)).to.not.include('ext-note');
    el.setAttribute('aria-describedby', 'ext-other');
    await el.updateComplete;
    await nextFrame();
    expect(describedIds(cells)).to.include.members(['ext-other', 'description']);
    expect(describedIds(cells)).to.not.include('ext-note');
  });

  it('forwards a host aria-describedby and the keyboard help to the source exact window', async function () {
    if (!supportsElementReflection) this.skip();
    const { source } = matrixSource(4, 4);
    const wrap = await fixture<HTMLElement>(html`<div><p id="ext-note">External note</p>
      <lr-heatmap style="width:320px" accessible-cells aria-describedby="ext-note" .matrixSource=${source}></lr-heatmap></div>`);
    const el = wrap.querySelector<LyraHeatmap>('lr-heatmap')!;
    await sourceReady(el);
    await waitUntil(() => part(el, '[part="source-exact-window"] [part="cell"]') !== null, 'exact window renders');
    await nextFrame();
    expect(describedIds(part(el, '[part="source-exact-window"]')!)).to.include.members(['ext-note', 'source-help']);
  });
});

describe('lr-heatmap hardening: hostile input', () => {
  it('renders an empty grid for a null, throwing or revoked data record', async () => {
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap accessible-cells .data=${matrix}></lr-heatmap>`);
    const revocable = Proxy.revocable({}, {});
    revocable.revoke();
    const throwing = Object.defineProperty({}, 'kind', { get() { throw new Error('hostile kind'); } });
    for (const data of [null, revocable.proxy, throwing]) {
      el.data = data as unknown as HeatmapMatrixData;
      await el.updateComplete;
      expect(root(el).querySelectorAll('[part="cell"]').length).to.equal(0);
      el.data = matrix;
      await el.updateComplete;
      expect(root(el).querySelectorAll('[part="cell"]').length).to.equal(6);
    }
  });

  it('ignores malformed decoration collections and domains', async () => {
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap .data=${matrix}></lr-heatmap>`);
    const assign = async (name: string, value: unknown): Promise<void> => {
      (el as unknown as Record<string, unknown>)[name] = value;
      await el.updateComplete;
      await nextFrame();
    };
    await assign('annotations', { length: 2 });
    await assign('legendStops', 5);
    await assign('colorSteps', 'red');
    await assign('domain', 5);
    await assign('domain', { 0: 1, 1: 4 });
    expect(part(el, '[part="legend-lo"]')!.textContent).to.equal('1');
    expect(el.exportData('csv').split('\r\n').length).to.equal(7);
  });

  it('falls back to locale labels when calendar label callbacks throw or return non-strings', async () => {
    const painted: string[] = [];
    const fillText = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (this: CanvasRenderingContext2D, text: string, x: number, y: number) {
      painted.push(String(text));
      return fillText.call(this, text, x, y);
    };
    try {
      const el = await fixture<LyraHeatmap>(html`<lr-heatmap locale="en" .data=${{
        ...calendar(10),
        monthLabelText: () => { throw new Error('month'); },
        weekdayLabelText: (weekday: number) => (weekday === 1 ? (42 as unknown as string) : (() => { throw new Error('weekday'); })()),
      }}></lr-heatmap>`);
      await el.updateComplete;
      await waitUntil(() => el.calendarGeometry !== undefined, 'first calendar draw');
      expect(painted).to.include.members(['Jan', 'Mon', 'Wed', 'Fri']);
      expect(painted).to.not.include('42');
    } finally {
      CanvasRenderingContext2D.prototype.fillText = fillText;
    }
  });

  it('keeps the -1 no-data sentinel for a null or degenerate domain and a non-finite midpoint', async () => {
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap .data=${{ ...matrix, values: [[-1, 2, 3], [4, 5, 6]] }}></lr-heatmap>`);
    const rows = () => el.exportData('csv').split('\r\n').length;
    expect(rows()).to.equal(6);
    for (const [name, value] of [['domain', null], ['domain', [5, 5]], ['midpoint', Number.NaN], ['midpoint', Number.POSITIVE_INFINITY]] as const) {
      el.domain = undefined;
      el.midpoint = undefined;
      (el as unknown as Record<string, unknown>)[name] = value;
      await el.updateComplete;
      expect(rows(), `${name}=${String(value)}`).to.equal(6);
    }
    el.midpoint = 0;
    await el.updateComplete;
    expect(rows()).to.equal(7);
  });

  it('bounds CSV export work by populated entries, not a hostile length', async () => {
    let reads = 0;
    const counted = <T extends object>(target: T): T => new Proxy(target, {
      getOwnPropertyDescriptor(object, key) { reads++; return Reflect.getOwnPropertyDescriptor(object, key); },
    });
    const days: unknown[] = [];
    days[0] = { date: '2024-01-01', value: 3 };
    days[2_000_000] = { date: '2024-01-02', value: 4 };
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap .data=${matrix}></lr-heatmap>`);
    el.data = { kind: 'calendar', days: counted(days) } as unknown as HeatmapCalendarData;
    reads = 0;
    expect(el.exportData('csv').split('\r\n')).to.deep.equal(['date,value', '2024-01-01,3', '2024-01-02,4']);
    expect(reads).to.be.below(100);
    el.data = { kind: 'matrix', rowLabels: ['A'], colLabels: ['B'], values: counted({ length: 5_000_000, 0: [7] }) } as unknown as HeatmapMatrixData;
    reads = 0;
    expect(el.exportData('csv').split('\r\n')).to.deep.equal(['row,column,value', 'A,B,7']);
    expect(reads).to.be.below(100);
  });
});

describe('lr-heatmap hardening: scale and colour helpers', () => {
  it('keeps midpoint ratios finite for opposite-signed extreme bounds', () => {
    const alpha = midpointAlpha(5e307, -1.7e308, 1.7e308, 1e308);
    expect(alpha).to.be.closeTo(0.1 + 0.9 * 0.5 * (2.2 / 2.7), 1e-9);
    expect(midpointBucket(5e307, -1.7e308, 1.7e308, 1e308, 7)).to.equal(2);
    expect(midpointAlpha(1.5e308, -1.7e308, 1.7e308, -1e308)).to.be.closeTo(0.1 + 0.9 * (0.5 + 0.5 * (2.5 / 2.7)), 1e-9);
  });

  it('rejects a hex digit run that does not start with the hash and bare hex-like words', async () => {
    expect(hexToRgb('12#3456')).to.equal(null);
    expect(hexToRgb('#123456')).to.deep.equal([18, 52, 86, 1]);
    const warnings = await captureDevWarnings(() => {
      expect(resolveRgb('facade', '#000000', document)).to.deep.equal([0, 0, 0, 1]);
      expect(resolveRgb('dead', '#000000', document)).to.deep.equal([0, 0, 0, 1]);
    });
    expect(warnings.length).to.equal(2);
  });

  it('resolves a CSS-wide colour step in the host scope instead of a previous scratch colour', async () => {
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap style="color: rgb(0, 128, 0)" .data=${matrix}></lr-heatmap>`);
    getScratchCtx(document)!.fillStyle = '#123456';
    el.colorSteps = ['inherit', '#ff0000'];
    await el.updateComplete;
    const resolved = el['painter']['resolvedColorSteps']();
    expect(resolved[0]).to.equal('rgb(0, 128, 0)');
  });

  it('resolves host-scoped scale tokens and repaints when that scope changes', async () => {
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap style="color: rgb(0, 128, 0); --lr-heatmap-scale-hi: currentColor" .data=${matrix}></lr-heatmap>`);
    await waitUntil(() => el.matrixGeometry !== undefined, 'first matrix draw');
    const ramp = el['painter'].colorRamp(5, getComputedStyle(el));
    expect(ramp.hiRgb).to.deep.equal([0, 128, 0, 1]);
    const signature = () => el['painter'].themeSignature();
    const before = signature();
    el.style.color = 'rgb(0, 0, 255)';
    expect(signature()).to.not.equal(before);
  });

  it('rejects a hit test against degenerate geometry', () => {
    const geometry = { rows: 2, cols: 2, padLeft: 60, padTop: 20, cellSize: 0, cellWidth: 10, cellHeight: 10, customShape: false };
    expect(hitTestMatrix(60, 20, geometry, () => true)).to.equal(null);
    expect(hitTestMatrix(70, 30, { ...geometry, cellSize: Number.NaN }, () => true)).to.equal(null);
  });
});

describe('lr-heatmap hardening: accessible focus', () => {
  it('restores focus by full-grid position when a windowed focused cell disappears', async () => {
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap accessible-cells .data=${grid(30, 30)}></lr-heatmap>`);
    internals(el)['focusedCell'] = { row: 20, col: 10 };
    await el.updateComplete;
    await focusByKeyboard(part(el, '[data-cell-key="matrix-20-10"]')!);
    el.cellInteractive = (pos) => !('row' in pos && pos.row === 20 && pos.col === 10);
    await waitUntil(() => activeKey(el) !== undefined && activeKey(el) !== 'matrix-20-10', 'focus is restored');
    expect(activeKey(el)).to.equal('matrix-20-11');
  });

  it('keeps the newest restore target across back-to-back grid refreshes', async () => {
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap accessible-cells .data=${grid(3, 4)}></lr-heatmap>`);
    internals(el)['focusedCell'] = { row: 0, col: 2 };
    await el.updateComplete;
    await focusByKeyboard(part(el, '[data-cell-key="matrix-0-2"]')!);
    const perform = internals(el)['performUpdate'] as () => void;
    el.cellInteractive = (pos) => !('row' in pos && pos.row === 0 && pos.col === 0);
    perform.call(el);
    el.cellInteractive = (pos) => !('row' in pos && pos.row === 0 && pos.col <= 1);
    perform.call(el);
    await waitUntil(() => activeKey(el) === 'matrix-0-2', 'focus stays on the surviving cell');
  });
});

describe('lr-heatmap hardening: axis selection', () => {
  async function axisHeatmap(attrs: string, data: HeatmapMatrixData = grid(3, 3)): Promise<LyraHeatmap> {
    const wrap = await fixture<HTMLElement>(html`<div></div>`);
    wrap.innerHTML = `<lr-heatmap style="display:block;width:240px;--lr-heatmap-grid-max-block-size:120px" label="Load" multiple ${attrs}></lr-heatmap>`;
    const el = wrap.querySelector<LyraHeatmap>('lr-heatmap')!;
    el.data = data;
    el.addEventListener('lr-selection-change', (event) => {
      el.selectedCells = (event as CustomEvent<HeatmapSelectionChangeDetail>).detail.selectedCells;
    });
    await waitUntil(() => root(el).querySelector('.axis-target') !== null, 'axis buttons render');
    return el;
  }

  it('paints frozen label bands beneath their own axis buttons', async () => {
    const el = await axisHeatmap('axis-selection="both" sticky-labels="both"');
    const stack = [...root(el).querySelector('.grid-stack')!.children];
    const index = (selector: string) => stack.findIndex((child) => child.matches(selector));
    const rowBand = index('[part="row-labels"]'), colBand = index('[part="col-labels"]');
    const rowTargets = index('.axis-targets[data-frozen-rows]'), colTargets = index('.axis-targets[data-frozen-cols]');
    expect(rowBand).to.be.below(rowTargets);
    expect(rowTargets).to.be.below(colBand);
    expect(colBand).to.be.below(colTargets);
    const unfrozen = await axisHeatmap('axis-selection="cols" sticky-labels="rows"');
    const columnTargets = root(unfrozen).querySelector('.axis-targets')!;
    expect(getComputedStyle(columnTargets).zIndex).to.equal('auto');
    expect(getComputedStyle(part(unfrozen, '[part="row-labels"]')!).zIndex).to.not.equal('auto');
  });

  it('keeps a pressed label border on hover and press under forced colours', async () => {
    await setForcedColors('active');
    try {
      const el = await axisHeatmap('axis-selection="cols"');
      root(el).querySelectorAll<HTMLButtonElement>('[part~="col-label"]')[1]!.click();
      await waitUntil(() => part(el, '[part~="col-label-pressed"]') !== null, 'column is pressed');
      const pressed = part<HTMLButtonElement>(el, '[part~="col-label-pressed"]')!;
      const resting = Number.parseFloat(getComputedStyle(pressed).borderTopWidth);
      await hoverUntilMatched(pressed, 'pressed label is hovered');
      expect(Number.parseFloat(getComputedStyle(pressed).borderTopWidth)).to.equal(resting);
      const other = root(el).querySelectorAll<HTMLButtonElement>('[part~="col-label"]')[0]!;
      await hoverUntilMatched(other, 'resting label is hovered');
      await sendMouse({ type: 'down' });
      try {
        await waitUntil(() => other.matches(':active'), 'label is pressed');
        expect(Number.parseFloat(getComputedStyle(other).borderTopWidth)).to.be.greaterThan(1);
      } finally {
        await sendMouse({ type: 'up' });
      }
    } finally {
      await setForcedColors('none');
    }
  });

  it('moves focus off an axis button that is removed or turned off', async () => {
    const el = await axisHeatmap('axis-selection="both"');
    await focusByKeyboard(root(el).querySelectorAll<HTMLButtonElement>('[part~="row-label"]')[2]!);
    el.data = grid(2, 3);
    await waitUntil(() => (root(el).activeElement as HTMLElement | null)?.matches('[part~="row-label"]') === true, 'focus stays on the row axis');
    expect(document.activeElement === el).to.equal(true);
    el.axisSelection = 'none';
    await waitUntil(() => root(el).activeElement?.matches('[part="canvas"]') === true, 'focus moves to the grid');
    expect(document.activeElement === el).to.equal(true);
  });

  it('does not select a hidden cell through a frozen band or a scrollbar', async () => {
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap style="display:block;width:220px;--lr-heatmap-grid-max-block-size:120px"
      sticky-labels="both" .data=${grid(20, 20)}></lr-heatmap>`);
    await waitUntil(() => el.matrixGeometry !== undefined, 'first matrix draw');
    const port = part(el, '[part="grid"]')!;
    port.scrollTo(200, 200);
    await waitUntil(() => port.scrollTop > 0 && port.scrollLeft > 0, 'grid scrolled');
    await nextFrame();
    const activations: unknown[] = [];
    el.addEventListener('lr-cell-activate', (event) => activations.push((event as CustomEvent).detail));
    const rect = port.getBoundingClientRect();
    const { padLeft, padTop } = el.matrixGeometry!;
    await sendMouse({ type: 'click', position: [Math.round(rect.left + padLeft + 15), Math.round(rect.top + padTop / 2)] });
    await sendMouse({ type: 'click', position: [Math.round(rect.left + padLeft / 2), Math.round(rect.top + padTop + 15)] });
    await aTimeout(50);
    expect(activations).to.deep.equal([]);
    await sendMouse({ type: 'click', position: [Math.round(rect.left + padLeft + 15), Math.round(rect.top + padTop + 15)] });
    await waitUntil(() => activations.length === 1, 'a visible cell still activates');
  });

  it('does not rescan axis selection for hover-only updates', async () => {
    const el = await axisHeatmap('axis-selection="both"', grid(6, 6));
    let scans = 0;
    const scan = internals(el)['axisSelectionCounts'] as () => unknown;
    internals(el)['axisSelectionCounts'] = function (this: LyraHeatmap) { scans++; return scan.call(this); };
    const canvas = part(el, '[part="canvas"]')!;
    const rect = canvas.getBoundingClientRect();
    const { padLeft, padTop, cellSize } = el.matrixGeometry!;
    for (let col = 0; col < 4; col++) {
      await sendMouse({ type: 'move', position: [Math.round(rect.left + padLeft + col * cellSize + cellSize / 2), Math.round(rect.top + padTop + cellSize / 2)] });
      await el.updateComplete;
    }
    expect(internals(el)['hoverCell'] !== null).to.equal(true);
    expect(scans).to.equal(0);
  });
});

describe('lr-heatmap hardening: matrix source', () => {
  it('syncs the colour-steps legend gradient in source mode', async () => {
    const { source } = matrixSource(4, 4);
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap style="width:320px" .colorSteps=${['#ff0000', '#0000ff']} .matrixSource=${source}></lr-heatmap>`);
    await sourceReady(el);
    expect(el.style.getPropertyValue('--lr-heatmap-color-steps-gradient')).to.contain('linear-gradient');
  });

  it('keeps a failed source visible across a resize', async () => {
    const { source } = matrixSource(4, 4);
    source.query = () => Promise.reject(new Error('offline'));
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap style="display:block;width:320px" .matrixSource=${source}></lr-heatmap>`);
    await waitUntil(() => part(el, '[part="source-error"]') !== null, 'the failure is shown');
    el.style.width = '280px';
    // wait-reason: asserting the resize redraw does NOT replace the failure, which leaves no signal
    await aTimeout(100);
    el.label = 'Resized';
    await el.updateComplete;
    expect(part(el, '[part="source-error"]') !== null).to.equal(true);
  });

  it('reads a failed source again from its retry button and keeps the focus inside', async () => {
    const { source } = matrixSource(4, 4);
    const query = source.query;
    source.query = () => Promise.reject(new Error('offline'));
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap style="display:block;width:320px" .matrixSource=${source}></lr-heatmap>`);
    await waitUntil(() => part(el, '[part="source-retry"]') !== null, 'the failure offers a retry');
    const retry = part(el, '[part="source-retry"]') as HTMLButtonElement;
    expect(retry.textContent).to.equal('Retry');
    source.query = query;
    await focusByKeyboard(retry);
    retry.click();
    await sourceReady(el);
    expect(part(el, '[part="source-error"]') === null).to.equal(true);
    expect(part(el, '[part="source-retry"]') === null).to.equal(true);
    await waitUntil(() => el.shadowRoot!.activeElement?.getAttribute('part') === 'canvas', 'focus moves to the matrix');
  });

  it('loads missing source code again from its retry button', async () => {
    const { source } = matrixSource(4, 4);
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap style="display:block;width:320px"></lr-heatmap>`);
    const loads = internals(el) as unknown as { loadSourceView(): Promise<unknown> };
    const load = loads.loadSourceView;
    loads.loadSourceView = () => Promise.reject(new Error('offline'));
    el.matrixSource = source;
    await el.updateComplete;
    loads.loadSourceView = load;
    (part(el, '[part="source-retry"]') as HTMLButtonElement).click();
    await sourceReady(el);
    expect(part(el, '[part="source-error"]') === null).to.equal(true);
  });

  it('reports a pending query after the host is revealed and after a reconnect', async () => {
    const { source } = matrixSource(4, 4);
    const query = source.query;
    let hang = false;
    // A pending query that honours cancellation, so a later request gets the permit back.
    source.query = function (request) {
      return hang
        ? new Promise<never>((_resolve, reject) => request.signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true }))
        : query.call(this, request);
    };
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap style="display:none;width:320px" .matrixSource=${source}></lr-heatmap>`);
    await el.updateComplete;
    hang = true;
    el.style.display = 'block';
    await waitUntil(() => part(el, '[part="base"]')?.getAttribute('aria-busy') === 'true', 'revealed source is busy');
    hang = false;
    el.matrixSource = { ...source };
    await sourceReady(el);
    hang = true;
    const parent = el.parentNode!;
    el.remove();
    parent.appendChild(el);
    await waitUntil(() => part(el, '[part="base"]')?.getAttribute('aria-busy') === 'true', 'reconnected source is busy');
  });

  it('normalizes hostile selectedCells in multiple source mode', async () => {
    const { source } = matrixSource(4, 4);
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap style="width:320px" multiple accessible-cells .matrixSource=${source}></lr-heatmap>`);
    await sourceReady(el);
    const details: HeatmapSelectionChangeDetail[] = [];
    el.addEventListener('lr-selection-change', (event) => details.push((event as CustomEvent<HeatmapSelectionChangeDetail>).detail));
    el.selectedCells = null as unknown as HeatmapSelectedCell[];
    await el.updateComplete;
    el.selectedCells = [null, { row: 0, col: 0, extra: 'x' }, { row: 0, col: 0 }, { row: 1.5, col: 0 }] as unknown as HeatmapSelectedCell[];
    await el.updateComplete;
    await waitUntil(() => part(el, '[data-source-row="1"][data-source-col="1"]') !== null, 'exact window renders');
    part<HTMLButtonElement>(el, '[data-source-row="1"][data-source-col="1"]')!.click();
    await waitUntil(() => details.length === 1, 'selection is proposed');
    expect(details[0]!.selectedCells).to.deep.equal([{ row: 0, col: 0 }, { row: 1, col: 1 }]);
  });

  it('paints, exposes and leaves touch scrolling to multiple source selections', async () => {
    const { source } = matrixSource(4, 4);
    const strokes: number[][] = [];
    const strokeRect = CanvasRenderingContext2D.prototype.strokeRect;
    CanvasRenderingContext2D.prototype.strokeRect = function (this: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
      strokes.push([x, y, w, h]);
      return strokeRect.call(this, x, y, w, h);
    };
    try {
      const el = await fixture<LyraHeatmap>(html`<lr-heatmap style="width:320px" multiple accessible-cells
        .selectedCells=${[{ row: 2, col: 3 }]} .matrixSource=${source}></lr-heatmap>`);
      await sourceReady(el);
      await waitUntil(() => part(el, '[part="source-exact-window"] [part="cell"]') !== null, 'exact window renders');
      const width = Number.parseFloat(part<HTMLCanvasElement>(el, '[part="canvas"]')!.style.width);
      expect(strokes.some(([x, y]) => Math.abs(x! - width * 3 / 4 - 3.5) < 0.01 && Math.abs(y! - width * 2 / 4 - 3.5) < 0.01)).to.equal(true);
      const exact = part(el, '[part="source-exact-window"]')!;
      expect(exact.getAttribute('aria-multiselectable')).to.equal('true');
      expect(getComputedStyle(exact.querySelector('[part="cell"]')!).touchAction).to.equal('auto');
    } finally {
      CanvasRenderingContext2D.prototype.strokeRect = strokeRect;
    }
  });

  for (const size of [4, 40]) {
    it(`keeps the cursor apart from a selected cell on a ${size} by ${size} overview`, async () => {
      const { source } = matrixSource(size, size);
      const el = await fixture<LyraHeatmap>(html`<lr-heatmap style="width:320px"
        .selectedCell=${{ row: 1, col: 1 }} .matrixSource=${source}></lr-heatmap>`);
      await sourceReady(el);
      controllerOf(el).cursor = await controllerOf(el).exact(1, 1);
      const strokes: number[][] = [];
      const context = part<HTMLCanvasElement>(el, '[part="canvas"]')!.getContext('2d')!;
      const strokeRect = context.strokeRect.bind(context);
      context.strokeRect = (x, y, w, h) => { strokes.push([x, y]); strokeRect(x, y, w, h); };
      el.refreshTheme();
      await waitUntil(() => strokes.length >= 2, 'both rings are painted');
      const [selected, cursor] = strokes.slice(-2);
      expect(Math.abs(selected![0]! - cursor![0]!)).to.be.at.least(3);
      expect(Math.abs(selected![1]! - cursor![1]!)).to.be.at.least(3);
    });
  }

  it('outlines overview cells without data under forced colors', async function () {
    const { source } = matrixSource(4, 4);
    const query = source.query.bind(source);
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap style="width:320px" .matrixSource=${{
      ...source,
      query: async (request: Parameters<typeof query>[0]) => (await query(request)).map((tile, index) =>
        index === 0 ? { ...tile, validCount: 0, min: null, max: null, sum: 0 } : tile),
    }}></lr-heatmap>`);
    await sourceReady(el);
    const context = part<HTMLCanvasElement>(el, '[part="canvas"]')!.getContext('2d')!;
    const strokes: number[][] = [];
    context.strokeRect = (x, y) => { strokes.push([x, y]); };
    await setForcedColors('active');
    try {
      if (!matchMedia('(forced-colors: active)').matches) this.skip();
      el.refreshTheme();
      await waitUntil(() => strokes.some(([x, y]) => x === 0.5 && y === 0.5));
    } finally {
      await setForcedColors('none');
    }
  });

  it('never makes the hidden overview canvas the accessible focus fallback', async () => {
    const { source } = matrixSource(4, 4);
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap style="width:320px" accessible-cells .matrixSource=${source}></lr-heatmap>`);
    await sourceReady(el);
    const entry = part(el, '[data-source-entry]')!;
    expect(entry.getAttribute('aria-hidden')).to.equal(null);
    expect(entry.matches('[part="source-exact-window"]')).to.equal(true);
  });

  it('rescues exact-window focus when accessible cells turn off', async () => {
    const { source } = matrixSource(4, 4);
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap style="width:320px" accessible-cells .matrixSource=${source}></lr-heatmap>`);
    await sourceReady(el);
    expect(await el.revealSourceCell(1, 1)).to.equal(true);
    expect((root(el).activeElement as HTMLElement).dataset['sourceRow']).to.equal('1');
    el.accessibleCells = false;
    await waitUntil(() => root(el).activeElement?.matches('[part="canvas"]') === true, 'focus moves to the overview');
  });

  it('does not re-render when a programmatic focus lands on the current cursor', async () => {
    const { source } = matrixSource(4, 4);
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap style="width:320px" accessible-cells .matrixSource=${source}></lr-heatmap>`);
    await sourceReady(el);
    expect(await el.revealSourceCell(1, 1)).to.equal(true);
    await el.updateComplete;
    const button = root(el).activeElement as HTMLButtonElement;
    button.blur();
    const before = internals(el)['sourceResult'];
    button.focus();
    expect(internals(el)['sourceResult']).to.equal(before);
  });

  it('keeps arrow navigation alive across unrelated keys and honours Meta+End and non-interactive edges', async () => {
    const { source } = matrixSource(6, 6);
    const getCell = source.getCell;
    source.getCell = function (row, col, request) {
      return new Promise<HeatmapSourceCell>((resolve) => setTimeout(() => resolve(getCell.call(this, row, col, request) as HeatmapSourceCell), 15));
    };
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap style="width:320px" .matrixSource=${source}
      .cellInteractive=${(pos: { col?: number }) => pos.col === 3 || pos.col === 5}></lr-heatmap>`);
    await sourceReady(el);
    const canvas = part(el, '[part="canvas"]')!;
    const cursor = () => { const value = controllerOf(el).cursor; return value ? [value.row, value.col] : null; };
    expect(await el.revealSourceCell(3, 5)).to.equal(true);
    const key = (init: KeyboardEventInit) => canvas.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, composed: true, ...init }));
    key({ key: 'ArrowLeft' });
    key({ key: 'Shift', shiftKey: true });
    await waitUntil(() => cursor()?.[1] === 3, 'navigation skips the non-interactive cell despite Shift');
    key({ key: 'ArrowRight' });
    await waitUntil(() => cursor()?.[1] === 5, 'cursor moves back');
    key({ key: 'Home' });
    await waitUntil(() => cursor()?.[1] === 3, 'Home scans inward past non-interactive edge cells');
    expect(cursor()).to.deep.equal([3, 3]);
    key({ key: 'End', metaKey: true });
    await waitUntil(() => cursor()?.[0] === 5, 'Meta+End reaches the last row');
    expect(cursor()).to.deep.equal([5, 5]);
  });

  it('does not repaint or rebuild exact cells while only the hover tooltip moves', async () => {
    const { source } = matrixSource(4, 4);
    let labels = 0;
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap style="width:320px" accessible-cells .matrixSource=${source}
      .cellText=${() => { labels++; return 'cell'; }}></lr-heatmap>`);
    await sourceReady(el);
    await waitUntil(() => part(el, '[part="source-exact-window"] [part="cell"]') !== null, 'exact window renders');
    await el.updateComplete;
    let fills = 0;
    const fillRect = CanvasRenderingContext2D.prototype.fillRect;
    CanvasRenderingContext2D.prototype.fillRect = function (this: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
      fills++;
      return fillRect.call(this, x, y, w, h);
    };
    try {
      labels = 0;
      const canvas = part(el, '[part="canvas"]')!;
      const rect = canvas.getBoundingClientRect();
      for (let step = 0; step < 4; step++) {
        canvas.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: rect.left + 10 + step * 70, clientY: rect.top + 10 }));
        await el.updateComplete;
      }
      expect(part(el, '[part="tooltip"]') !== null).to.equal(true);
      expect(fills).to.equal(0);
      expect(labels).to.equal(0);
    } finally {
      CanvasRenderingContext2D.prototype.fillRect = fillRect;
    }
  });
});

describe('lr-heatmap hardening: pinned domain input', () => {
  const ends = (el: LyraHeatmap): (string | undefined)[] =>
    ['legend-lo', 'legend-hi'].map((name) => part(el, `[part="${name}"]`)?.textContent?.trim());
  const revoked = (): unknown => {
    const handle = Proxy.revocable([0, 10], {});
    handle.revoke();
    return handle.proxy;
  };
  const throwing = (): unknown => Object.defineProperty([0, 10], 0, { get() { throw new Error('hostile bound'); } });

  it('ignores unreadable and array-like domains without data loss', async () => {
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap .data=${matrix}></lr-heatmap>`);
    for (const domain of [revoked(), throwing(), { length: 2, 0: 0, 1: 10 }, 'ab']) {
      el.domain = domain as [number, number];
      await el.updateComplete;
      expect(ends(el)).to.deep.equal(['1', '6']);
    }
  });

  it('applies the same domain rules to a matrix source', async () => {
    const { source } = matrixSource(4, 4);
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap style="width:320px" .matrixSource=${source}></lr-heatmap>`);
    await sourceReady(el);
    expect(ends(el)).to.deep.equal(['0', '16']);
    el.domain = [10, 2];
    await el.updateComplete;
    expect(ends(el), 'reversed').to.deep.equal(['2', '10']);
    for (const domain of [[5, 5], revoked(), throwing(), { length: 2, 0: 0, 1: 10 }, 'ab']) {
      el.domain = domain as [number, number];
      await el.updateComplete;
      expect(ends(el)).to.deep.equal(['0', '16']);
    }
  });
});

describe('lr-heatmap hardening: signed-data changes', () => {
  /** The absent last cell reads as -1 until a domain or midpoint declares signed data, then as NaN. */
  const sparse: HeatmapMatrixData = { kind: 'matrix', rowLabels: ['r'], colLabels: ['a', 'b', 'c'], values: [[1, 3, undefined as unknown as number]] };
  const interactive = (_pos: unknown, value: number): boolean => Number.isFinite(value);

  for (const [name, change] of [
    ['domain', (el: LyraHeatmap) => { el.domain = [0, 10]; }],
    ['midpoint', (el: LyraHeatmap) => { el.midpoint = 2; }],
  ] as const) {
    it(`refreshes the accessible cells and rescues focus when ${name} makes a cell non-interactive`, async () => {
      const el = await fixture<LyraHeatmap>(html`<lr-heatmap accessible-cells .cellInteractive=${interactive} .data=${sparse}></lr-heatmap>`);
      const keys = () => [...root(el).querySelectorAll<HTMLElement>('[part="cell"]')].map((cell) => cell.dataset['cellKey']);
      expect(keys()).to.deep.equal(['matrix-0-0', 'matrix-0-1', 'matrix-0-2']);
      await focusByKeyboard(part(el, '[data-cell-key="matrix-0-2"]')!);
      change(el);
      await waitUntil(() => activeKey(el) === 'matrix-0-1', 'focus moves to the nearest interactive cell');
      expect(keys()).to.deep.equal(['matrix-0-0', 'matrix-0-1']);
      expect(root(el).querySelectorAll('[part="cell"][tabindex="0"]').length).to.equal(1);
    });
  }

  it('drops a selected cell the signed contract makes non-interactive', async () => {
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap multiple .cellInteractive=${interactive} .data=${sparse}
      .selectedCells=${[{ row: 0, col: 1 }, { row: 0, col: 2 }]}></lr-heatmap>`);
    const count = () => el['selection'].current.size;
    expect(count()).to.equal(2);
    el.domain = [0, 10];
    await el.updateComplete;
    expect(count()).to.equal(1);
  });

  it('keeps focus and the cursor when the signed contract does not change', async () => {
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap accessible-cells .domain=${[0, 10]} .cellInteractive=${interactive} .data=${sparse}></lr-heatmap>`);
    await focusByKeyboard(part(el, '[data-cell-key="matrix-0-1"]')!);
    el.domain = [0, 20];
    await el.updateComplete;
    await aTimeout(20);
    expect(activeKey(el)).to.equal('matrix-0-1');
  });
});

describe('lr-heatmap hardening: mode transitions', () => {
  const pointer = (type: string, x: number, y: number, pointerId = 1): PointerEvent =>
    new PointerEvent(type, { bubbles: true, composed: true, cancelable: true, isPrimary: true, pointerId, button: 0, clientX: x, clientY: y });

  it('ends a plain selection drag and hover when a matrix source is assigned', async () => {
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap multiple .data=${matrix}></lr-heatmap>`);
    await waitUntil(() => el.matrixGeometry !== undefined, 'first matrix draw');
    const canvas = part(el, '[part="canvas"]')!;
    const rect = canvas.getBoundingClientRect();
    const { padLeft, padTop, cellSize } = el.matrixGeometry!;
    const x = rect.left + padLeft + cellSize / 2, y = rect.top + padTop + cellSize / 2;
    canvas.dispatchEvent(pointer('pointerdown', x, y));
    expect(el['selection']['gesture'] !== undefined).to.equal(true);
    internals(el)['hoverCell'] = { row: 0, col: 0 };
    const { source } = matrixSource(4, 4);
    el.matrixSource = source;
    await el.updateComplete;
    expect(el['selection']['gesture'] === undefined, 'gesture').to.equal(true);
    expect(internals(el)['selectionPreview'] === undefined, 'preview').to.equal(true);
    expect(internals(el)['hoverCell'], 'hover').to.equal(null);
  });

  it('drops the source tooltip when the matrix source is removed', async () => {
    const { source } = matrixSource(4, 4);
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap style="width:320px" .data=${matrix} .matrixSource=${source}></lr-heatmap>`);
    await sourceReady(el);
    const canvas = part(el, '[part="canvas"]')!;
    const rect = canvas.getBoundingClientRect();
    canvas.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: rect.left + 10, clientY: rect.top + 10 }));
    await el.updateComplete;
    expect(part(el, '[part="tooltip"]') !== null).to.equal(true);
    el.matrixSource = null;
    await el.updateComplete;
    expect(el.sourceTooltip).to.equal(null);
  });

  it('keeps the legend gradient current while the source configuration is invalid', async () => {
    const { source } = matrixSource(4, 4);
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap style="width:320px" .colorSteps=${['#ff0000', '#0000ff']} .matrixSource=${source}></lr-heatmap>`);
    await sourceReady(el);
    const gradient = () => el.style.getPropertyValue('--lr-heatmap-color-steps-gradient').replace(/\s+/g, '');
    const before = gradient();
    el.matrixReducer = 'median' as never;
    el.colorSteps = ['#00ff00', '#ffff00'];
    await el.updateComplete;
    expect(gradient()).to.not.equal(before);
    expect(gradient()).to.not.equal('');
  });

  it('leaves a press on the scrollbar of a multiple-selection grid to the browser', async () => {
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap multiple style="display:block;width:220px;--lr-heatmap-grid-max-block-size:120px"
      sticky-labels="both" .data=${grid(20, 20)}></lr-heatmap>`);
    await waitUntil(() => el.matrixGeometry !== undefined, 'first matrix draw');
    const port = part(el, '[part="grid"]')!;
    const rect = port.getBoundingClientRect();
    const inside = { x: rect.left + port.clientLeft + port.clientWidth - 4, y: rect.top + port.clientTop + port.clientHeight - 4 };
    // Just past the client box lie the scrollbars; the oversized cell canvas continues beneath them.
    for (const [x, y] of [[inside.x + 8, inside.y], [inside.x, inside.y + 8]] as const) {
      const press = pointer('pointerdown', x, y);
      port.dispatchEvent(press);
      expect(press.defaultPrevented).to.equal(false);
      expect(el['selection']['gesture'] === undefined).to.equal(true);
    }
    const press = pointer('pointerdown', inside.x, inside.y);
    port.dispatchEvent(press);
    expect(press.defaultPrevented, 'a visible cell still starts a drag').to.equal(true);
    port.dispatchEvent(pointer('pointercancel', inside.x, inside.y));
  });
});

describe('lr-heatmap hardening: matrix source rendering cost', () => {
  async function exact(): Promise<LyraHeatmap> {
    const { source } = matrixSource(4, 4);
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap style="width:320px" accessible-cells .matrixSource=${source}></lr-heatmap>`);
    await sourceReady(el);
    await waitUntil(() => part(el, '[part="source-exact-window"] [part="cell"]') !== null, 'exact window renders');
    await el.updateComplete;
    return el;
  }

  it('re-labels the exact cells when their locale catalog is registered again', async () => {
    registerLyraLocale('de-LI', { ...LYRA_DEFAULT_STRINGS });
    const el = await exact();
    el.locale = 'de-LI';
    await el.updateComplete;
    const label = () => part(el, '[part="cell"]')?.textContent?.trim();
    expect(label()).to.contain('Row 0');
    registerLyraLocale('de-LI', { ...LYRA_DEFAULT_STRINGS, heatmapMatrixCellLabel: 'Zelle {row}/{col} = {value}' });
    await waitUntil(() => label() === 'Zelle Row 0/Column 0 = 0', 'exact cells follow the catalog');
  });

  it('re-labels the exact cells when a private-use catalog is registered again', async () => {
    registerLyraLocale('x-acme', { ...LYRA_DEFAULT_STRINGS });
    const el = await exact();
    el.locale = 'x-acme';
    await el.updateComplete;
    const label = () => part(el, '[part="cell"]')?.textContent?.trim();
    expect(label()).to.contain('Row 0');
    registerLyraLocale('x-acme', { ...LYRA_DEFAULT_STRINGS, heatmapMatrixCellLabel: 'Cell {row}/{col} = {value}' });
    await waitUntil(() => label() === 'Cell Row 0/Column 0 = 0', 'exact cells follow the private catalog');
  });

  it('joins the source summary sentences through the localized sentence-pair template', async () => {
    const { source } = matrixSource(4, 4);
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap style="width:320px" .matrixSource=${source}
      .strings=${{ sentencePair: '{second} / {first}' }}></lr-heatmap>`);
    await sourceReady(el);
    const text = part(el, '[part="source-summary"]')!.textContent!.trim();
    // The complete-matrix sentence comes first, then the viewport summary.
    expect(text.startsWith('Heatmap of ')).to.equal(true);
    expect(text).to.contain(' / ');
  });

  it('keeps the source axis and the exact window left to right in an RTL page', async () => {
    const { source } = matrixSource(4, 4);
    const wrapper = await fixture<HTMLDivElement>(html`<div dir="rtl"><lr-heatmap style="width:320px" accessible-cells .matrixSource=${source}></lr-heatmap></div>`);
    const el = wrapper.querySelector<LyraHeatmap>('lr-heatmap')!;
    await sourceReady(el);
    await waitUntil(() => part(el, '[part="source-exact-window"] [part="cell"]') !== null, 'exact window renders');
    const axis = [...root(el).querySelectorAll<HTMLElement>('.source-axes > span')].map(span => span.getBoundingClientRect().left);
    expect(axis[0]!).to.be.lessThan(axis[2]!);
    const row = [...root(el).querySelectorAll<HTMLElement>('[part="source-exact-window"] [role="row"]')[0]!.querySelectorAll<HTMLElement>('[part="cell"]')];
    expect(Number(row[0]!.dataset['sourceCol'])).to.be.lessThan(Number(row[1]!.dataset['sourceCol']));
    expect(row[0]!.getBoundingClientRect().left).to.be.lessThan(row[1]!.getBoundingClientRect().left);
    expect(getComputedStyle(row[0]!).direction).to.equal('rtl');
  });

  it('keeps the canvas backing store when only the cursor moves', async () => {
    const el = await exact();
    const canvas = part<HTMLCanvasElement>(el, '[part="canvas"]')!;
    const own = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'width')!;
    const sizes: number[] = [];
    Object.defineProperty(canvas, 'width', {
      configurable: true,
      get: () => own.get!.call(canvas) as number,
      set: (value: number) => { sizes.push(value); own.set!.call(canvas, value); },
    });
    expect(await el.revealSourceCell(2, 2)).to.equal(true);
    await el.updateComplete;
    expect(sizes).to.deep.equal([]);
    // The reused bitmap starts from a clean context: the previous cursor ring is gone.
    const quarter = canvas.width / 4;
    const cell = () => canvas.getContext('2d')!.getImageData(2 * quarter, 2 * quarter, quarter, quarter).data.join();
    const marked = cell();
    expect(await el.revealSourceCell(0, 0)).to.equal(true);
    await el.updateComplete;
    expect(cell() !== marked, 'the ring of cell 2, 2 is gone').to.equal(true);
    expect(sizes).to.deep.equal([]);
  });

  it('does not re-render the exact window while the hover tooltip moves', async () => {
    const el = await exact();
    el.multiple = true;
    await el.updateComplete;
    const keys = internals(el)['sourceSelectedKeys'] as Set<string>;
    let reads = 0;
    // Each rendered cell asks the selection once, so the count is the number of cells re-rendered.
    Object.defineProperty(keys, 'has', { configurable: true, value: (key: string) => { reads++; return Set.prototype.has.call(keys, key); } });
    const canvas = part(el, '[part="canvas"]')!;
    const rect = canvas.getBoundingClientRect();
    for (let step = 0; step < 3; step++) {
      canvas.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: rect.left + 10 + step * 70, clientY: rect.top + 10 }));
      await el.updateComplete;
    }
    expect(part(el, '[part="tooltip"]') !== null).to.equal(true);
    expect(reads).to.equal(0);
    el.selectedCells = [{ row: 1, col: 1 }];
    await el.updateComplete;
    expect(part(el, '[data-source-row="1"][data-source-col="1"]')!.parentElement!.getAttribute('aria-selected')).to.equal('true');
  });
});

describe('heatmap matrix source controller scheduling', () => {
  type Read = { row: number; col: number; resolve(value: HeatmapSourceCell): void };
  function setup(reads: Read[]) {
    const controllers = new Set<ReactiveController>();
    const host = Object.assign(document.createElement('div'), {
      addController: (value: ReactiveController) => controllers.add(value), removeController: (value: ReactiveController) => controllers.delete(value),
      requestUpdate: () => {}, updateComplete: Promise.resolve(true),
    }) satisfies HTMLElement & ReactiveControllerHost;
    document.body.append(host);
    const control = new HeatmapMatrixSourceController(host, () => {}, () => 'en');
    const provider: LyraHeatmapMatrixSource = {
      revision: 1, rowCount: 2, columnCount: 2, domain: { min: 0, max: 1 },
      query: (request: LyraHeatmapMatrixViewport) => {
        const count = (request.rowEnd - request.rowStart) * (request.columnEnd - request.columnStart);
        return [{ rowStart: request.rowStart, rowEnd: request.rowEnd, columnStart: request.columnStart, columnEnd: request.columnEnd, count, validCount: count, min: 1, max: 1, sum: count }];
      },
      getCell: (row, col) => new Promise(resolve => reads.push({ row, col, resolve })),
    };
    return { control, provider, dispose: () => { control.detach(); host.remove(); controllers.forEach(value => value.hostDisconnected?.()); } };
  }
  const cell = { value: 1, rowLabel: '', columnLabel: '' };

  it('lets the exact window advance while a focus read waits on a shared coordinate', async () => {
    const reads: Read[] = [];
    const test = setup(reads);
    try {
      test.control.configure(test.provider, null, false, 10);
      await waitUntil(() => !test.control.loading && test.control.tiles.length === 1);
      const window = test.control.ensureWindow(0, 0);
      const focused = test.control.exact(0, 0);
      expect(reads.map(read => [read.row, read.col])).to.deep.equal([[0, 0], [0, 1]]);
      reads[1]!.resolve(cell);
      await waitUntil(() => reads.length === 3, 'the window uses the free permit');
      expect([reads[2]!.row, reads[2]!.col]).to.deep.equal([1, 0]);
      reads[0]!.resolve(cell);
      expect(await focused).to.not.equal(null);
      await waitUntil(() => reads.length === 4);
      reads.slice(2).forEach(read => read.resolve(cell));
      expect(await window).to.equal(true);
      expect(reads.filter(read => read.row === 0 && read.col === 0).length).to.equal(1);
    } finally { test.dispose(); }
  });

  it('does not read a coordinate twice when the window reaches a pending focus read', async () => {
    const reads: Read[] = [];
    const test = setup(reads);
    try {
      test.control.configure(test.provider, null, false, 10);
      await waitUntil(() => !test.control.loading && test.control.tiles.length === 1);
      const focused = test.control.exact(0, 0);
      const window = test.control.ensureWindow(0, 0);
      await aTimeout(0);
      expect(reads.map(read => `${read.row}:${read.col}`)).to.deep.equal(['0:0']);
      reads[0]!.resolve(cell);
      expect(await focused).to.not.equal(null);
      for (let attempt = 0; attempt < 10; attempt++) {
        await aTimeout(0);
        for (const read of reads) if (!('done' in read)) { Object.assign(read, { done: true }); read.resolve(cell); }
      }
      expect(await window).to.equal(true);
      expect(reads.filter(read => read.row === 0 && read.col === 0).length).to.equal(1);
    } finally { test.dispose(); }
  });
});

