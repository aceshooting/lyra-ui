import { expect, fixture, html } from '@open-wc/testing';
import { layoutAxisExtent, layoutScale, toLayoutRect } from './layout-scale.js';

describe('layout scale', () => {
  it('divides a scaled ancestor out of visual geometry', async () => {
    const wrap = await fixture<HTMLDivElement>(html`
      <div style="transform: scale(0.5); transform-origin: 0 0; width: 400px; height: 200px">
        <div id="box" style="width: 200px; height: 100px"></div>
      </div>`);
    const box = wrap.querySelector('#box') as HTMLElement;
    const scale = layoutScale(box);
    expect(scale.x).to.be.closeTo(0.5, 0.01);
    expect(scale.y).to.be.closeTo(0.5, 0.01);
    const rect = toLayoutRect(box, box.getBoundingClientRect());
    expect(rect.width).to.be.closeTo(200, 1);
    expect(rect.height).to.be.closeTo(100, 1);
  });

  it('is the identity for unscaled, hidden and detached elements', async () => {
    const box = await fixture<HTMLDivElement>(html`<div style="width: 30px; height: 10px"></div>`);
    expect(layoutScale(box)).to.deep.equal({ x: 1, y: 1 });
    const hidden = document.createElement('div');
    expect(layoutScale(hidden)).to.deep.equal({ x: 1, y: 1 });
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    document.body.append(svg);
    expect(layoutScale(svg)).to.deep.equal({ x: 1, y: 1 });
    svg.remove();
  });

  it('measures each axis on its own when the other one is collapsed', async () => {
    const wrap = await fixture<HTMLDivElement>(html`
      <div style="transform: scale(0.5); transform-origin: 0 0">
        <div id="flat" style="width: 300px; height: 0"></div>
        <div id="thin" style="width: 0; height: 80px"></div>
      </div>`);
    const flat = wrap.querySelector('#flat') as HTMLElement;
    expect(layoutScale(flat).x).to.be.closeTo(0.5, 0.01);
    expect(layoutScale(flat).y).to.equal(1);
    expect(toLayoutRect(flat, flat.getBoundingClientRect()).width).to.be.closeTo(300, 1);
    const thin = layoutScale(wrap.querySelector('#thin')!);
    expect(thin.x).to.equal(1);
    expect(thin.y).to.be.closeTo(0.5, 0.01);
  });

  it('reports a scaled element\'s layout extent and scale from one rect read', async () => {
    const wrap = await fixture<HTMLDivElement>(html`
      <div style="transform: scale(0.5); transform-origin: 0 0">
        <div id="box" style="width: 300px; height: 80px"></div>
      </div>`);
    const box = wrap.querySelector('#box') as HTMLElement;
    const width = layoutAxisExtent(box, 'width');
    expect(width.size).to.equal(300);
    expect(width.scale).to.be.closeTo(0.5, 0.001);
    expect(layoutAxisExtent(box, 'height').size).to.equal(80);
  });

  it('keeps the fractional visual extent of an unscaled element', async () => {
    const box = await fixture<HTMLDivElement>(html`<div style="width: 100.5px; height: 10px"></div>`);
    expect(layoutAxisExtent(box, 'width')).to.deep.equal({ size: 100.5, scale: 1 });
    const detached = document.createElement('div');
    expect(layoutAxisExtent(detached, 'width')).to.deep.equal({ size: 0, scale: 1 });
  });

  it('uses the supplied visual box without measuring it a second time', async () => {
    const box = await fixture<HTMLDivElement>(html`<div style="width: 200px; height: 100px"></div>`);
    const bounds = new DOMRect(10, 20, 100, 150);
    expect(layoutScale(box, bounds)).to.deep.equal({ x: 0.5, y: 1.5 });
    expect(layoutAxisExtent(box, 'height', bounds)).to.deep.equal({ size: 100, scale: 1.5 });
  });
});

it('reports the visual size of an element without an offset size', async () => {
  const svg = await fixture<SVGSVGElement>(html`<svg style="display: block; width: 40px; height: 20px"></svg>`);
  expect([layoutAxisExtent(svg, 'width'), layoutAxisExtent(svg, 'height')])
    .to.deep.equal([{ size: 40, scale: 1 }, { size: 20, scale: 1 }]);
});
