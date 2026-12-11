import { expect, fixture, html } from '@open-wc/testing';
import { nothing } from 'lit';
import { paintSvgToCanvas } from './svg-raster.js';

it('matches rendered SVG rectangles with unequal, zero and automatic corner radii', async () => {
  const host = await fixture<HTMLElement>(html`
    <div><svg width="140" height="160" style="display:block">
      <rect x="4" y="4" width="120" height="44" style="rx:50px;ry:10px"></rect>
      <rect x="4" y="55" width="120" height="44" rx="0" ry="20"></rect>
      <rect x="4" y="106" width="120" height="44" rx="20"></rect>
    </svg></div>
  `);
  const svg = host.querySelector('svg')!;
  const canvas = document.createElement('canvas');
  canvas.width = 140;
  canvas.height = 160;
  const context = canvas.getContext('2d')!;
  paintSvgToCanvas(svg, context, canvas.width, canvas.height);
  const rectangles = svg.querySelectorAll('rect');
  for (const [index, x, y, inside] of [
    [0, 11, 6, false], [0, 58, 6, true],
    [1, 6, 57, true],
    [2, 6, 108, false], [2, 25, 108, true],
  ] as const) {
    expect(rectangles[index]!.isPointInFill(new DOMPoint(x + 0.5, y + 0.5))).to.equal(inside);
    expect(context.getImageData(x, y, 1, 1).data[3], `pixel ${x},${y}`).to.equal(inside ? 255 : 0);
  }
});

for (const scale of [1, 2]) {
  it(`resolves percentage and oversized radii at viewport scale ${scale}`, async () => {
    const host = await fixture<HTMLElement>(html`
      <div><svg width=${100 * scale} height=${50 * scale} viewBox=${scale === 1 ? nothing : '0 0 100 50'} style="display:block">
        <rect width="100" height="22" style="rx:25%;ry:10%"></rect>
        <rect y="26" width="100" height="22" rx="1000" ry="5"></rect>
      </svg></div>
    `);
    const svg = host.querySelector('svg')!;
    const rectangles = svg.querySelectorAll('rect');
    const canvas = document.createElement('canvas');
    canvas.width = 100 * scale;
    canvas.height = 50 * scale;
    const context = canvas.getContext('2d')!;
    paintSvgToCanvas(svg, context, canvas.width, canvas.height);
    for (const [index, column, row, inside] of [
      [0, 1, 1, false], [0, 27, 1, true],
      [1, 2, 27, false], [1, 50, 27, true],
    ] as const) {
      const x = column * scale;
      const y = row * scale;
      expect(rectangles[index]!.isPointInFill(new DOMPoint((x + 0.5) / scale, (y + 0.5) / scale))).to.equal(inside);
      expect(context.getImageData(x, y, 1, 1).data[3], `pixel ${x},${y}`).to.equal(inside ? 255 : 0);
    }
  });
}
