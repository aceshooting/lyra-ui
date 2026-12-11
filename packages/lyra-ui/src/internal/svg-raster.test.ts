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
