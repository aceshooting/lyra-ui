import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-lite-chart.js';
import type { LyraLiteChart } from '../../lr-lite-chart.js';

const settle = async (el: LyraLiteChart): Promise<LyraLiteChart> => {
  await el.updateComplete;
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  await el.updateComplete;
  return el;
};

const bar = async (): Promise<LyraLiteChart> => settle(await fixture<LyraLiteChart>(html`<lr-lite-chart
  type="bar"
  style="inline-size: 480px; --lr-chart-color-1: #de3264; --lr-chart-grid-color: rgb(12, 140, 90); --lr-chart-tick-color: rgb(120, 30, 200); --lr-chart-tick-font-size: 13px;"
  .labels=${['Alpha', 'Beta']}
  .datasets=${[{ label: 'Score', data: [1, 2] }]}
></lr-lite-chart>`));

const pie = async (): Promise<LyraLiteChart> => settle(await fixture<LyraLiteChart>(html`<lr-lite-chart
  type="pie"
  style="inline-size: 480px; --lr-chart-color-1: rgb(200, 30, 40); --lr-chart-color-2: rgb(20, 160, 60); --lr-chart-color-3: rgb(30, 60, 210);"
  .labels=${['North', 'South', 'East']}
  .datasets=${[{ label: 'Share', data: [3, 2, 1] }]}
></lr-lite-chart>`));

interface Isolated {
  readonly svg: SVGSVGElement;
  readonly style: (element: Element) => CSSStyleDeclaration;
  readonly remove: () => void;
}

/** Parses `markup` as an SVG document and renders it in a blank same-origin frame with no CSS. */
function isolate(markup: string): Isolated {
  const parsed = new DOMParser().parseFromString(markup, 'image/svg+xml');
  expect(parsed.getElementsByTagName('parsererror').length).to.equal(0);
  const frame = document.createElement('iframe');
  frame.width = '640';
  frame.height = '480';
  document.body.append(frame);
  const frameDocument = frame.contentDocument!;
  const svg = frameDocument.importNode(parsed.documentElement, true) as unknown as SVGSVGElement;
  frameDocument.body.append(svg);
  return { svg, style: element => frame.contentWindow!.getComputedStyle(element), remove: () => frame.remove() };
}

const plot = (el: LyraLiteChart): SVGSVGElement => el.shadowRoot!.querySelector('svg')!;
const live = (element: Element): CSSStyleDeclaration => getComputedStyle(element);
const parts = (root: ParentNode, part: string): Element[] => Array.from(root.querySelectorAll(`[part="${part}"]`));

describe('lr-lite-chart standalone SVG export', () => {
  it('resolves bar fills, themed grid strokes and axis typography for an isolated viewer', async () => {
    const el = await bar();
    const markup = el.exportStandaloneSvg();
    expect(markup.startsWith('<svg')).to.equal(true);
    expect(markup.includes('var(')).to.equal(false);
    const isolated = isolate(markup);
    try {
      const { svg, style } = isolated;
      expect(svg.namespaceURI).to.equal('http://www.w3.org/2000/svg');
      expect(markup.includes('xmlns="http://www.w3.org/2000/svg"')).to.equal(true);
      const box = plot(el).getBoundingClientRect();
      expect(Math.round(Number(svg.getAttribute('width')))).to.equal(Math.round(box.width));
      expect(Math.round(Number(svg.getAttribute('height')))).to.equal(Math.round(box.height));
      expect(svg.getAttribute('viewBox')).to.equal(plot(el).getAttribute('viewBox'));

      const liveBars = parts(plot(el), 'bar');
      const bars = parts(svg, 'bar');
      expect(bars.length).to.equal(2);
      expect(live(liveBars[0]!).fill).to.equal('rgb(222, 50, 100)');
      bars.forEach(mark => expect(style(mark).fill).to.equal('rgb(222, 50, 100)'));

      const liveGrid = parts(plot(el), 'grid-line');
      const grid = parts(svg, 'grid-line');
      expect(grid.length).to.be.greaterThan(0);
      expect(grid.length).to.equal(liveGrid.length);
      expect(live(liveGrid[0]!).stroke).to.equal('rgb(12, 140, 90)');
      grid.forEach(line => {
        expect(style(line).stroke).to.equal('rgb(12, 140, 90)');
        expect(style(line).strokeWidth).to.equal(live(liveGrid[0]!).strokeWidth);
      });

      const liveLabels = parts(plot(el), 'axis-label');
      const labels = parts(svg, 'axis-label');
      expect(labels.length).to.be.greaterThan(0);
      labels.forEach((label, index) => {
        const source = live(liveLabels[index]!);
        expect(source.fill).to.equal('rgb(120, 30, 200)');
        expect(style(label).fill).to.equal(source.fill);
        expect(style(label).fontSize).to.equal('13px');
        expect(style(label).fontFamily).to.equal(source.fontFamily);
        expect(style(label).fontWeight).to.equal(source.fontWeight);
        expect(style(label).textAnchor).to.equal(source.textAnchor);
      });
    } finally {
      isolated.remove();
    }
  });

  it('keeps distinct pie slice colors in an isolated viewer', async () => {
    const el = await pie();
    const markup = el.exportStandaloneSvg();
    expect(markup.includes('var(')).to.equal(false);
    const isolated = isolate(markup);
    try {
      const slices = parts(isolated.svg, 'slice').map(slice => isolated.style(slice).fill);
      expect(slices).to.deep.equal(parts(plot(el), 'slice').map(slice => live(slice).fill));
      expect(slices).to.deep.equal(['rgb(200, 30, 40)', 'rgb(20, 160, 60)', 'rgb(30, 60, 210)']);
    } finally {
      isolated.remove();
    }
  });

  it('never modifies the live plot', async () => {
    const el = await bar();
    const before = new XMLSerializer().serializeToString(plot(el));
    el.exportStandaloneSvg();
    expect(new XMLSerializer().serializeToString(plot(el))).to.equal(before);
  });

  it('returns standalone SVG from exportData(\'svg\') by default and raw markup when standalone is false', async () => {
    const el = await bar();
    const standalone = el.exportStandaloneSvg();
    const raw = new XMLSerializer().serializeToString(plot(el));
    expect(el.exportData('svg')).to.equal(standalone);
    expect(el.exportData('svg', {})).to.equal(standalone);
    expect(el.exportData('svg', { standalone: true })).to.equal(standalone);
    expect(standalone.includes('var(')).to.equal(false);
    expect(el.exportData('svg', { standalone: false })).to.equal(raw);
    expect(raw.includes('var(--lr-chart-color-1')).to.equal(true);
  });

  it('composites Canvas 2D overlay marks into standalone SVG export for canvas-mode charts', async () => {
    const count = 600;
    const labels = Array.from({ length: count }, (_, index) => `p${index}`);
    const data = Array.from({ length: count }, (_, index) => Math.sin(index / 25) * 50 + 60);
    const el = await settle(await fixture<LyraLiteChart>(html`<lr-lite-chart
      type="line"
      renderer="canvas"
      style="inline-size: 480px; block-size: 240px; --lr-chart-color-1: rgb(25, 110, 210);"
      .labels=${labels}
      .datasets=${[{ label: 'Signal', data }]}
    ></lr-lite-chart>`));
    const canvas = el.shadowRoot!.querySelector<HTMLCanvasElement>('[part="plot-canvas"]');
    expect(canvas !== null && canvas.width > 0 && canvas.height > 0).to.equal(true);

    const markup = el.exportStandaloneSvg();
    expect(markup.startsWith('<svg')).to.equal(true);
    expect(markup.includes('var(')).to.equal(false);
    expect(el.exportData('svg')).to.equal(markup);

    const parsed = new DOMParser().parseFromString(markup, 'image/svg+xml');
    expect(parsed.getElementsByTagName('parsererror').length).to.equal(0);
    const overlay = parsed.querySelector('image[part="plot-canvas-overlay"]');
    expect(overlay !== null, 'canvas overlay image must be composited into standalone SVG').to.equal(true);
    expect(overlay!.getAttribute('href')?.startsWith('data:image/png;base64,')).to.equal(true);
    const viewBox = (parsed.documentElement.getAttribute('viewBox') ?? '').split(/\s+/).map(Number);
    expect(Number(overlay!.getAttribute('x'))).to.equal(viewBox[0]);
    expect(Number(overlay!.getAttribute('y'))).to.equal(viewBox[1]);
    expect(Number(overlay!.getAttribute('width'))).to.equal(viewBox[2]);
    expect(Number(overlay!.getAttribute('height'))).to.equal(viewBox[3]);
  });

  it('returns an empty standalone SVG while loading or pending an update', async () => {
    const el = await bar();
    el.loading = true;
    await el.updateComplete;
    expect(el.exportStandaloneSvg()).to.equal('');
    expect(el.exportData('svg')).to.equal('');
    el.loading = false;
    await settle(el);
    expect(el.exportStandaloneSvg().startsWith('<svg')).to.equal(true);
  });

  it('resolves gradient stop colors and preserves same-document fragment URLs in standalone SVG', async () => {
    const el = await bar();
    const liveSvg = plot(el);
    const svgNs = 'http://www.w3.org/2000/svg';
    const defs = document.createElementNS(svgNs, 'defs');
    const grad = document.createElementNS(svgNs, 'linearGradient');
    grad.setAttribute('id', 'test-export-grad');
    const stop = document.createElementNS(svgNs, 'stop');
    stop.setAttribute('offset', '0%');
    stop.style.setProperty('stop-color', 'var(--lr-chart-color-1)');
    stop.style.setProperty('stop-opacity', '0.5');
    grad.append(stop);
    const clip = document.createElementNS(svgNs, 'clipPath');
    clip.setAttribute('id', 'test-export-clip');
    const clipRect = document.createElementNS(svgNs, 'rect');
    clipRect.setAttribute('width', '100');
    clipRect.setAttribute('height', '100');
    clip.append(clipRect);
    defs.append(grad, clip);
    const probe = document.createElementNS(svgNs, 'rect');
    probe.setAttribute('part', 'fragment-probe');
    probe.setAttribute('width', '20');
    probe.setAttribute('height', '20');
    probe.style.setProperty('fill', 'url(#test-export-grad)');
    probe.style.setProperty('clip-path', 'url(#test-export-clip)');
    liveSvg.append(defs, probe);
    try {
      const markup = el.exportStandaloneSvg();
      expect(markup.includes('var(')).to.equal(false);
      const isolated = isolate(markup);
      try {
        const exportedStop = isolated.svg.querySelector('#test-export-grad stop')!;
        expect(exportedStop.getAttribute('stop-color')).to.equal('rgb(222, 50, 100)');
        expect(Number(exportedStop.getAttribute('stop-opacity'))).to.be.closeTo(0.5, 0.01);
        const exportedProbe = isolated.svg.querySelector('[part="fragment-probe"]')!;
        expect(exportedProbe.getAttribute('fill')).to.equal('url(#test-export-grad)');
        expect(exportedProbe.getAttribute('clip-path')).to.equal('url(#test-export-clip)');
      } finally {
        isolated.remove();
      }
    } finally {
      defs.remove();
      probe.remove();
    }
  });

  it('materializes assigned slot="center" content into concrete SVG <text> nodes in exportStandaloneSvg()', async () => {
    const el = await settle(await fixture<LyraLiteChart>(html`<lr-lite-chart
      type="doughnut"
      style="inline-size: 360px; --lr-chart-color-1: rgb(200, 30, 40); --lr-chart-color-2: rgb(20, 160, 60);"
      .labels=${['Pass', 'Fail']}
      .datasets=${[{ label: 'Checks', data: [8, 2] }]}
    >
      <div slot="center" style="color: rgb(15, 25, 35); font-size: 18px; font-weight: 700;">
        <div>80%</div>
        <div style="color: rgb(90, 95, 100); font-size: 11px; font-weight: 400;">Passing</div>
      </div>
    </lr-lite-chart>`));
    const markup = el.exportStandaloneSvg();
    expect(markup.includes('<slot')).to.equal(false);
    expect(markup.includes('<foreignObject')).to.equal(false);
    expect(markup.includes('var(')).to.equal(false);
    const isolated = isolate(markup);
    try {
      const texts = [...isolated.svg.querySelectorAll('[part="center"] text')];
      expect(texts.map((node) => node.textContent)).to.deep.equal(['80%', 'Passing']);
      expect(isolated.style(texts[0]!).fill).to.equal('rgb(15, 25, 35)');
      expect(isolated.style(texts[0]!).fontSize).to.equal('18px');
      expect(isolated.style(texts[0]!).fontWeight).to.equal('700');
      expect(isolated.style(texts[1]!).fill).to.equal('rgb(90, 95, 100)');
      expect(isolated.style(texts[1]!).fontSize).to.equal('11px');
      expect(Number(texts[1]!.getAttribute('y'))).to.be.greaterThan(Number(texts[0]!.getAttribute('y')));
      // Live DOM keeps its original foreignObject and slot untouched.
      expect(plot(el).querySelector('foreignObject slot[name="center"]') !== null).to.equal(true);
    } finally {
      isolated.remove();
    }
  });

  it('returns an empty standalone SVG when the owner realm has no XMLSerializer', async () => {
    const el = await bar();
    const descriptor = Object.getOwnPropertyDescriptor(window, 'XMLSerializer');
    try {
      Object.defineProperty(window, 'XMLSerializer', { configurable: true, value: undefined });
      expect(el.exportStandaloneSvg()).to.equal('');
    } finally {
      if (descriptor) Object.defineProperty(window, 'XMLSerializer', descriptor);
      else Reflect.deleteProperty(window, 'XMLSerializer');
    }
  });
});

it('exports loose center text and separately styled children, without markup comments', async () => {
  const el = await fixture<LyraLiteChart>(html`<lr-lite-chart type="doughnut" style="inline-size: 360px"
    .labels=${['Pass', 'Fail']} .datasets=${[{ label: 'Checks', data: [8, 2] }]}></lr-lite-chart>`);
  const center = document.createElement('div');
  center.slot = 'center';
  const child = document.createElement('div');
  child.textContent = 'Passing';
  center.append('80%', document.createComment('internal note'), child);
  el.append(center);
  await waitUntil(() => el.exportStandaloneSvg().includes('Passing'));
  const parsed = new DOMParser().parseFromString(el.exportStandaloneSvg(), 'image/svg+xml');
  expect([...parsed.querySelectorAll('[part="center"] text')].map((node) => node.textContent)).to.deep.equal(['80%', 'Passing']);
});
