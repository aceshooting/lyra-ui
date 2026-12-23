import { expect, fixture, html } from '@open-wc/testing';
import { paintSvgToCanvas, svgRasterBox } from './svg-raster.js';

type Rgba = [number, number, number, number];
interface Painted { at(x: number, y: number): Rgba; alpha(x: number, y: number, width: number, height: number): number }

async function paint(content: ReturnType<typeof html>, prepare: (svg: SVGSVGElement, context: CanvasRenderingContext2D) => void = () => {}): Promise<Painted> {
  const host = await fixture<HTMLElement>(content);
  const svg = host.querySelector('svg')!;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 100;
  const context = canvas.getContext('2d')!;
  prepare(svg, context);
  paintSvgToCanvas(svg, context, 100, 100);
  return {
    at: (x, y) => Array.from(context.getImageData(x, y, 1, 1).data) as Rgba,
    alpha: (x, y, width, height) => context.getImageData(x, y, width, height).data.filter((value, index) => index % 4 === 3 && value > 0).length,
  };
}

const patterned = html`<div><svg viewBox="0 0 100 100" style="width:100px;height:100px">
  <defs><pattern id="raster-tile" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="rgb(0, 0, 255)"></rect></pattern></defs>
  <rect width="100" height="100" fill="url(#raster-tile) rgb(0, 255, 0)"></rect></svg></div>`;

describe('svg-raster fallbacks', () => {
  it('resolves percentage geometry and radii without a viewBox, also in a nested viewport', async () => {
    const outer = await paint(html`<div><svg style="display:block;width:100px;height:100px">
      <rect width="50%" height="100%" style="rx:50%;ry:50%" fill="rgb(255, 0, 0)"></rect></svg></div>`);
    expect(outer.at(25, 50)).to.deep.equal([255, 0, 0, 255]);
    expect(outer.at(75, 50)[3], 'half of the width').to.equal(0);
    expect(outer.at(2, 2)[3], 'rounded corner').to.equal(0);
    const nested = await paint(html`<div><svg viewBox="0 0 100 100" style="display:block;width:100px;height:100px">
      <svg width="60" height="60"><rect width="60" height="60" style="rx:50%;ry:50%" fill="rgb(255, 0, 0)"></rect></svg></svg></div>`);
    expect(nested.at(30, 30)).to.deep.equal([255, 0, 0, 255]);
    expect(nested.at(2, 2)[3], 'rounded corner').to.equal(0);
  });

  it('paints a gradient reference without a fallback in the current color', async () => {
    const painted = await paint(html`<div style="color:rgb(1, 2, 250)"><svg viewBox="0 0 100 100" style="width:100px;height:100px">
      <defs><linearGradient id="raster-gradient"></linearGradient></defs>
      <rect width="100" height="100" fill="url(#raster-gradient)"></rect></svg></div>`);
    expect(painted.at(50, 50)).to.deep.equal([1, 2, 250, 255]);
  });

  it('falls back to the authored color when the browser cannot make a pattern tile', async () => {
    expect((await paint(patterned)).at(50, 50)).to.deep.equal([0, 0, 255, 255]);
    const noPattern = await paint(patterned, (_svg, context) => { context.createPattern = () => null; });
    expect(noPattern.at(50, 50)).to.deep.equal([0, 255, 0, 255]);
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: unknown[]) {
      return this.width === 8 ? null : Reflect.apply(original, this, args);
    } as typeof original;
    try {
      expect((await paint(patterned)).at(50, 50)).to.deep.equal([0, 255, 0, 255]);
    } finally {
      HTMLCanvasElement.prototype.getContext = original;
    }
  });

  it('skips a shape without a screen matrix and still paints its siblings', async () => {
    const painted = await paint(html`<div><svg viewBox="0 0 100 100" style="width:100px;height:100px">
      <rect width="50" height="100" fill="red"></rect><rect x="50" width="50" height="100" fill="rgb(0, 0, 255)"></rect></svg></div>`,
    (svg) => { svg.querySelector('rect')!.getScreenCTM = () => null; });
    expect(painted.at(25, 50)[3]).to.equal(0);
    expect(painted.at(75, 50)).to.deep.equal([0, 0, 255, 255]);
  });

  it('draws a shape stroke under its fill when paint-order asks for it', async () => {
    const painted = async (order: string) => (await paint(html`<div><svg viewBox="0 0 100 100" style="width:100px;height:100px">
      <rect x="20" y="20" width="60" height="60" fill="rgb(255, 0, 0)" stroke="rgb(0, 0, 255)" stroke-width="20"
        style="paint-order:${order}"></rect></svg></div>`));
    expect((await painted('stroke')).at(25, 50)).to.deep.equal([255, 0, 0, 255]);
    expect((await painted('normal')).at(25, 50)).to.deep.equal([0, 0, 255, 255]);
    expect((await painted('stroke')).at(15, 50)).to.deep.equal([0, 0, 255, 255]);
  });

  it('applies letter spacing, small caps and the direction of plaintext and right-to-left labels', async () => {
    const label = (style: string, text: string) => paint(html`<div><svg viewBox="0 0 100 100" style="width:100px;height:100px">
      <text x="50" y="60" font-size="20" font-family="sans-serif" fill="red" style=${style}>${text}</text></svg></div>`);
    const plain = await label('', 'ii');
    const spaced = await label('letter-spacing:20px', 'ii');
    expect(plain.alpha(70, 30, 30, 40)).to.equal(0);
    expect(spaced.alpha(70, 30, 30, 40)).to.be.greaterThan(0);
    const capitals = await label('font-variant-caps:small-caps', 'x');
    expect(capitals.alpha(0, 0, 100, 100)).to.be.greaterThan(0);
    const rtl = await label('direction:rtl', 'abc');
    expect(rtl.alpha(0, 30, 49, 50), 'the start anchor is the right edge').to.be.greaterThan(0);
    expect(rtl.alpha(52, 30, 48, 50)).to.equal(0);
    const neutral = await label('unicode-bidi:plaintext', '12');
    expect(neutral.alpha(0, 30, 48, 50)).to.equal(0);
    expect(neutral.alpha(50, 30, 50, 50)).to.be.greaterThan(0);
  });

  it('keeps a sharp corner when the miter limit is zero-like and dashes are absent', async () => {
    const painted = await paint(html`<div><svg viewBox="0 0 100 100" style="width:100px;height:100px">
      <rect x="20" y="20" width="60" height="60" fill="none" stroke="rgb(0, 0, 255)" stroke-width="20" stroke-miterlimit="0"></rect></svg></div>`);
    expect(painted.at(50, 20)).to.deep.equal([0, 0, 255, 255]);
    expect(painted.at(50, 50)[3]).to.equal(0);
  });

  it('stops painting below the nesting limit', async () => {
    const painted = await paint(html`<div><svg viewBox="0 0 100 100" style="width:100px;height:100px"></svg></div>`, (svg) => {
      const namespace = 'http://www.w3.org/2000/svg';
      const block = (x: number): Element => {
        const rect = document.createElementNS(namespace, 'rect');
        for (const [name, value] of Object.entries({ x, width: 50, height: 100, fill: 'rgb(255, 0, 0)' })) rect.setAttribute(name, String(value));
        return rect;
      };
      let parent: Element = svg;
      for (let depth = 0; depth < 260; depth++) {
        if (depth === 10) parent.append(block(0));
        parent = parent.appendChild(document.createElementNS(namespace, 'g'));
      }
      parent.append(block(50));
    });
    expect(painted.at(25, 50)).to.deep.equal([255, 0, 0, 255]);
    expect(painted.at(75, 50)[3]).to.equal(0);
  });

  it('rejects a chart without a layout box before drawing', async () => {
    let name = '';
    try { await paint(html`<div><svg style="display:none"><rect width="10" height="10"></rect></svg></div>`); }
    catch (error) { name = (error as Error).name; }
    expect(name).to.equal('InvalidStateError');
  });
});

it('paints stylesheet-only geometry, defaults and unreadable opacity without failing', async () => {
  const host = await fixture<HTMLElement>(html`<div><svg style="display:block;width:100px;height:100px">
    <rect width="50%" height="20" style="width:50%;fill:#f00;fill-opacity:var(--none)"></rect>
    <rect y="30" width="20" height="20" style="rx:auto;ry:auto;stroke:#000;stroke-linejoin:arcs;stroke-linecap:round"></rect>
    <circle cx="50" cy="50" style="fill:#0f0"></circle>
    <text fill="#00f">a<!-- note -->b</text><text x="" y="" fill="#00f">c</text></svg></div>`);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 100;
  const context = canvas.getContext('2d')!;
  const svg = host.querySelector('svg')!;
  paintSvgToCanvas(svg, context, 100, 100);
  expect(context.getImageData(10, 10, 1, 1).data[0]).to.equal(255);
  svg.remove();
  expect(svgRasterBox(svg)).to.equal(undefined);
});
