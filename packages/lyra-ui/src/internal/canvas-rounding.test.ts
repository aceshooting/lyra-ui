import { expect } from '@open-wc/testing';
import { resolveBoundedCanvasAllocation } from './canvas.js';

it('stays inside the pixel budget when floating-point rounding lands exactly on the next whole size', () => {
  for (const [cssWidth, cssHeight, maxPixels] of [[3, 3, 8.999999999999998], [2, 6, 11.999999999999998], [26, 2, 51.99999999999999]] as const) {
    const { pixelWidth, pixelHeight, scaleX, scaleY } =
      resolveBoundedCanvasAllocation({ cssWidth, cssHeight, desiredScale: 5, maxDimension: 10_000, maxPixels });
    expect(pixelWidth * pixelHeight).to.be.at.most(maxPixels);
    expect(Math.min(pixelWidth, pixelHeight)).to.be.at.least(1);
    expect([scaleX, scaleY]).to.deep.equal([pixelWidth / cssWidth, pixelHeight / cssHeight]);
  }
});
