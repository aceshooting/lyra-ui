import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-heatmap.js';
import type { LyraHeatmap } from './heatmap.class.js';
import type { LyraHeatmapMatrixSource } from './heatmap-matrix-source.js';
import { paintSource, renderSource, revealSource, type HeatmapSourceHost, type HeatmapSourceMessages } from './heatmap-source-view.js';

const ROWS = 40;
const COLUMNS = 30;

function matrixSource(): LyraHeatmapMatrixSource {
  return {
    revision: 1, rowCount: ROWS, columnCount: COLUMNS, domain: { min: 0, max: ROWS * COLUMNS },
    query({ rowStart, rowEnd, columnStart, columnEnd }) {
      const count = (rowEnd - rowStart) * (columnEnd - columnStart);
      return [{ rowStart, rowEnd, columnStart, columnEnd, count, validCount: count, min: 0, max: ROWS * COLUMNS, sum: count }];
    },
    getCell: (row, column) => ({ value: row * COLUMNS + column, rowLabel: `Row ${row}`, columnLabel: `Column ${column}` }),
  };
}

const root = (el: LyraHeatmap) => el.shadowRoot!;
const canvas = (el: LyraHeatmap) => root(el).querySelector('canvas')!;
const exact = (el: LyraHeatmap, row: number, col: number) =>
  root(el).querySelector<HTMLButtonElement>(`[data-source-row="${row}"][data-source-col="${col}"]`);
const focused = (el: LyraHeatmap) => (root(el).activeElement as HTMLElement | null)?.dataset ?? {};
const tooltip = (el: LyraHeatmap) => root(el).querySelector<HTMLElement>('[part="tooltip"]');

async function ready(el: LyraHeatmap): Promise<void> {
  await waitUntil(() => el.exportData('csv') !== '' && root(el).querySelector('[part="base"]')?.getAttribute('aria-busy') === 'false');
  await el.updateComplete;
}

async function mount(overrides: Partial<LyraHeatmap> = {}): Promise<LyraHeatmap> {
  const el = await fixture<LyraHeatmap>(html`<lr-heatmap style="width:320px" .matrixSource=${matrixSource()}
    .matrixViewport=${{ rowStart: 0, rowEnd: 4, columnStart: 0, columnEnd: 5 }}></lr-heatmap>`);
  Object.assign(el, overrides);
  await el.updateComplete;
  await ready(el);
  return el;
}

const move = (el: LyraHeatmap, x: number, y: number) => {
  const bounds = canvas(el).getBoundingClientRect();
  canvas(el).dispatchEvent(new MouseEvent('mousemove', { clientX: bounds.left + x, clientY: bounds.top + y }));
};

it('jumps to the last and first cells of the whole matrix with Control+End and Control+Home', async () => {
  const el = await mount({ accessibleCells: true });
  expect(await el.revealSourceCell(1, 1)).to.equal(true);
  await focusByKeyboard(exact(el, 1, 1)!);
  await sendKeys({ press: 'Control+End' });
  await waitUntil(() => focused(el)['sourceRow'] === String(ROWS - 1) && focused(el)['sourceCol'] === String(COLUMNS - 1));
  expect(el.matrixViewport?.rowEnd).to.equal(ROWS);
  await sendKeys({ press: 'Control+Home' });
  await waitUntil(() => focused(el)['sourceRow'] === '0' && focused(el)['sourceCol'] === '0');
});

for (const scale of [0.5, 2]) {
  it(`fills its own width inside an ancestor scaled by ${scale}`, async () => {
    const box = await fixture(html`<div style="width: 320px; transform: scale(${scale})"><lr-heatmap .matrixSource=${matrixSource()}></lr-heatmap></div>`);
    const el = box.querySelector('lr-heatmap')!;
    await ready(el);
    expect(canvas(el).offsetWidth).to.equal(320);
    expect(canvas(el).getBoundingClientRect().width).to.be.closeTo(320 * scale, 1);
  });
}

it('paints no outline for a selected cell outside the visible window', async () => {
  const el = await mount();
  const plain = el.exportData('png');
  el.selectedCell = { row: 30, col: 20 };
  await el.updateComplete;
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  expect(el.exportData('png') === plain).to.equal(true);
  el.selectedCell = { row: 1, col: 1 };
  await waitUntil(() => el.exportData('png') !== plain, 'a visible selection is outlined');
});

it('keeps the tooltip where it is for a move within the same pixel', async () => {
  const el = await mount();
  move(el, 40, 20);
  await waitUntil(() => tooltip(el) !== null);
  // The bubble is measured and clamped into the frame right after it appears.
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const anchored = tooltip(el)!.style.cssText;
  move(el, 40, 20);
  await el.updateComplete;
  expect(tooltip(el)!.style.cssText).to.equal(anchored);
});

it('hands focus to the overview when the exact cells are switched off', async () => {
  const el = await mount({ accessibleCells: true });
  expect(await el.revealSourceCell(2, 2)).to.equal(true);
  await focusByKeyboard(exact(el, 2, 2)!);
  el.accessibleCells = false;
  await el.updateComplete;
  await waitUntil(() => root(el).activeElement !== null, 'focus stays inside the heatmap');
  expect(exact(el, 2, 2) === null).to.equal(true);
});

it('ignores a click beyond the painted cells and reports data that cannot describe a matrix', async () => {
  const el = await mount();
  const ranges: unknown[] = [];
  el.addEventListener('lr-matrix-range-select', event => ranges.push(event.detail));
  const bounds = canvas(el).getBoundingClientRect();
  canvas(el).dispatchEvent(new MouseEvent('click', { clientX: bounds.right + 5, clientY: bounds.bottom + 5 }));
  expect(ranges).to.deep.equal([]);
  el.data = null as unknown as LyraHeatmap['data'];
  await waitUntil(() => root(el).querySelector('[part="source-error"]') !== null);
});

it('ignores pointers over a canvas without a size', async () => {
  const el = await mount();
  const ranges: unknown[] = [];
  el.addEventListener('lr-matrix-range-select', event => ranges.push(event.detail));
  el.style.display = 'none';
  canvas(el).dispatchEvent(new MouseEvent('mousemove', { clientX: 0, clientY: 0 }));
  canvas(el).dispatchEvent(new MouseEvent('click', { clientX: 0, clientY: 0 }));
  await el.updateComplete;
  expect(tooltip(el) === null).to.equal(true);
  expect(ranges).to.deep.equal([]);
});

it('abandons a reveal when the element leaves or the source changes mid-way', async () => {
  const fresh = document.createElement('lr-heatmap');
  fresh.matrixSource = matrixSource();
  expect(await fresh.revealSourceCell(0, 0), 'detached').to.equal(false);
  const el = await fixture<LyraHeatmap>(html`<lr-heatmap style="width:320px"></lr-heatmap>`);
  el.matrixSource = matrixSource();
  const early = el.revealSourceCell(1, 1);
  el.matrixSource = matrixSource();
  expect(await early).to.equal(false);
  await ready(el);
  const pending = el.revealSourceCell(30, 20);
  const parent = el.parentElement!;
  el.remove();
  expect(await pending).to.equal(false);
  parent.append(el);
});

it('paints and activates exact cells with caller colors, and stops when a callback replaces the source', async () => {
  const el = await mount({ accessibleCells: true, cellColor: () => 'rgb(1, 2, 3)', multiple: true } as Partial<LyraHeatmap>);
  expect(await el.revealSourceCell(1, 1)).to.equal(true);
  expect(getComputedStyle(exact(el, 1, 1)!).backgroundColor).to.equal('rgb(1, 2, 3)');
  const changes: unknown[] = [];
  el.addEventListener('lr-selection-change', (event) => changes.push(event.detail));
  exact(el, 1, 1)!.click();
  await waitUntil(() => changes.length === 1);
  // Each callback swaps the source once, in the middle of the render that called it.
  for (const name of ['cellInteractive', 'cellColor'] as const) {
    const source = el.matrixSource;
    let swapped = false;
    const swap = (): void => {
      if (swapped) return;
      swapped = true;
      el.matrixSource = matrixSource();
    };
    if (name === 'cellInteractive') el.cellInteractive = () => (swap(), true);
    else el.cellColor = () => (swap(), 'red');
    await waitUntil(() => swapped, `${name} never ran`);
    expect(el.matrixSource === source).to.equal(false);
    await el.updateComplete;
    await ready(el);
  }
  expect(changes).to.have.length(1);
});

it('does not steal focus moved outside while rescuing focus from a removed exact window', async () => {
  const host = await fixture<HTMLDivElement>(html`<div>
    <button id="outside">Outside</button>
    <lr-heatmap style="width:320px" .accessibleCells=${true} .matrixSource=${matrixSource()}
      .matrixViewport=${{ rowStart: 0, rowEnd: 4, columnStart: 0, columnEnd: 5 }}></lr-heatmap>
  </div>`);
  const outside = host.querySelector<HTMLButtonElement>('#outside')!;
  const el = host.querySelector<LyraHeatmap>('lr-heatmap')!;
  await ready(el);
  expect(await el.revealSourceCell(1, 1)).to.equal(true);
  await focusByKeyboard(exact(el, 1, 1)!);
  const observer = new MutationObserver(() => {
    if (!root(el).querySelector('[part="source-exact-window"]')) {
      outside.focus();
      observer.disconnect();
    }
  });
  observer.observe(root(el), { childList: true, subtree: true });
  el.accessibleCells = false;
  await el.updateComplete;
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  observer.disconnect();
  expect(document.activeElement === outside).to.equal(true);
});

it('waits for matrixController creation during early reveal and cancels if source clears or aborts', async () => {
  const container = await fixture<HTMLDivElement>(html`<div></div>`);
  const el = document.createElement('lr-heatmap') as LyraHeatmap;
  el.style.width = '320px';
  container.append(el);
  await el.updateComplete;
  el.matrixSource = matrixSource();
  // Detach while connected load is in flight so sourceView settles without creating matrixController.
  el.remove();
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  container.append(el);
  const firstReveal = el.revealSourceCell(1, 1);
  expect(await firstReveal).to.equal(true);

  const el2 = document.createElement('lr-heatmap') as LyraHeatmap;
  el2.style.width = '320px';
  container.append(el2);
  await el2.updateComplete;
  el2.matrixSource = matrixSource();
  el2.remove();
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  container.append(el2);
  const clearedReveal = el2.revealSourceCell(1, 1);
  el2.matrixSource = null;
  expect(await clearedReveal).to.equal(false);

  // Abort listener inside an in-flight window load swaps the source synchronously during retainWindowFor.
  let holdWindow: (() => void) | undefined;
  let armed = false;
  const abortingSource: LyraHeatmapMatrixSource = {
    ...matrixSource(),
    getCell(row, column, context) {
      if (row === 0 && column === 0 && !armed) {
        armed = true;
        return new Promise((resolve) => {
          context?.signal.addEventListener('abort', () => {
            el.matrixSource = matrixSource();
            resolve({ value: 0, rowLabel: 'R', columnLabel: 'C' });
          });
          holdWindow = () => resolve({ value: 0, rowLabel: 'R', columnLabel: 'C' });
        });
      }
      return { value: row * COLUMNS + column, rowLabel: `Row ${row}`, columnLabel: `Column ${column}` };
    },
  };
  el.accessibleCells = true;
  el.matrixViewport = null;
  el.matrixSource = abortingSource;
  await waitUntil(() => el.exportData('csv') !== '' && armed);
  expect(await el.revealSourceCell(35, 25)).to.equal(false);
  holdWindow?.();
});

it('falls back to ownerDocument activeElement inside a shadow host and guards async reveal races', async () => {
  const outer = await fixture<HTMLDivElement>(html`<div><button id="ext">External</button><div id="shadow-host"></div></div>`);
  const ext = outer.querySelector<HTMLButtonElement>('#ext')!;
  const shadow = outer.querySelector<HTMLDivElement>('#shadow-host')!.attachShadow({ mode: 'open' });
  const el = document.createElement('lr-heatmap') as LyraHeatmap;
  el.style.width = '320px';
  el.accessibleCells = true;
  el.matrixViewport = { rowStart: 0, rowEnd: 4, columnStart: 0, columnEnd: 5 };
  shadow.append(el);
  let deferWindowCell: (() => void) | undefined;
  el.matrixSource = {
    ...matrixSource(),
    getCell(row, column) {
      if (row === 20 && column === 16 && !deferWindowCell) {
        return new Promise((resolve) => {
          deferWindowCell = () => resolve({ value: 1, rowLabel: 'R20', columnLabel: 'C16' });
        });
      }
      return { value: row * COLUMNS + column, rowLabel: `Row ${row}`, columnLabel: `Column ${column}` };
    },
  };
  await ready(el);
  ext.focus();
  expect(shadow.activeElement === null).to.equal(true);
  expect(await el.revealSourceCell(1, 1)).to.equal(true);

  // Race 1: focus moves inside host while ensureWindow awaits an adjacent cell, making current() false right after ensureWindow.
  const raceWindow = el.revealSourceCell(20, 15);
  await waitUntil(() => deferWindowCell !== undefined);
  root(el).querySelector<HTMLElement>('[part="source-exact-window"]')?.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
  deferWindowCell!();
  expect(await raceWindow).to.equal(false);

  // Race 2: another reveal supersedes during the final updateComplete after ensureWindow.
  const host = await mount({ accessibleCells: true });
  const origRequestUpdate = host.requestUpdate.bind(host);
  let superseded = false;
  host.requestUpdate = function (name?: PropertyKey, oldValue?: unknown, options?: unknown) {
    if (name === 'sourceResult' && !superseded) {
      superseded = true;
      queueMicrotask(() => { host.strings = { heatmapNoDataValue: 'N/A' }; });
    }
    return origRequestUpdate(name, oldValue, options as Parameters<typeof origRequestUpdate>[2]);
  };
  expect(await host.revealSourceCell(2, 2)).to.equal(false);
  host.requestUpdate = origRequestUpdate;
});

it('guards loading range select, stale cell focus, and re-entrant property getters', async () => {
  let resolveSlowQuery: ((tiles: ReturnType<LyraHeatmapMatrixSource['query']>) => void) | undefined;
  let slowMode = false;
  const slowSource: LyraHeatmapMatrixSource = {
    ...matrixSource(),
    query(req) {
      if (slowMode) {
        return new Promise((resolve) => { resolveSlowQuery = resolve; });
      }
      return matrixSource().query(req);
    },
  };
  const el = await fixture<LyraHeatmap>(html`<lr-heatmap style="width:320px" .accessibleCells=${true}
    .matrixSource=${slowSource}
    .matrixViewport=${{ rowStart: 0, rowEnd: 4, columnStart: 0, columnEnd: 5 }}></lr-heatmap>`);
  await ready(el);

  // Shift+Enter while a budget-driven tile requery is loading (existing tiles still present) hits sourceRange's loading guard.
  const ranges: unknown[] = [];
  el.addEventListener('lr-matrix-range-select', (e) => ranges.push(e.detail));
  const hostView = el as unknown as HeatmapSourceHost;
  expect(hostView.matrixController!.tiles).to.have.length(1);
  slowMode = true;
  el.maxCells = 500;
  await waitUntil(() => hostView.matrixController!.loading === true);
  expect(hostView.matrixController!.tiles).to.have.length(1);
  canvas(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true }));
  expect(ranges).to.deep.equal([]);
  slowMode = false;
  resolveSlowQuery?.(matrixSource().query({ rowStart: 0, rowEnd: 4, columnStart: 0, columnEnd: 5, maxCells: 500, signal: new AbortController().signal }));
  await ready(el);

  // Stale cell button focus after synchronous source swap hits renderSourceView's focus guard.
  const staleBtn = exact(el, 1, 0)!;
  const beforeSource = el.matrixSource;
  el.matrixSource = matrixSource();
  staleBtn.dispatchEvent(new FocusEvent('focus'));
  expect(el.matrixSource === beforeSource).to.equal(false);
  await ready(el);

  // Re-entrant cellInteractive getter in sourceActivate and renderSource.
  const protoInteractive = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'cellInteractive')!;
  let swapOnInteractive = false;
  Object.defineProperty(el, 'cellInteractive', {
    configurable: true,
    get() {
      if (swapOnInteractive) {
        swapOnInteractive = false;
        el.matrixSource = matrixSource();
      }
      return protoInteractive.get?.call(this);
    },
    set(v) { protoInteractive.set?.call(this, v); },
  });
  swapOnInteractive = true;
  exact(el, 1, 0)!.click();
  await waitUntil(() => !swapOnInteractive);
  await ready(el);
  swapOnInteractive = true;
  el.requestUpdate();
  await el.updateComplete;
  await ready(el);
  delete (el as unknown as Record<string, unknown>)['cellInteractive'];

  // Re-entrant cellColor getter in renderSource.
  const protoColor = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'cellColor')!;
  let swapOnColor = false;
  Object.defineProperty(el, 'cellColor', {
    configurable: true,
    get() {
      if (swapOnColor) {
        swapOnColor = false;
        el.matrixSource = matrixSource();
      }
      return protoColor.get?.call(this);
    },
    set(v) { protoColor.set?.call(this, v); },
  });
  swapOnColor = true;
  el.strings = { heatmapNoDataValue: 'N/A' };
  await el.updateComplete;
  await ready(el);
  delete (el as unknown as Record<string, unknown>)['cellColor'];

  // Re-entrant selectedCells getter in sourceActivate (multiple mode).
  el.multiple = true;
  await el.updateComplete;
  const protoSelectedCells = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'selectedCells')!;
  let swapOnSelectedCells = false;
  Object.defineProperty(el, 'selectedCells', {
    configurable: true,
    get() {
      if (swapOnSelectedCells) {
        swapOnSelectedCells = false;
        el.matrixSource = matrixSource();
      }
      return protoSelectedCells.get?.call(this);
    },
    set(v) { protoSelectedCells.set?.call(this, v); },
  });
  swapOnSelectedCells = true;
  exact(el, 1, 0)!.click();
  await waitUntil(() => !swapOnSelectedCells);
  await ready(el);
  delete (el as unknown as Record<string, unknown>)['selectedCells'];

  // Re-entrant selectedCell getter in paintSource (single mode).
  el.multiple = false;
  await el.updateComplete;
  const protoSelectedCell = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'selectedCell')!;
  let swapOnSelectedCell = false;
  Object.defineProperty(el, 'selectedCell', {
    configurable: true,
    get() {
      if (swapOnSelectedCell) {
        swapOnSelectedCell = false;
        el.matrixSource = matrixSource();
      }
      return protoSelectedCell.get?.call(this);
    },
    set(v) { protoSelectedCell.set?.call(this, v); },
  });
  swapOnSelectedCell = true;
  paintSource(el as unknown as HeatmapSourceHost);
  expect(swapOnSelectedCell).to.equal(false);
  delete (el as unknown as Record<string, unknown>)['selectedCell'];
  await ready(el);
});

it('handles null source and missing shadow frame/canvas directly in exported source-view helpers', async () => {
  const el = await mount();
  const host = el as unknown as HeatmapSourceHost;
  const savedSource = el.matrixSource;
  const messages: HeatmapSourceMessages = {
    reducerLabel: () => 'mean',
    rangeLabel: () => 'range',
    summary: () => 'summary',
    exactWindow: () => 'window',
    keyboardHelp: () => 'help',
  };
  const tile = host.matrixController!.tiles[0]!;

  // Tooltip anchoring when base frame is absent or canvas is absent.
  const baseEl = root(el).querySelector<HTMLElement>('[part="base"]')!;
  const canvasEl = root(el).querySelector<HTMLCanvasElement>('[part="canvas"]')!;
  host.sourceTooltip = { tile, x: 10, y: 10 };
  canvasEl.removeAttribute('part');
  expect(renderSource(host, messages) !== undefined).to.equal(true);
  canvasEl.setAttribute('part', 'canvas');
  baseEl.removeAttribute('part');
  expect(renderSource(host, messages) !== undefined).to.equal(true);
  baseEl.setAttribute('part', 'base');
  host.sourceTooltip = null;

  // Missing matrixController during revealSource awaits updateComplete, then proceeds or cancels if still absent.
  const savedController = host.matrixController;
  host.matrixController = undefined;
  const waitingReveal = revealSource(host, 1, 1);
  queueMicrotask(() => { host.matrixController = savedController; });
  expect(await waitingReveal).to.equal(true);
  host.matrixController = undefined;
  expect(await revealSource(host, 1, 1)).to.equal(false);
  host.matrixController = savedController;

  // Null matrixSource guards in revealSource and configureSource (via paintSource).
  el.matrixSource = null;
  expect(await revealSource(host, 0, 0)).to.equal(false);
  paintSource(host);
  el.matrixSource = savedSource;
  await ready(el);
});

it('paints the overview again on a restored canvas context', async () => {
  const el = await mount();
  const picture = canvas(el).toDataURL();
  canvas(el).getContext('2d')!.clearRect(0, 0, canvas(el).width, canvas(el).height);
  expect(canvas(el).toDataURL() === picture).to.equal(false);
  canvas(el).dispatchEvent(new Event('contextrestored'));
  expect(canvas(el).toDataURL() === picture).to.equal(true);
});
