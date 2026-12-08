import { setForcedColors } from '../../../../test/wtr-media.js';
import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-heatmap.js';
import { resolveRgb, type LyraHeatmap } from './heatmap.class.js';
import type { LyraHeatmapMatrixSource } from './heatmap-matrix-source.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

const matrix = { kind: 'matrix' as const, rowLabels: ['A', 'B'], colLabels: ['X', 'Y'], values: [[0.0004, 2], [3, 4]] };
const canvasOf = (el: LyraHeatmap) => el.shadowRoot!.querySelector<HTMLCanvasElement>('[part="canvas"]')!;
const key = (target: HTMLElement, init: KeyboardEventInit) => {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, composed: true, ...init });
  target.dispatchEvent(event);
  return event;
};

it('accepts equivalent spellings of the first canvas color probe', () => {
  expect(resolveRgb('rgb(1 2 3)', '#123456')).to.deep.equal([1, 2, 3, 1]);
});

it('does not index a canvas-only calendar until keyboard navigation needs its cells', async () => {
  let calls = 0;
  const el = await fixture<LyraHeatmap>(html`<lr-heatmap
    .cellInteractive=${() => { calls++; return true; }}
    .data=${{ kind: 'calendar', days: [{ date: '2026-01-04', value: 3 }] }}
  ></lr-heatmap>`);
  const canvas = canvasOf(el);
  expect(calls).to.equal(0);
  await focusByKeyboard(canvas);
  expect(key(canvas, { key: 'End' }).defaultPrevented).to.equal(true);
  expect(calls).to.equal(7);
  expect(key(canvas, { key: 'Home' }).defaultPrevented).to.equal(true);
  expect(calls).to.equal(7);
});

it('expires selection click suppression after a cancelled pointer gesture', async () => {
  const el = await fixture<LyraHeatmap>(html`<lr-heatmap multiple .data=${matrix}></lr-heatmap>`);
  await waitUntil(() => el.matrixGeometry !== undefined);
  const canvas = canvasOf(el);
  const bounds = canvas.getBoundingClientRect();
  const { padLeft, padTop, cellSize } = el.matrixGeometry!;
  const clientX = bounds.left + padLeft + cellSize / 2;
  const clientY = bounds.top + padTop + cellSize / 2;
  let activations = 0;
  el.addEventListener('lr-cell-activate', () => { activations++; });
  const secondary = new PointerEvent('pointerdown', {
    button: 2, pointerId: 1, isPrimary: true, clientX, clientY, bubbles: true, cancelable: true,
  });
  canvas.dispatchEvent(secondary);
  expect(secondary.defaultPrevented).to.equal(false);
  canvas.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, isPrimary: true, clientX, clientY, bubbles: true }));
  canvas.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 1, bubbles: true }));
  canvas.dispatchEvent(new MouseEvent('click', { detail: 1, clientX, clientY }));
  expect(activations).to.equal(0);
  canvas.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 2, isPrimary: true, clientX, clientY, bubbles: true }));
  canvas.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 2, bubbles: true }));
  await aTimeout(20);
  canvas.dispatchEvent(new MouseEvent('click', { detail: 1, clientX, clientY }));
  expect(activations).to.equal(1);
});

it('cancels selection when pointer focus moves the heatmap into a document without a window', async () => {
  const el = await fixture<LyraHeatmap>(html`<lr-heatmap multiple .data=${matrix}></lr-heatmap>`);
  await waitUntil(() => el.matrixGeometry !== undefined);
  const parent = el.parentElement!;
  const detached = document.implementation.createHTMLDocument();
  const canvas = canvasOf(el);
  const bounds = canvas.getBoundingClientRect();
  const { padLeft, padTop, cellSize } = el.matrixGeometry!;
  let activations = 0;
  el.addEventListener('lr-cell-activate', () => { activations++; });
  el.addEventListener('focusin', () => detached.body.append(el), { once: true });
  try {
    canvas.dispatchEvent(new PointerEvent('pointerdown', {
      pointerId: 1, isPrimary: true, bubbles: true,
      clientX: bounds.left + padLeft + cellSize / 2, clientY: bounds.top + padTop + cellSize / 2,
    }));
    expect(el.ownerDocument === detached).to.equal(true);
    expect(activations).to.equal(0);
  } finally {
    parent.append(el);
  }
});

describe('heatmap keyboard guards', () => {
  it('leaves modified and composing grid keys to the browser', async () => {
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap .data=${matrix}></lr-heatmap>`);
    const canvas = canvasOf(el);
    await focusByKeyboard(canvas);
    const modified: KeyboardEventInit[] = [
      { key: 'ArrowRight', altKey: true },
      { key: 'ArrowRight', ctrlKey: true },
      { key: 'Enter', metaKey: true },
      { key: 'ArrowDown', isComposing: true },
    ];
    expect(modified.map((init) => key(canvas, init).defaultPrevented).every((value) => value === false)).to.equal(true);
    expect(key(canvas, { key: 'ArrowRight' }).defaultPrevented).to.equal(true);
  });
});

describe('heatmap values and labels', () => {
  it('keeps the significant digits of a small cell value in its accessible name', async () => {
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap .accessibleCells=${true} .data=${matrix}></lr-heatmap>`);
    const names = [...el.shadowRoot!.querySelectorAll('[part="cell"]')].map((cell) => cell.getAttribute('aria-label') ?? '');
    expect(names.some((name) => name.includes('0.0004'))).to.equal(true);
  });

  it('labels calendar cells with Gregorian month names whatever the locale default calendar', async () => {
    const days = Array.from({ length: 7 }, (_, i) => ({ date: `2026-01-${String(i + 4).padStart(2, '0')}`, value: i + 1 }));
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap locale="en-US-u-ca-islamic" .accessibleCells=${true} .data=${{ kind: 'calendar', days }}></lr-heatmap>`);
    const expected = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', calendar: 'gregory', timeZone: 'UTC' })
      .format(new Date('2026-01-04T00:00:00Z'));
    const names = [...el.shadowRoot!.querySelectorAll('[part="cell"]')].map((cell) => cell.getAttribute('aria-label') ?? '');
    expect(names.some((name) => name.includes(expected))).to.equal(true);
  });
});

describe('heatmap matrix-source tooltip', () => {
  it('opens beside the pointer instead of the base corner', async () => {
    const source: LyraHeatmapMatrixSource = {
      revision: 1, rowCount: 50, columnCount: 40, domain: { min: 0.0004, max: 0.0004 },
      query(request) {
        const { rowStart, rowEnd, columnStart, columnEnd } = request;
        const count = (rowEnd - rowStart) * (columnEnd - columnStart);
        return [{ rowStart, rowEnd, columnStart, columnEnd, count, validCount: count, min: 0.0004, max: 0.0004, sum: count * 0.0004 }];
      },
      getCell: (row, column) => ({ value: 0.0004, rowLabel: `R${row}`, columnLabel: `C${column}` }),
    };
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap style="width:320px" .matrixSource=${source}
      .strings=${{ heatmapSourceRangeLabel: 'Mean {value}' }}></lr-heatmap>`);
    await waitUntil(() => el.shadowRoot?.querySelector('[part="base"]')?.getAttribute('aria-busy') === 'false');
    const canvas = canvasOf(el);
    const bounds = canvas.getBoundingClientRect();
    const x = bounds.left + bounds.width * 0.75;
    const y = bounds.top + bounds.height * 0.75;
    canvas.dispatchEvent(new MouseEvent('mousemove', { clientX: x, clientY: y }));
    await waitUntil(() => el.shadowRoot!.querySelector('[part="tooltip"]') !== null);
    const tip = el.shadowRoot!.querySelector<HTMLElement>('[part="tooltip"]')!;
    expect(tip.textContent).to.contain('0.0004');
    await el.updateComplete;
    const tooltipBounds = tip.getBoundingClientRect();
    expect(Math.abs(tooltipBounds.left + tooltipBounds.width / 2 - x) < 4).to.equal(true);
    expect(tooltipBounds.bottom).to.be.greaterThan(bounds.top + bounds.height * 0.5);
    canvas.dispatchEvent(new MouseEvent('mousemove', { clientX: bounds.right + 10, clientY: y }));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="tooltip"]') === null).to.equal(true);
  });

  it('clamps the source tooltip inline within the base and flips below near the top edge', async () => {
    const source: LyraHeatmapMatrixSource = {
      revision: 1, rowCount: 50, columnCount: 40, domain: { min: 1, max: 10 },
      query(request) {
        const { rowStart, rowEnd, columnStart, columnEnd } = request;
        const count = (rowEnd - rowStart) * (columnEnd - columnStart);
        return [{ rowStart, rowEnd, columnStart, columnEnd, count, validCount: count, min: 1, max: 10, sum: count * 5 }];
      },
      getCell: (row, column) => ({ value: 5, rowLabel: `R${row}`, columnLabel: `C${column}` }),
    };
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap style="width:320px" .matrixSource=${source}
      .strings=${{ heatmapSourceRangeLabel: '{value}' }}></lr-heatmap>`);
    await waitUntil(() => el.shadowRoot?.querySelector('[part="base"]')?.getAttribute('aria-busy') === 'false');
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    const canvas = canvasOf(el);
    const baseBounds = base.getBoundingClientRect();
    const bounds = canvas.getBoundingClientRect();

    // Near the right edge and very top of the canvas: clamped inline and flipped below.
    canvas.dispatchEvent(new MouseEvent('mousemove', { clientX: bounds.right - 2, clientY: bounds.top + 2 }));
    await waitUntil(() => {
      const tip = el.shadowRoot!.querySelector<HTMLElement>('[part="tooltip"]');
      return tip !== null && tip.classList.contains('tooltip-below') && tip.getBoundingClientRect().right <= baseBounds.right + 1;
    }, 'source tooltip should clamp to the right edge and flip below near the top edge');

    // Near the left edge and bottom of the canvas: clamped to the start edge and placed above.
    canvas.dispatchEvent(new MouseEvent('mousemove', { clientX: bounds.left + 2, clientY: bounds.bottom - 20 }));
    await waitUntil(() => {
      const tip = el.shadowRoot!.querySelector<HTMLElement>('[part="tooltip"]');
      return tip !== null && !tip.classList.contains('tooltip-below') && tip.getBoundingClientRect().left >= baseBounds.left - 1;
    }, 'source tooltip should clamp to the left edge and stay above away from the top edge');
  });
});

it('leaves modified keys to the browser on accessible cells', async () => {
  const el = await fixture<LyraHeatmap>(html`<lr-heatmap .accessibleCells=${true} .data=${matrix}></lr-heatmap>`);
  const cell = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="cell"]')!;
  await focusByKeyboard(cell);
  expect(key(cell, { key: 'ArrowRight', altKey: true }).defaultPrevented).to.equal(false);
  expect(el.shadowRoot!.activeElement === cell).to.equal(true);
});

it('dismisses a matrix hover tooltip on Escape without moving focus', async () => {
  const el = await fixture<LyraHeatmap>(html`<lr-heatmap .data=${matrix}></lr-heatmap>`);
  const canvas = canvasOf(el);
  await focusByKeyboard(canvas);
  await waitUntil(() => canvas.width > 1);
  const box = canvas.getBoundingClientRect();
  canvas.dispatchEvent(new PointerEvent('pointermove', { clientX: box.left + box.width - 8, clientY: box.top + box.height - 8 }));
  const tooltip = el.shadowRoot!.querySelector<HTMLElement>('[part="tooltip"]')!;
  await waitUntil(() => !tooltip.hidden, 'hover tooltip did not open');
  key(canvas, { key: 'Escape' });
  await el.updateComplete;
  expect(tooltip.hidden).to.equal(true);
  expect(el.shadowRoot!.activeElement === canvas).to.equal(true);
});

it('keeps data paint visible in forced colors', async () => {
  await setForcedColors('active');
  try {
    if (!matchMedia('(forced-colors: active)').matches) return;
    const wrapper = await fixture<HTMLDivElement>(html`<div><lr-heatmap .data=${matrix} .legendStops=${[{ label: 'Critical', color: 'rgb(25, 70, 140)' }]}></lr-heatmap></div>`);
    const el = wrapper.firstElementChild!;
    const swatch = getComputedStyle(el.shadowRoot!.querySelector('[part="legend-swatch"]')!);
    expect(swatch.backgroundColor).to.equal('rgb(25, 70, 140)');
    expect(swatch.outlineStyle).to.equal('solid');
  } finally {
    await setForcedColors('none');
  }
});

it('removes the drawn focus ring on blur and redraws it on refocus', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <lr-heatmap cell-size="30" .data=${matrix}></lr-heatmap><button type="button">Other</button>
  </div>`);
  const el = wrapper.querySelector('lr-heatmap')!;
  const canvas = canvasOf(el);
  await focusByKeyboard(canvas);
  await waitUntil(() => el.exportData('png') !== '');
  const initial = el.exportData('png');
  key(canvas, { key: 'ArrowRight' });
  await waitUntil(() => el.exportData('png') !== initial);
  const focused = el.exportData('png');
  expect(focused.length).to.be.greaterThan(0);
  await focusByKeyboard(wrapper.querySelector('button')!);
  await waitUntil(() => el.exportData('png') !== focused);
  expect(el.exportData('png').length).to.be.greaterThan(0);
  await focusByKeyboard(canvas);
  await waitUntil(() => el.exportData('png') === focused);
});

describe('heatmap input, focus and matrix-source edges', () => {
  const exactSource = (rows: number, columns: number, failing = false): LyraHeatmapMatrixSource => ({
    revision: 1, rowCount: rows, columnCount: columns, domain: { min: 0, max: rows * columns },
    query(request) {
      if (failing) throw new Error('unavailable');
      const { rowStart, rowEnd, columnStart, columnEnd } = request;
      const count = (rowEnd - rowStart) * (columnEnd - columnStart);
      return [{ rowStart, rowEnd, columnStart, columnEnd, count, validCount: count, min: 0, max: count, sum: count }];
    },
    getCell: (row, column) => ({ value: row * columns + column, rowLabel: `R${row}`, columnLabel: `C${column}` }),
  });
  const settled = (el: LyraHeatmap) => waitUntil(() => el.shadowRoot?.querySelector('[part="base"]')?.getAttribute('aria-busy') === 'false', 'source settled');

  it('recolors calendar quartiles when domain switches negative days to data', async () => {
    const days = [-5, -4, -3, 1, 2, 3].map((value, index) => ({ date: `2026-03-0${index + 1}`, value }));
    const data = { kind: 'calendar' as const, days };
    const pinned = await fixture<LyraHeatmap>(html`<lr-heatmap .domain=${[-5, 3]} .data=${data}></lr-heatmap>`);
    const late = await fixture<LyraHeatmap>(html`<lr-heatmap .data=${data}></lr-heatmap>`);
    await waitUntil(() => pinned.exportData('png') !== '' && late.exportData('png') !== '');
    late.domain = [-5, 3];
    await late.updateComplete;
    await waitUntil(() => late.exportData('png') === pinned.exportData('png'), 'late domain paints like a pinned one');
  });

  it('reads blank, hole and nullish matrix labels as empty text', async () => {
    const colLabels = new Array<string>(2);
    colLabels[1] = 'Y';
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap accessible-cells row-label-width="12"
      .data=${{ kind: 'matrix', rowLabels: [null, 'B'] as unknown as string[], colLabels, values: [[1, 2], [3, 4]] }}></lr-heatmap>`);
    await waitUntil(() => el.matrixGeometry !== undefined);
    const names = [...el.shadowRoot!.querySelectorAll('[part="cell"]')].map((cell) => cell.getAttribute('aria-label') ?? '');
    expect(names.length).to.equal(4);
    expect(names.filter((name) => /null|undefined/.test(name))).to.deep.equal([]);
  });

  it('exports CSV from malformed records without throwing and keeps first-valid calendar dates', () => {
    const el = document.createElement('lr-heatmap') as LyraHeatmap;
    el.data = { kind: 'calendar', days: [null, { date: '2026-01-01', value: 1 }, { date: '2026-01-01', value: 9 }] } as never;
    expect(el.exportData('csv')).to.equal('date,value\r\n2026-01-01,1');
    el.data = { kind: 'matrix', rowLabels: ['A', 'B'], colLabels: ['X'], values: [null, [2]] } as never;
    expect(el.exportData('csv')).to.equal('row,column,value\r\nB,X,2');
  });

  it('does not take focus back after it moved elsewhere during an arrow-key cell move', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div><lr-heatmap accessible-cells .data=${matrix}></lr-heatmap><button type="button">Away</button></div>`);
    const el = wrapper.querySelector('lr-heatmap')!;
    const away = wrapper.querySelector('button')!;
    const cell = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="cell"]')!;
    await focusByKeyboard(cell);
    key(cell, { key: 'ArrowRight' });
    away.focus();
    await el.updateComplete;
    await aTimeout(0);
    expect(document.activeElement === away).to.equal(true);
  });

  it('names its internal role owner when the host aria-label is only whitespace', async () => {
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap aria-label="   " .data=${matrix}></lr-heatmap>`);
    expect(canvasOf(el).getAttribute('aria-label')!.trim()).to.not.equal('');
    el.accessibleCells = true;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="cells"]')!.getAttribute('aria-label')!.trim()).to.not.equal('');
  });

  it('stops arrow navigation at a non-interactive matrix-source edge instead of retrying it', async () => {
    let edgeProbes = 0;
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap style="inline-size: 320px" .matrixSource=${exactSource(1, 4)}
      .cellInteractive=${(pos: { col?: number }) => { if (pos.col === 3) edgeProbes++; return (pos.col ?? 0) < 2; }}></lr-heatmap>`);
    await settled(el);
    await focusByKeyboard(canvasOf(el));
    key(canvasOf(el), { key: 'ArrowRight' });
    await waitUntil(() => el.matrixController?.cursor?.col === 1, 'first move lands on the last interactive cell');
    key(canvasOf(el), { key: 'ArrowRight' });
    await waitUntil(() => edgeProbes > 0, 'edge cell probed');
    // wait-reason: proves a negative — no retry probe arrives during the window a retry loop would use.
    await aTimeout(200);
    expect(edgeProbes).to.equal(1);
  });

  it('describes a failed exact window without claiming it is loading', async () => {
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap accessible-cells style="inline-size: 320px" .matrixSource=${exactSource(2, 2, true)}></lr-heatmap>`);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="source-error"]') !== null, 'source failed');
    expect(el.shadowRoot!.querySelector('[part="source-exact-window"]')!.getAttribute('aria-label')).to.not.equal('Loading…');
  });

  it('gives the source tooltip the host direction', async () => {
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap dir="rtl" style="inline-size: 320px" .matrixSource=${exactSource(4, 4)}></lr-heatmap>`);
    await settled(el);
    const bounds = canvasOf(el).getBoundingClientRect();
    canvasOf(el).dispatchEvent(new MouseEvent('mousemove', { clientX: bounds.left + bounds.width / 2, clientY: bounds.top + bounds.height / 2 }));
    await waitUntil(() => el.shadowRoot!.querySelector('[part="tooltip"]') !== null);
    const tip = el.shadowRoot!.querySelector<HTMLElement>('[part="tooltip"]')!;
    expect([tip.localName, tip.getAttribute('dir')]).to.deep.equal(['div', 'rtl']);
  });

  it('styles disabled and selected exact-window cells and frames the tooltip in forced colors', async () => {
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap accessible-cells style="inline-size: 320px"
      .matrixSource=${exactSource(2, 2)} .selectedCell=${{ row: 0, col: 0 }}
      .cellInteractive=${(pos: { col?: number }) => pos.col !== 1}></lr-heatmap>`);
    await settled(el);
    await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="source-exact-window"] [part="cell"]').length === 4, 'exact window rendered');
    const cellAt = (row: number, col: number) => el.shadowRoot!.querySelector<HTMLElement>(`[data-source-row="${row}"][data-source-col="${col}"]`)!;
    expect(getComputedStyle(cellAt(0, 1)).cursor).to.equal('default');
    expect(getComputedStyle(cellAt(0, 0)).borderTopColor).to.not.equal(getComputedStyle(cellAt(1, 0)).borderTopColor);

    const plain = await fixture<LyraHeatmap>(html`<lr-heatmap .data=${matrix}></lr-heatmap>`);
    (plain as unknown as { hoverCell: { row: number; col: number } | null }).hoverCell = { row: 0, col: 0 };
    await plain.updateComplete;
    await setForcedColors('active');
    try {
      if (!matchMedia('(forced-colors: active)').matches) return;
      expect(getComputedStyle(plain.shadowRoot!.querySelector('[part="tooltip"]')!).borderTopStyle).to.equal('solid');
    } finally {
      await setForcedColors('none');
    }
  });
});
