import { expect, fixture, html } from '@open-wc/testing';
import { paintSvgToCanvas, rasterizeSvgPng } from './svg-raster.js';

function rgba(context: CanvasRenderingContext2D, x: number, y: number): number[] {
  return Array.from(context.getImageData(x, y, 1, 1).data);
}

async function paint(content: ReturnType<typeof html>, width = 100, height = 100) {
  const host = await fixture<HTMLElement>(content);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d')!;
  paintSvgToCanvas(host.querySelector('svg')!, context, width, height);
  return context;
}

describe('svg-raster', () => {
  it('paints transformed shapes through the viewBox with computed colors and opacity', async () => {
    const context = await paint(html`<div style="--ink:rgb(10, 200, 30);color:rgb(90, 10, 160)"><svg viewBox="0 0 50 50" style="display:block;width:100px;height:100px">
      <g transform="translate(25 0)"><rect width="10" height="10" style="fill:var(--ink)"></rect></g>
      <rect y="20" width="10" height="10" rx="2" fill="currentColor"></rect>
      <circle cx="30" cy="30" r="5" fill="#f00" opacity="0.5"></circle>
      <ellipse cx="45" cy="45" rx="4" ry="2" fill="#00f"></ellipse>
      <polygon points="0,40 10,40 10,50 0,50" fill="#0f0"></polygon>
      <rect x="15" y="40" width="10" height="10" fill="#f0f" visibility="hidden"></rect>
      <rect x="15" y="40" width="10" height="10" fill="#f0f" style="display:none"></rect>
    </svg></div>`);
    expect(rgba(context, 60, 10)).to.deep.equal([10, 200, 30, 255]);
    expect(rgba(context, 10, 50)).to.deep.equal([90, 10, 160, 255]);
    expect(rgba(context, 60, 60)[3]).to.be.closeTo(128, 2);
    expect(rgba(context, 90, 90)).to.deep.equal([0, 0, 255, 255]);
    expect(rgba(context, 10, 90)).to.deep.equal([0, 255, 0, 255]);
    expect(rgba(context, 40, 90)[3]).to.equal(0);
  });

  it('honors geometry set by a stylesheet and paints text as text', async () => {
    const context = await paint(html`<div><svg style="display:block;width:100px;height:100px;font:40px sans-serif">
      <circle cx="50" cy="20" style="r:12px" fill="#f00"></circle>
      <text x="50" y="90" text-anchor="middle" fill="#00f"><title>tip</title>${'<b>'}</text></svg></div>`);
    expect(rgba(context, 50, 30)).to.deep.equal([255, 0, 0, 255]);
    const ink = context.getImageData(0, 50, 100, 50).data;
    expect(ink.some((value, i) => i % 4 === 2 && value === 255 && ink[i + 1]! > 250)).to.equal(true);
  });

  it('leaves zero-width strokes unpainted on shapes and text', async () => {
    const context = await paint(html`<div><svg style="display:block;width:100px;height:100px">
      <line x2="100" y1="10" y2="10" stroke="red" stroke-width="6"></line>
      <g fill="none" stroke="blue" stroke-width="0">
        <line x2="100" y1="40" y2="40"></line>
        <text x="10" y="85" font-size="32">Label</text>
      </g>
    </svg></div>`);
    expect(rgba(context, 50, 10)).to.deep.equal([255, 0, 0, 255]);
    const pixels = context.getImageData(0, 25, 100, 75).data;
    expect(pixels.some((value, i) => i % 4 === 3 && value > 0)).to.equal(false);
  });

  it('scales strokes with the view unless vector-effect keeps them in screen units', async () => {
    const context = await paint(html`<div><svg viewBox="0 0 10 10" style="display:block;width:100px;height:100px">
      <line x1="0" x2="10" y1="2" y2="2" stroke="#f00" stroke-width="1"></line>
      <polyline points="0,7 10,7" fill="none" stroke="#00f" stroke-width="2" style="vector-effect:non-scaling-stroke"></polyline>
    </svg></div>`);
    expect(rgba(context, 50, 24)).to.deep.equal([255, 0, 0, 255]);
    expect(rgba(context, 50, 69)).to.deep.equal([0, 0, 255, 255]);
    expect(rgba(context, 50, 74)[3]).to.equal(0);
  });

  it('centres the view in another aspect ratio and falls back from an unresolved paint server', async () => {
    const context = await paint(html`<div><svg style="display:block;width:50px;height:50px;color:rgb(1, 2, 250)">
      <rect width="50" height="50" fill="url(#missing)"></rect></svg></div>`, 200, 100);
    expect(rgba(context, 20, 50)[3]).to.equal(0);
    expect(rgba(context, 100, 50)[3]).to.equal(0);
    const colored = await paint(html`<div><svg style="display:block;width:50px;height:50px">
      <rect width="50" height="50" fill="url(#missing) rgb(1, 2, 250)"></rect></svg></div>`, 200, 100);
    expect(rgba(colored, 20, 50)[3]).to.equal(0);
    expect(rgba(colored, 100, 50)).to.deep.equal([1, 2, 250, 255]);
  });

  it('throws typed errors without a layout box and bounds the bitmap', async () => {
    const host = await fixture<HTMLElement>(html`<div><svg style="display:none"></svg></div>`);
    let name = '';
    try { rasterizeSvgPng(host.querySelector('svg')!, 1); }
    catch (error) { name = (error as Error).name; }
    expect(name).to.equal('InvalidStateError');
    const tall = await fixture<HTMLElement>(html`<div><svg style="display:block;width:10px;height:8000px"></svg></div>`);
    const image = new Image();
    image.src = rasterizeSvgPng(tall.querySelector('svg')!, 4);
    await image.decode();
    expect(image.naturalHeight).to.equal(16384);
  });
});

it('preserves the fill of outlined labels when the chart draws the stroke first', async () => {
  const countInk = (ctx: CanvasRenderingContext2D, channel: number): number => {
    const data = ctx.getImageData(0, 0, 100, 100).data;
    let count = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + channel]! > 220 && data[i + 2 - channel]! < 30 && data[i + 3]! > 220) count++;
    }
    return count;
  };
  const outlined = (order: string) => paint(html`<div><svg style="width:100px;height:100px">
    <text x="5" y="65" font-family="sans-serif" font-weight="bold" font-size="54" fill="red" stroke="blue"
      stroke-width="6" paint-order=${order}><tspan>H</tspan>I</text></svg></div>`);
  const strokeFirst = await outlined('stroke fill');
  const fillFirst = await outlined('fill stroke');
  expect(countInk(strokeFirst, 0)).to.be.greaterThan(countInk(fillFirst, 0));
  expect(countInk(fillFirst, 2)).to.be.greaterThan(countInk(strokeFirst, 2));
});

it('uses a zero-area pattern’s fallback and preserves holes in an even-odd data shape', async () => {
  const context = await paint(html`<div><svg viewBox="0 0 100 100" style="width:100px;height:100px">
    <defs><pattern id="empty-tile" width="0" height="8" patternUnits="userSpaceOnUse">
      <rect width="8" height="8" fill="blue"></rect>
    </pattern></defs>
    <path d="M5 5H95V95H5Z M30 30H70V70H30Z" fill-rule="evenodd" fill="url(#empty-tile) lime"></path>
    <g opacity="0"><rect width="100" height="100" fill="red"></rect></g>
  </svg></div>`);
  expect(rgba(context, 15, 15)).to.deep.equal([0, 255, 0, 255]);
  expect(rgba(context, 50, 50)[3]).to.equal(0);
});

describe('chart annotation exports', () => {
  it('exports the dash gaps and offset of a chart threshold line', async () => {
    const context = await paint(html`<div><svg style="display:block;width:100px;height:100px">
      <g fill="none" stroke="#2864c8" stroke-width="4" stroke-dasharray="8 4">
        <line x2="96" y1="20" y2="20"></line>
        <line x2="96" y1="40" y2="40" stroke-dashoffset="2"></line>
        <line x2="96" y1="60" y2="60" stroke-dasharray="0 0"></line>
      </g>
    </svg></div>`);
    const ink = [40, 100, 200, 255];
    expect(rgba(context, 7, 20)).to.deep.equal(ink);
    expect(rgba(context, 9, 20)[3]).to.equal(0);
    expect(rgba(context, 7, 40)[3]).to.equal(0);
    expect(rgba(context, 11, 40)).to.deep.equal(ink);
    expect(rgba(context, 9, 60)).to.deep.equal(ink);
  });

  it('anchors RTL chart labels at the right and centers an x-height label on its tick', async () => {
    const context = await paint(html`<div><svg style="display:block;width:100px;height:100px;font:20px sans-serif">
      <text x="50" y="24" direction="rtl" text-anchor="start" style="unicode-bidi:plaintext">12</text>
      <text x="50" y="54" direction="rtl" text-anchor="end" style="unicode-bidi:plaintext">12</text>
      <text x="50" y="80" text-anchor="middle" dominant-baseline="middle">xxx</text>
    </svg></div>`);
    function inkIn(x: number, y: number, width: number, height: number): number {
      const pixels = context.getImageData(x, y, width, height).data;
      let count = 0;
      for (let index = 3; index < pixels.length; index += 4) {
        if (pixels[index]! > 64) count++;
      }
      return count;
    }
    expect(inkIn(0, 0, 50, 30)).to.be.greaterThan(15);
    expect(inkIn(51, 0, 49, 30)).to.equal(0);
    expect(inkIn(51, 32, 49, 26)).to.be.greaterThan(15);
    expect(inkIn(0, 32, 49, 26)).to.equal(0);
    const rows = Array.from({ length: 30 }, (_, index) => 65 + index).filter(y => inkIn(25, y, 50, 1));
    expect((rows[0]! + rows.at(-1)!) / 2).to.be.closeTo(80, 1.5);
  });

  it('leaves empty marks and unpainted chart annotations transparent beside visible data', async () => {
    const context = await paint(html`<div><svg style="display:block;width:100px;height:100px;font:16px sans-serif">
      <circle cx="10" cy="10" r="0"></circle>
      <ellipse cx="22" cy="22" rx="8" ry="0"></ellipse>
      <path fill="red"></path>
      <text x="10" y="45"><title>Missing value</title></text>
      <text x="10" y="60" fill="none" stroke="none">Pending</text>
      <rect x="10" y="75" width="12" height="12" fill="green"></rect>
    </svg></div>`);
    const pixels = context.getImageData(0, 0, 100, 70).data;
    expect(pixels.some((value, index) => index % 4 === 3 && value > 0)).to.equal(false);
    expect(rgba(context, 15, 80)).to.deep.equal([0, 128, 0, 255]);
  });

});

describe('rasterizeSvgPng temporary canvas', () => {
  for (const outcome of ['success', 'a failed encode', 'a missing 2D context'] as const) {
    it(`releases its backing store after ${outcome}`, async () => {
      const host = await fixture<HTMLElement>(html`<div><svg style="display:block;width:40px;height:30px">
        <rect width="40" height="30" fill="#f00"></rect></svg></div>`);
      const svg = host.querySelector('svg')!;
      // Creates the shared color-parsing canvas first, so only the temporary one is recorded.
      rasterizeSvgPng(svg, 1);
      const created: HTMLCanvasElement[] = [];
      const sizes: number[][] = [];
      const createElement = document.createElement;
      document.createElement = function (this: Document, ...args: Parameters<typeof createElement>) {
        const element = Reflect.apply(createElement, this, args) as HTMLElement;
        if (element.localName === 'canvas') {
          const canvas = element as HTMLCanvasElement;
          created.push(canvas);
          if (outcome === 'a missing 2D context') canvas.getContext = () => { sizes.push([canvas.width, canvas.height]); return null; };
          else {
            const toDataURL = canvas.toDataURL.bind(canvas);
            canvas.toDataURL = (...encode) => {
              sizes.push([canvas.width, canvas.height]);
              if (outcome === 'a failed encode') throw new DOMException('Tainted', 'SecurityError');
              return toDataURL(...encode);
            };
          }
        }
        return element;
      } as typeof createElement;
      let result = '';
      let failure = '';
      try {
        result = rasterizeSvgPng(svg, 1);
      } catch (error) {
        failure = (error as DOMException).name;
      } finally {
        Reflect.deleteProperty(document, 'createElement');
      }
      expect(failure).to.equal({ success: '', 'a failed encode': 'SecurityError', 'a missing 2D context': 'OperationError' }[outcome]);
      expect(result.startsWith('data:image/png;base64,')).to.equal(outcome === 'success');
      expect(sizes, 'the canvas was allocated while it was in use').to.deep.equal([[40, 30]]);
      expect(created.map((canvas) => [canvas.width, canvas.height])).to.deep.equal([[0, 0]]);
    });
  }
});
