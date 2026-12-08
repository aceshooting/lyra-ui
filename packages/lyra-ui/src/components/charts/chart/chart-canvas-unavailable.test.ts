import { expect, waitUntil } from '@open-wc/testing';
import { sinkTexts } from '../../../../test/announcements.js';
import '../../lr-chart.js';
import '../../lr-box-plot.js';
import type { LyraChart } from './chart.class.js';
import type { LyraBoxPlot } from './box-plot.class.js';

for (const tag of ['lr-chart', 'lr-box-plot']) {
  it(`${tag} preserves accessible data when the canvas context is unavailable and recovers`, async () => {
    const original = HTMLCanvasElement.prototype.getContext;
    const failureMessage = 'Rendering is unavailable here.';
    const announcementCount = () => sinkTexts('assertive').filter((text) => text === failureMessage).length;
    const announcementsBefore = announcementCount();
    const el = document.createElement(tag) as LyraChart | LyraBoxPlot;
    el.strings = { chartRenderUnavailable: 'Rendering is unavailable here.' };
    el.style.cssText = 'inline-size: 600px; block-size: 300px';
    const setData = (value: number) => {
      el.labels = ['January'];
      if (tag === 'lr-box-plot') {
        (el as LyraBoxPlot).datasets = [{ label: 'Sales', data: [{ min: value, q1: value + 1, median: value + 2, q3: value + 3, max: value + 4 }] }];
      } else {
        (el as LyraChart).datasets = [{ label: 'Sales', data: [value] }];
      }
    };
    try {
      HTMLCanvasElement.prototype.getContext = (() => null) as typeof original;
      setData(10);
      document.body.append(el);
      await waitUntil(() => !!el.shadowRoot?.querySelector('[part="error"]'),
        'Canvas failure should have a visible localized fallback', { timeout: 5000 });
      for (const value of [20, 30]) {
        setData(value);
        await el.updateComplete;
        expect((el as unknown as { chart?: unknown }).chart === undefined).to.equal(true);
        const table = el.shadowRoot!.querySelector('[part="data-table"]')!;
        expect(table.hasAttribute('data-visually-hidden')).to.equal(false);
        expect(table.textContent).to.include('Sales');
        expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent?.trim()).to.equal('Rendering is unavailable here.');
        const plot = el.shadowRoot!.querySelector<HTMLElement>('[part="plot"]')!;
        const canvas = plot.querySelector('canvas')!;
        expect(getComputedStyle(plot).display).to.equal('none');
        expect(canvas.getClientRects().length).to.equal(0);
        expect(announcementCount()).to.equal(announcementsBefore + 1);
      }
      HTMLCanvasElement.prototype.getContext = original;
      setData(40);
      await waitUntil(() => (el as unknown as { chart?: unknown }).chart !== undefined,
        'Canvas rendering should recover after capability returns', { timeout: 5000 });
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
      await waitUntil(() => {
        const plot = el.shadowRoot!.querySelector<HTMLElement>('[part="plot"]');
        const canvas = plot?.querySelector('canvas');
        const chart = (el as unknown as { chart?: { width: number; height: number } }).chart;
        const plotRect = plot?.getBoundingClientRect();
        const canvasRect = canvas?.getBoundingClientRect();
        return !!plot && getComputedStyle(plot).display !== 'none'
          && !!plotRect && plotRect.width > 0 && plotRect.height > 0
          && !!canvasRect && canvasRect.width > 0 && canvasRect.height > 0
          && !!chart && chart.width > 0 && chart.height > 0;
      }, 'Recovered plot, canvas, and runtime must have nonzero geometry', { timeout: 5000 });
    } finally {
      HTMLCanvasElement.prototype.getContext = original;
      el.remove();
    }
    // A genuine disconnect releases the runtime a microtask later.
    await Promise.resolve();
    expect((el as unknown as { chart?: unknown }).chart === undefined).to.equal(true);
  });
}

for (const tag of ['lr-chart', 'lr-box-plot']) {
  it(`${tag} destroys a peer instance that fails to acquire its context`, async () => {
    const el = document.createElement(tag) as LyraChart | LyraBoxPlot;
    el.style.cssText = 'inline-size: 600px; block-size: 300px';
    const runtime = el as unknown as {
      chart?: { destroy(): void };
      chartJsModule: { Chart: new (...args: unknown[]) => object };
      lastObservedInlineSize?: number;
      samplingWidth?: number;
      resizeDraw: { readonly pending: boolean };
      draw(): void;
    };
    let destroyed = 0;
    let updates = 0;
    try {
      document.body.append(el);
      await waitUntil(() => {
        if (!runtime.chart || el.isUpdatePending) return false;
        if (tag !== 'lr-chart') return true;
        // Initial allocation can schedule a redraw after the peer first becomes available.
        const width = runtime.lastObservedInlineSize;
        return typeof width === 'number' && Number.isFinite(width) && width > 0 &&
          runtime.samplingWidth === Math.floor(width) && !runtime.resizeDraw.pending;
      }, 'Initial chart allocation should settle', { timeout: 5000 });
      runtime.chart!.destroy();
      runtime.chart = undefined;
      runtime.chartJsModule = { Chart: class {
        canvas = null;
        ctx = null;
        destroy() { destroyed++; }
        update() { updates++; }
      } };
      runtime.draw();
      await waitUntil(() => !!el.shadowRoot!.querySelector('[part="error"]'),
        'Failed peer should render its fallback', { timeout: 5000 });
      expect(runtime.chart === undefined).to.equal(true);
      expect(destroyed).to.equal(1);
      expect(updates).to.equal(0);
      expect(el.shadowRoot!.querySelector('[part="error"]') !== null).to.equal(true);
    } finally {
      el.remove();
    }
  });
}

for (const tag of ['lr-chart', 'lr-box-plot']) {
  it(`${tag} retires a throwing renderer and recovers on the next redraw`, async () => {
    const el = document.createElement(tag) as LyraChart | LyraBoxPlot;
    document.body.append(el);
    const runtime = el as unknown as {
      chart?: { update(): void; destroy(): void };
      chartJsModule: { Chart: new (...args: never[]) => object };
      draw(): void;
    };
    try {
      await waitUntil(() => !!runtime.chart);
      const working = runtime.chartJsModule;
      const previous = runtime.chart!;
      const dispose = previous.destroy.bind(previous);
      previous.update = () => { throw new Error('update failed'); };
      previous.destroy = () => { dispose(); throw new Error('dispose failed'); };
      runtime.draw();
      expect(runtime.chart === undefined).to.equal(true);
      let claimed = false;
      let releases = 0;
      const claim = { destroy() { claimed = false; releases++; } };
      runtime.chartJsModule = { Chart: class {
        static getChart() { return claimed ? claim : undefined; }
        constructor() { claimed = true; throw new Error('construct failed'); }
      } };
      runtime.draw();
      expect(releases).to.equal(1);
      await el.updateComplete;
      await waitUntil(() => !!el.shadowRoot!.querySelector('[part="error"]'));
      expect(el.shadowRoot!.querySelector('[part="data-table"]')!.hasAttribute('data-visually-hidden')).to.equal(false);
      runtime.chartJsModule = working;
      runtime.draw();
      await waitUntil(() => !!runtime.chart && !el.shadowRoot!.querySelector('[part="error"]'));
    } finally { el.remove(); }
  });
}

for (const mode of ['dataset', 'datum', 'box'] as const) {
  it(`retires a throwing ${mode} legend renderer without emitting a completed change`, async () => {
    const el = document.createElement(mode === 'box' ? 'lr-box-plot' : 'lr-chart') as LyraChart | LyraBoxPlot;
    el.labels = ['East'];
    if (mode === 'box') {
      const box = el as LyraBoxPlot;
      box.withLegend = true;
      box.datasets = [{ label: 'Orders', data: [{ min: 0, q1: 1, median: 2, q3: 3, max: 4 }] }];
    } else {
      const chart = el as LyraChart;
      chart.type = mode === 'datum' ? 'pie' : 'bar';
      chart.datasets = [{ label: 'Orders', data: [3] }];
    }
    document.body.append(el);
    try {
      const runtime = el as unknown as { chart?: { update(): void } };
      await waitUntil(() => !!runtime.chart && !!el.shadowRoot!.querySelector('[part~="legend-item"]'));
      let commits = 0;
      el.addEventListener(mode === 'datum' ? 'lr-datum-visibility-change' : 'lr-legend-visibility-change', () => { commits++; });
      runtime.chart!.update = () => { throw new Error('Invalid renderer'); };
      el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="legend-item"]')!.click();
      expect(runtime.chart === undefined).to.equal(true);
      expect(commits).to.equal(0);
    } finally { el.remove(); }
  });
}

it('restores keyboard tabindex on cached data-table buttons when the canvas fails or library loading fails', async () => {
  const el = document.createElement('lr-chart') as LyraChart;
  el.withoutAnimation = true;
  el.labels = ['Q1'];
  el.datasets = [{ label: 'Revenue', data: [42] }];
  document.body.append(el);
  try {
    await waitUntil(() => el.chart !== undefined);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector<HTMLButtonElement>('[part="data-table-button"]')?.getAttribute('tabindex')).to.equal('-1');

    const runtime = el as unknown as {
      chart?: { destroy(): void };
      chartJsModule: { Chart: new () => object };
      draw(): void;
    };
    runtime.chart!.destroy();
    runtime.chart = undefined;
    runtime.chartJsModule = {
      Chart: class {
        constructor() { throw new Error('canvas lost'); }
      },
    };
    runtime.draw();
    await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector<HTMLButtonElement>('[part="data-table-button"]')?.getAttribute('tabindex')).to.equal('0');
  } finally {
    el.remove();
  }

  const failing = document.createElement('lr-chart') as LyraChart;
  failing.labels = ['Q1'];
  failing.datasets = [{ label: 'Revenue', data: [42] }];
  let rejectLoad!: (value: null) => void;
  (failing as unknown as { loadLibrary: () => Promise<null> }).loadLibrary = () =>
    new Promise((resolve) => { rejectLoad = resolve; });
  document.body.append(failing);
  try {
    await failing.updateComplete;
    rejectLoad(null);
    await waitUntil(() => failing.shadowRoot!.querySelector('[part="error"]') !== null);
    await failing.updateComplete;
    expect(failing.shadowRoot!.querySelector<HTMLButtonElement>('[part="data-table-button"]')?.getAttribute('tabindex')).to.equal('0');
  } finally {
    failing.remove();
  }
});
