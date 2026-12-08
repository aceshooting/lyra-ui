import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { setForcedColors } from '../../../../test/wtr-media.js';
import '../../lr-chart.js';
import '../../lr-lite-chart.js';

for (const mode of ['light', 'dark', 'forced'] as const) {
  it(`draws canvas annotation labels with glyph outlines and no rectangular backdrop in ${mode}`, async () => {
    const host = await fixture<HTMLElement>(html`<div style="width: 420px"></div>`);
    const chart = document.createElement('lr-chart');
    chart.labels = ['A', 'B', 'C'];
    chart.datasets = [{ label: 'Band', type: 'band', lower: [2, 2, 2], upper: [8, 8, 8], color: 'rgb(51, 102, 153)' }];
    chart.annotations = [{ value: 5, label: 'Target line' }, { from: 6, to: 7, label: 'Expected range' }];
    chart.withoutAnimation = true;
    chart.style.setProperty('--lr-color-text', mode === 'dark' ? 'rgb(244, 244, 244)' : 'rgb(11, 11, 11)');
    chart.style.setProperty('--lr-color-surface', mode === 'dark' ? 'rgb(12, 12, 12)' : 'rgb(245, 245, 245)');
    const context = CanvasRenderingContext2D.prototype;
    const { fill, fillText, strokeText } = context;
    const strokes = new Map<string, string>();
    const inks = new Map<string, string>();
    const fills = new Set<string>();
    const owned = (ctx: CanvasRenderingContext2D) => ctx.canvas.getRootNode() === chart.shadowRoot;
    const labels = /Target line|Expected range/;
    context.fill = function (...args: unknown[]) {
      if (owned(this)) fills.add(String(this.fillStyle));
      Reflect.apply(fill, this, args);
    };
    context.fillText = function (text, ...args) {
      if (owned(this) && labels.test(text)) inks.set(text, String(this.fillStyle));
      fillText.call(this, text, ...args);
    };
    context.strokeText = function (text, ...args) {
      if (owned(this) && labels.test(text)) strokes.set(text, String(this.strokeStyle));
      strokeText.call(this, text, ...args);
    };
    try {
      if (mode === 'forced') await setForcedColors('active');
      host.append(chart);
      await waitUntil(() => inks.size === 2, 'both labels painted on the real chart canvas', { timeout: 10_000 });
      expect([...fills]).not.to.include('rgba(0, 0, 0, 0.8)');
      expect(strokes.size, 'both labels have a glyph outline').to.equal(2);
      for (const [label, ink] of inks) expect(strokes.get(label)).to.be.a('string').and.not.equal(ink);
      expect(chart.shadowRoot!.querySelector('[part="description"]')!.textContent).to.include('Target line');
    } finally {
      chart.remove();
      context.fill = fill;
      context.fillText = fillText;
      context.strokeText = strokeText;
      if (mode === 'forced') await setForcedColors('none');
    }
  });
}

it('keeps lite chart labels readable while preserving arbitrary band fills and exposed names', async () => {
  for (const mode of ['light', 'dark', 'forced'] as const) {
    const ink = mode === 'dark' ? 'rgb(245, 245, 245)' : 'rgb(10, 10, 10)';
    const surface = mode === 'dark' ? 'rgb(10, 10, 10)' : 'rgb(245, 245, 245)';
    try {
      if (mode === 'forced') await setForcedColors('active');
      const chart = await fixture(html`<lr-lite-chart data-lr-theme-scope style=${`width:240px;--lr-color-text:${ink};--lr-color-surface:${surface}`}
        .labels=${['A', 'B', 'C']}
        .datasets=${[{ label: 'Series', data: [1, 2, 3], color: ink }]}
        .categoryBands=${[{ start: 0, end: 0, label: 'Painted strip', placement: 'strip', fill: ink }]}
        .annotations=${[{ axis: 'x', value: 0, label: 'Reference at the first category' }]}></lr-lite-chart>`);
      const root = chart.shadowRoot!;
      await waitUntil(() => !!root.querySelector('[part="annotation"] text'));
      const band = root.querySelector('[part="category-band-fill"]')!;
      const annotation = root.querySelector('[part="annotation"]')!;
      const categoryLabel = root.querySelector<SVGTextElement>('[part="category-band-label"]')!;
      const axisLabel = annotation.querySelector<SVGTextElement>('text')!;
      if (mode === 'forced') {
        expect(matchMedia('(forced-colors: active)').matches).to.equal(true);
        expect(axisLabel.ownerSVGElement!.hasAttribute('data-forced-colors')).to.equal(true);
      } else {
        expect(getComputedStyle(band).fill).to.equal(ink);
      }
      for (const label of [categoryLabel, axisLabel]) {
        const style = getComputedStyle(label);
        expect(style.stroke).not.to.equal('none');
        expect(style.stroke).not.to.equal(style.fill);
        expect(style.paintOrder).to.match(/^stroke/);
      }
      expect(root.querySelector('[part="category-band"]')!.getAttribute('aria-label')).to.equal('Painted strip');
      expect(annotation.getAttribute('aria-label')).to.equal('Reference at the first category');
    } finally {
      if (mode === 'forced') await setForcedColors('none');
    }
  }
});


for (const direction of ['ltr', 'rtl']) {
  it(`fits a long axis annotation at the chart edge in ${direction}`, async () => {
    const name = 'Reference at the first calendar category with a long explanation';
    const chart = await fixture(html`<lr-lite-chart dir=${direction} style="width: 240px"
      .labels=${['A', 'B', 'C']} .datasets=${[{ label: 'Count', data: [1, 2, 3] }]}
      .annotations=${[{ axis: 'x', value: 0, label: name }]}></lr-lite-chart>`);
    const root = chart.shadowRoot!;
    await waitUntil(() => !!root.querySelector('[part="annotation"] text'));
    const label = root.querySelector<SVGTextElement>('[part="annotation"] text')!;
    const box = label.getBBox();
    expect(box.x).to.be.at.least(0);
    expect(box.x + box.width).to.be.at.most(label.ownerSVGElement!.viewBox.baseVal.width);
    expect(label.textContent).to.match(/…$/);
    expect(label.parentElement!.getAttribute('aria-label')).to.equal(name);
    await expect(chart).to.be.accessible();
  });

  it(`centers box annotation labels within plot bounds without edge clipping in ${direction}`, async () => {
    const host = await fixture<HTMLElement>(html`<div dir=${direction} style="inline-size: 22rem"></div>`);
    const chart = document.createElement('lr-chart');
    chart.type = 'line';
    chart.height = '16rem';
    chart.withoutAnimation = true;
    chart.labels = ['Baseline', 'Warning', 'Elevated', 'Breach'];
    chart.datasets = [{ label: 'Response latency (ms)', data: [18, 32, 55, 82] }];
    chart.annotations = [
      { value: 60, label: 'Service target: 60 ms', tone: 'success' },
      { from: 0, to: 24, label: 'Fast response band', tone: 'neutral' },
    ];
    const context = CanvasRenderingContext2D.prototype;
    const { fillText } = context;
    let painted: { x: number; textAlign: CanvasTextAlign; width: number } | undefined;
    context.fillText = function (text, x, y, maxWidth) {
      if (this.canvas.getRootNode() === chart.shadowRoot && text.includes('Fast response band')) {
        painted = { x, textAlign: this.textAlign, width: this.measureText(text).width };
      }
      if (maxWidth === undefined) fillText.call(this, text, x, y);
      else fillText.call(this, text, x, y, maxWidth);
    };
    try {
      host.append(chart);
      await waitUntil(() => painted !== undefined, 'box annotation label never painted', { timeout: 10_000 });
      const runtime = (chart as unknown as { chart?: { chartArea: { left: number; right: number } } }).chart!;
      const area = runtime.chartArea;
      expect(painted!.textAlign).to.equal('center');
      expect(painted!.x).to.be.closeTo((area.left + area.right) / 2, 2);
      expect(painted!.x - painted!.width / 2, 'left label edge stays inside plot area').to.be.at.least(area.left - 1);
      expect(painted!.x + painted!.width / 2, 'right label edge stays inside plot area').to.be.at.most(area.right + 1);
    } finally {
      chart.remove();
      context.fillText = fillText;
    }
  });
}

it('draws box annotations as transparent dashed outlines beneath datasets in forced-colors mode', async () => {
  const host = await fixture<HTMLElement>(html`<div style="inline-size: 22rem"></div>`);
  const chart = document.createElement('lr-chart');
  chart.type = 'line';
  chart.height = '16rem';
  chart.withoutAnimation = true;
  chart.labels = ['Q1', 'Q2', 'Q3'];
  chart.datasets = Array.from({ length: 8 }, (_, index) => ({
    label: `Series ${index + 1}`,
    data: [index + 1, 9 - index, index + 2],
  }));
  chart.annotations = [{ from: 0, to: 24, label: 'Fast response band', tone: 'neutral' }];
  try {
    await setForcedColors('active');
    host.append(chart);
    await waitUntil(
      () => (chart as unknown as { chart?: { chartArea?: { width: number } } }).chart?.chartArea?.width,
      'forced-colors chart never initialized',
      { timeout: 10_000 },
    );
    const config = (chart as unknown as {
      buildConfig(): { options: { plugins: { annotation: { annotations: Record<string, Record<string, unknown>> } } } };
    }).buildConfig();
    const box = config.options.plugins.annotation.annotations['lr-annotation-0']!;
    expect(box['type']).to.equal('box');
    expect(box['drawTime']).to.equal('beforeDatasetsDraw');
    expect(box['backgroundColor']).to.equal('transparent');
    expect(box['borderWidth']).to.equal(2);
    expect(box['borderDash']).to.deep.equal([4, 4]);
    const boxLabel = box['label'] as Record<string, unknown>;
    expect(boxLabel['drawTime']).to.equal('afterDatasetsDraw');
    expect(boxLabel['textAlign']).to.equal('center');
  } finally {
    chart.remove();
    await setForcedColors('none');
  }
});
