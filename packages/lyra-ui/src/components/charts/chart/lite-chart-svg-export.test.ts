import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import { captureDevWarnings } from '../../../../test/expected-dev-warnings.js';
import '../../lr-lite-chart.js';
import type { LyraLiteChart } from '../../lr-lite-chart.js';
import { exportLiteChartStandaloneSvg } from './lite-chart-export.js';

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

it('warns and triggers export runtime loading when exportStandaloneSvg runs before the runtime settles', async () => {
  const el = document.createElement('lr-lite-chart') as LyraLiteChart;
  el.layout = 'scroll';
  el.labels = ['A'];
  el.datasets = [{ label: 'S', data: [1] }];
  (el as unknown as { performUpdate(): void }).performUpdate();
  let initial = '';
  const warnings = await captureDevWarnings(() => {
    initial = el.exportStandaloneSvg();
  }, ['lyra-lite-chart-export:']);
  expect(initial).to.equal('');
  expect(warnings.length).to.equal(1);
  expect(warnings[0]).to.include('standalone SVG export');
  await captureDevWarnings(async () => {
    await waitUntil(() => el.exportStandaloneSvg().startsWith('<svg'), 'detached export runtime loaded');
  }, ['lyra-lite-chart-export:']);
});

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

  for (const type of ['bar', 'line', 'scatter', 'pie'] as const) {
    it(`exports the complete ${type} plot right after updateComplete, before the first size report`, async () => {
      const observer = window.ResizeObserver;
      window.ResizeObserver = class { observe(): void {} unobserve(): void {} disconnect(): void {} };
      try {
        const el = document.createElement('lr-lite-chart') as LyraLiteChart;
        el.type = type;
        el.labels = ['Alpha', 'Beta', 'Gamma'];
        el.datasets = [type === 'scatter'
          ? { label: 'Score', data: [], points: [{ x: 1, y: 2 }, { x: 2, y: 5 }, { x: 3, y: 3 }] }
          : { label: 'Score', data: [1, 3, 2] }];
        el.style.inlineSize = '480px';
        (await fixture<HTMLElement>(html`<div></div>`)).append(el);
        await el.updateComplete;
        const first = type === 'line' ? el.exportData('svg') : el.exportStandaloneSvg();
        const raw = el.exportData('svg', { standalone: false });
        const marks = el.shadowRoot!.querySelectorAll('svg [data-mark-index]').length;
        expect(marks).to.equal(3);
        for (const text of [first, raw]) {
          const parsed = new DOMParser().parseFromString(text, 'image/svg+xml');
          expect(parsed.querySelectorAll('[data-mark-index]').length).to.equal(marks);
          expect(parsed.documentElement.getAttribute('viewBox')!.split(' ')[2]).to.equal('480');
        }
        expect(el.exportData('svg')).to.equal(first);
      } finally { window.ResizeObserver = observer; }
    });
  }

  it('exports a scrolling plot at its rendered height right after updateComplete', async () => {
    const holder = await fixture<HTMLElement>(html`<div></div>`);
    const el = document.createElement('lr-lite-chart') as LyraLiteChart;
    Object.assign(el, { type: 'bar', layout: 'scroll', labels: ['Alpha'], datasets: [{ label: 'Score', data: [1] }] });
    holder.append(el);
    await el.updateComplete;
    const immediate = el.exportStandaloneSvg();
    await settle(el);
    expect(immediate).to.include('data-mark-index');
    expect(immediate).to.equal(el.exportStandaloneSvg());
  });

  it('settles while hidden and exports the plot as soon as it is shown', async () => {
    const holder = await fixture<HTMLElement>(html`<div hidden style="inline-size: 480px"><lr-lite-chart type="bar"
      .labels=${['Alpha']} .datasets=${[{ label: 'Score', data: [1] }]}></lr-lite-chart></div>`);
    const el = holder.querySelector<LyraLiteChart>('lr-lite-chart')!;
    await el.updateComplete;
    expect([el.exportStandaloneSvg(), el.exportData('png')]).to.deep.equal(['', '']);
    holder.hidden = false;
    expect(el.exportData('svg', { standalone: false })).to.include('data-mark-index');
    expect(el.exportStandaloneSvg()).to.include('data-mark-index');
    el.remove();
    await el.updateComplete;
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

describe('lite-chart-export standalone SVG resolver and overlay boundaries', () => {
  const svgNs = 'http://www.w3.org/2000/svg';

  function makeCanvas(width = 16, height = 16): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = 'rgb(10, 20, 30)';
      ctx.fillRect(0, 0, width, height);
    }
    return canvas;
  }

  it('synthesizes viewBox from measured box, handles zero-sized SVGs, canvas errors, non-PNG data URLs, and axis-title placement', async () => {
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    const canvas = makeCanvas();

    // 1. Sized SVG without viewBox attribute synthesizes viewBox from bounding box and appends canvas overlay.
    const sized = document.createElementNS(svgNs, 'svg');
    sized.id = 'root-sized-svg';
    sized.style.width = '120px';
    sized.style.height = '60px';
    const title = document.createElementNS(svgNs, 'text');
    title.setAttribute('part', 'axis-title');
    title.textContent = 'Time';
    sized.append(title);
    host.append(sized);

    const sizedMarkup = exportLiteChartStandaloneSvg(sized, document, { canvasEl: canvas });
    const sizedDoc = new DOMParser().parseFromString(sizedMarkup, 'image/svg+xml');
    expect(sizedDoc.documentElement.getAttribute('viewBox')).to.equal('0 0 120 60');
    const sizedOverlay = sizedDoc.querySelector('image[part="plot-canvas-overlay"]');
    expect(sizedOverlay !== null).to.equal(true);
    expect(sizedOverlay!.nextElementSibling?.getAttribute('part')).to.equal('axis-title');

    // 2. Axis title nested inside a <g> falls back to appending the overlay to the root SVG.
    title.remove();
    const group = document.createElementNS(svgNs, 'g');
    group.append(title);
    sized.append(group);
    const nestedMarkup = exportLiteChartStandaloneSvg(sized, document, { canvasEl: canvas });
    const nestedDoc = new DOMParser().parseFromString(nestedMarkup, 'image/svg+xml');
    expect(nestedDoc.documentElement.lastElementChild?.getAttribute('part')).to.equal('plot-canvas-overlay');

    // 3. Canvas toDataURL throwing or returning a non-PNG URL skips the overlay cleanly.
    const throwingCanvas = makeCanvas();
    throwingCanvas.toDataURL = () => {
      throw new DOMException('tainted', 'SecurityError');
    };
    const thrownDoc = new DOMParser().parseFromString(
      exportLiteChartStandaloneSvg(sized, document, { canvasEl: throwingCanvas }),
      'image/svg+xml',
    );
    expect(thrownDoc.querySelector('image[part="plot-canvas-overlay"]') === null).to.equal(true);

    const nonPngCanvas = makeCanvas();
    nonPngCanvas.toDataURL = () => 'data:,';
    const nonPngDoc = new DOMParser().parseFromString(
      exportLiteChartStandaloneSvg(sized, document, { canvasEl: nonPngCanvas }),
      'image/svg+xml',
    );
    expect(nonPngDoc.querySelector('image[part="plot-canvas-overlay"]') === null).to.equal(true);

    // 4. Hidden (0x0) SVG with invalid viewBox skips both box attributes and canvas overlay.
    const hidden = document.createElementNS(svgNs, 'svg');
    hidden.setAttribute('viewBox', 'not-a-box');
    hidden.style.display = 'none';
    host.append(hidden);
    const hiddenDoc = new DOMParser().parseFromString(
      exportLiteChartStandaloneSvg(hidden, document, { canvasEl: canvas }),
      'image/svg+xml',
    );
    expect(hiddenDoc.documentElement.hasAttribute('width')).to.equal(false);
    expect(hiddenDoc.querySelector('image[part="plot-canvas-overlay"]') === null).to.equal(true);
  });

  it('normalizes same-document, relative, cross-origin, malformed, and fallback fragment URLs, display:none subtrees, opaque stops, and circle radii', async () => {
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    const svgEl = document.createElementNS(svgNs, 'svg');
    svgEl.id = 'svg-root-fragment';
    svgEl.setAttribute('viewBox', '0 0 100 100');
    svgEl.style.width = '100px';
    svgEl.style.height = '100px';

    const defs = document.createElementNS(svgNs, 'defs');
    const grad = document.createElementNS(svgNs, 'linearGradient');
    grad.id = 'grad-1';
    const opaqueStop = document.createElementNS(svgNs, 'stop');
    opaqueStop.setAttribute('offset', '0%');
    opaqueStop.setAttribute('stop-color', 'rgb(10, 20, 30)');
    opaqueStop.setAttribute('stop-opacity', '1');
    const alphaStop = document.createElementNS(svgNs, 'stop');
    alphaStop.setAttribute('offset', '100%');
    alphaStop.setAttribute('stop-color', 'rgba(10, 20, 30, 0.4)');
    grad.append(opaqueStop, alphaStop);

    const clip = document.createElementNS(svgNs, 'clipPath');
    clip.id = 'clip-1';
    const clipRect = document.createElementNS(svgNs, 'rect');
    clipRect.setAttribute('width', '50');
    clipRect.setAttribute('height', '50');
    clip.append(clipRect);
    defs.append(grad, clip);

    const docBase = document.URL.split('#')[0]!;
    const relBase = `${location.pathname}${location.search}`;

    // Element exercising same-doc absolute URL, cross-origin URL, malformed URL, missing id, and trailing junk.
    const probeA = document.createElementNS(svgNs, 'rect');
    probeA.id = 'probe-a';
    probeA.setAttribute('clip-path', `url("${docBase}#clip-1")`);
    probeA.setAttribute('filter', 'url("https://example.invalid/defs.svg#clip-1")');
    probeA.setAttribute('marker-start', 'url("http://[::1:bad#clip-1")');
    probeA.setAttribute('marker-mid', 'url(#missing-fragment)');
    probeA.setAttribute('marker-end', 'url(#clip-1) trailing');

    // Relative same-document fragment URL read from attribute fallback consistently across engines.
    const probeRel = document.createElementNS(svgNs, 'rect');
    probeRel.id = 'probe-rel';
    probeRel.setAttribute('clip-path', `url("${relBase}#clip-1")`);

    const probeB = document.createElementNS(svgNs, 'rect');
    probeB.id = 'probe-b';
    probeB.style.setProperty('filter', 'opacity(0.5)');
    probeB.style.setProperty('fill', 'url(#grad-1) rgb(12, 34, 56)');

    const probeC = document.createElementNS(svgNs, 'rect');
    probeC.id = 'probe-c';
    probeC.style.setProperty('fill', 'url(#grad-1) rgba(12, 34, 56, 0.5)');
    probeC.style.setProperty('stroke', 'url(#grad-1) none');

    // Hidden subtree must become display="none" without descending.
    const hiddenGroup = document.createElementNS(svgNs, 'g');
    hiddenGroup.id = 'hidden-group';
    hiddenGroup.style.display = 'none';
    const hiddenChild = document.createElementNS(svgNs, 'rect');
    hiddenChild.id = 'hidden-child';
    hiddenGroup.append(hiddenChild);

    // Circles with positive radius, zero radius, and auto radius.
    const cPos = document.createElementNS(svgNs, 'circle');
    cPos.id = 'c-pos';
    cPos.setAttribute('r', '7');
    const cZero = document.createElementNS(svgNs, 'circle');
    cZero.id = 'c-zero';
    cZero.setAttribute('r', '5');
    cZero.style.setProperty('r', '0px');
    const cAuto = document.createElementNS(svgNs, 'circle');
    cAuto.id = 'c-auto';
    cAuto.setAttribute('r', '4');

    // Stray <slot> outside foreignObject must be stripped.
    const straySlot = document.createElement('slot');
    straySlot.setAttribute('name', 'stray');

    svgEl.append(defs, probeA, probeRel, probeB, probeC, hiddenGroup, cPos, cZero, cAuto, straySlot);
    host.append(svgEl);

    // Also test a synthetic getComputedStyle response for engine-rare values: empty fill/opacity,
    // empty inherited properties, context-fill fallback, auto circle radius, and empty stop styles.
    const synthStopAttr = document.createElementNS(svgNs, 'stop');
    synthStopAttr.id = 'synth-stop-attr';
    synthStopAttr.setAttribute('stop-color', 'rgb(1, 2, 3)');
    synthStopAttr.setAttribute('stop-opacity', '0.5');
    const synthStopBlank = document.createElementNS(svgNs, 'stop');
    synthStopBlank.id = 'synth-stop-blank';
    grad.append(synthStopAttr, synthStopBlank);

    const probeSynth = document.createElementNS(svgNs, 'rect');
    probeSynth.id = 'probe-synth';
    probeSynth.setAttribute('fill', 'red');
    probeSynth.setAttribute('font-style', 'italic');
    const probeCtx = document.createElementNS(svgNs, 'rect');
    probeCtx.id = 'probe-ctx';
    svgEl.append(probeSynth, probeCtx);

    const origComputed = window.getComputedStyle.bind(window);
    window.getComputedStyle = ((target: Element, pseudo?: string | null) => {
      const base = origComputed(target, pseudo);
      if (target === probeSynth) {
        return {
          display: 'inline',
          getPropertyValue: () => '',
        } as unknown as CSSStyleDeclaration;
      }
      if (target === probeCtx) {
        return {
          display: 'inline',
          getPropertyValue: (name: string) => {
            if (name === 'fill') return 'url(#grad-1) context-fill';
            if (name === 'stroke') return 'url(#grad-1) not-a-color';
            if (name === 'fill-opacity') return 'not-a-number';
            return base.getPropertyValue(name);
          },
        } as unknown as CSSStyleDeclaration;
      }
      if (target === synthStopAttr || target === synthStopBlank) {
        return {
          display: 'inline',
          getPropertyValue: () => '',
        } as unknown as CSSStyleDeclaration;
      }
      if (target === probeRel) {
        return {
          display: 'inline',
          getPropertyValue: (name: string) => (name === 'clip-path' ? 'none' : base.getPropertyValue(name)),
        } as unknown as CSSStyleDeclaration;
      }
      if (target === cAuto) {
        return {
          display: 'inline',
          getPropertyValue: (name: string) => (name === 'r' ? 'auto' : base.getPropertyValue(name)),
        } as unknown as CSSStyleDeclaration;
      }
      return base;
    }) as typeof window.getComputedStyle;

    try {
      const markup = exportLiteChartStandaloneSvg(svgEl, undefined);
      const doc = new DOMParser().parseFromString(markup, 'image/svg+xml');
      expect(doc.getElementsByTagName('parsererror').length).to.equal(0);
      expect(doc.querySelectorAll('slot').length).to.equal(0);

      const outA = doc.getElementById('probe-a')!;
      expect(outA.getAttribute('clip-path')).to.equal('url(#clip-1)');
      expect(outA.hasAttribute('filter')).to.equal(false);
      expect(outA.hasAttribute('marker-start')).to.equal(false);
      expect(outA.hasAttribute('marker-mid')).to.equal(false);
      expect(outA.hasAttribute('marker-end')).to.equal(false);
      expect(doc.getElementById('probe-rel')!.getAttribute('clip-path')).to.equal('url(#clip-1)');

      const outB = doc.getElementById('probe-b')!;
      expect(outB.getAttribute('fill')).to.equal('url(#grad-1) rgb(12, 34, 56)');
      const outC = doc.getElementById('probe-c')!;
      expect(outC.getAttribute('fill')).to.match(/^url\(#grad-1\) rgba\(12, 34, 56, 0\.5\d*\)$/);
      expect(outC.getAttribute('stroke')).to.equal('url(#grad-1) none');

      const outCtx = doc.getElementById('probe-ctx')!;
      expect(outCtx.getAttribute('fill')).to.equal('url(#grad-1) context-fill');
      expect(outCtx.getAttribute('stroke')).to.equal('url(#grad-1) not-a-color');

      const outSynth = doc.getElementById('probe-synth')!;
      expect(outSynth.getAttribute('fill')).to.equal('none');
      expect(outSynth.hasAttribute('font-style')).to.equal(false);

      expect(doc.getElementById('hidden-group')!.getAttribute('display')).to.equal('none');
      expect(doc.getElementById('c-pos')!.getAttribute('r')).to.equal('7');
      expect(doc.getElementById('c-zero')!.hasAttribute('r')).to.equal(false);
      expect(doc.getElementById('c-auto')!.getAttribute('r')).to.equal('4');

      const outOpaque = doc.querySelector('#grad-1 stop[offset="0%"]')!;
      expect(outOpaque.hasAttribute('stop-opacity')).to.equal(false);
      const outSynthStop = doc.getElementById('synth-stop-attr')!;
      expect(outSynthStop.getAttribute('stop-color')).to.equal('rgb(1, 2, 3)');
      expect(outSynthStop.getAttribute('stop-opacity')).to.equal('0.5');
      const outBlankStop = doc.getElementById('synth-stop-blank')!;
      expect(outBlankStop.hasAttribute('stop-color')).to.equal(false);
      expect(outBlankStop.hasAttribute('stop-opacity')).to.equal(false);
    } finally {
      window.getComputedStyle = origComputed;
    }

    // When canvas 2D readback is unavailable, color() and resolveFallbackPaint() degrade safely.
    const origGetContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = (() => null) as typeof origGetContext;
    try {
      const degraded = exportLiteChartStandaloneSvg(svgEl, document);
      expect(degraded.startsWith('<svg')).to.equal(true);
    } finally {
      HTMLCanvasElement.prototype.getContext = origGetContext;
    }
  });

  it('handles non-finite foreignObject coordinates, undefined ownerDocument, and non-HTML center slots', async () => {
    const doughnut = await settle(await fixture<LyraLiteChart>(html`<lr-lite-chart
      type="doughnut"
      style="inline-size: 320px;"
      .labels=${['A', 'B']}
      .datasets=${[{ label: 'Share', data: [7, 3] }]}
    ><span slot="center">70%</span></lr-lite-chart>`));

    const liveSvg = plot(doughnut);
    const fo = liveSvg.querySelector('foreignObject')!;
    const saved = ['x', 'y', 'width', 'height'].map((attr) => [attr, fo.getAttribute(attr)] as const);
    for (const [attr] of saved) fo.setAttribute(attr, 'nan');
    try {
      const markup = exportLiteChartStandaloneSvg(liveSvg, undefined);
      const doc = new DOMParser().parseFromString(markup, 'image/svg+xml');
      const text = doc.querySelector('[part="center"] text');
      expect(text?.textContent).to.equal('70%');
      expect(text?.getAttribute('x')).to.equal('0');
    } finally {
      for (const [attr, value] of saved) {
        if (value !== null) fo.setAttribute(attr, value);
      }
    }

    // SVG-namespace <slot name="center"> lacks assignedNodes() and removes foreignObject cleanly.
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    const svgEl = document.createElementNS(svgNs, 'svg');
    svgEl.setAttribute('viewBox', '0 0 100 100');
    const svgFo = document.createElementNS(svgNs, 'foreignObject');
    const svgSlot = document.createElementNS(svgNs, 'slot');
    svgSlot.setAttribute('name', 'center');
    svgFo.append(svgSlot);
    svgEl.append(svgFo);
    host.append(svgEl);
    const stripped = exportLiteChartStandaloneSvg(svgEl, undefined);
    expect(stripped.includes('<foreignObject')).to.equal(false);
    expect(stripped.includes('<slot')).to.equal(false);
  });

  it('guards missing SVG/serializer on exportData and flushes pending canvas stream appends before exportStandaloneSvg', async () => {
    // 1. Loading chart has no SVG: exportData('png') (L813) and non-standalone svg (L841) return empty cleanly.
    const loading = await fixture<LyraLiteChart>(html`<lr-lite-chart loading .labels=${['A']} .datasets=${[{ label: 'S', data: [1] }]}></lr-lite-chart>`);
    await loading.updateComplete;
    expect(loading.exportData('png')).to.equal('');
    expect(loading.exportData('svg', { standalone: false })).to.equal('');

    // 2. Windowless document lacks XMLSerializer: non-standalone svg returns '' without throwing (L841).
    const rendered = await bar();
    const inertDoc = document.implementation.createHTMLDocument('w');
    inertDoc.body.append(rendered);
    expect(rendered.exportData('svg', { standalone: false })).to.equal('');

    // 3. Pending canvas stream append flushes synchronously inside exportStandaloneSvg() (L867).
    const canvasChart = await fixture<LyraLiteChart>(html`<lr-lite-chart
      type="line"
      renderer="canvas"
      style="inline-size:320px;block-size:180px"
      .labels=${['a', 'b', 'c', 'd']}
      .datasets=${[{ label: 'S', data: [100, 0, 0, 0], color: '#ff0000' }]}
    ></lr-lite-chart>`);
    await waitUntil(() => (canvasChart.shadowRoot!.querySelector('canvas')?.width ?? 0) > 0);
    const before = canvasChart.exportStandaloneSvg();
    expect(before.startsWith('<svg')).to.equal(true);
    canvasChart.appendData('e', [100], 10);
    const after = canvasChart.exportStandaloneSvg();
    expect(after === before).to.equal(false);
  });
});
