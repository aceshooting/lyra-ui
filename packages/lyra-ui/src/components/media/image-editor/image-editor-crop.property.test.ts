import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import { changeCrop } from './image-editor-crop.js';

it('keeps each handle inside the image and preserves the fixed aspect and opposite anchor', async () => {
  await fc.assert(fc.property(fc.integer({ min: 1, max: 100 }), fc.integer({ min: 1, max: 100 }),
    fc.integer({ min: 0, max: 100 }), fc.integer({ min: 0, max: 100 }),
    fc.constantFrom(-1 as const, 0 as const, 1 as const), fc.constantFrom(-1 as const, 0 as const, 1 as const),
    fc.integer({ min: -150, max: 150 }), fc.integer({ min: -150, max: 150 }), fc.boolean(),
    (width, height, x, y, hx, hy, dx, dy, fixed) => {
      const rect = { x: x / 100 * (1 - width / 100), y: y / 100 * (1 - height / 100), width: width / 100, height: height / 100 };
      const next = changeCrop(rect, { x: hx, y: hy }, dx / 100, dy / 100,
        { minWidth: .01, minHeight: .01, ratio: fixed ? width / height : undefined });
      expect(next.x).to.be.at.least(-1e-10);
      expect(next.y).to.be.at.least(-1e-10);
      expect(next.x + next.width).to.be.at.most(1 + 1e-10);
      expect(next.y + next.height).to.be.at.most(1 + 1e-10);
      expect(Math.min(next.width, next.height)).to.be.at.least(.01 - 1e-10);
      if (fixed) expect(next.width / next.height).to.be.closeTo(width / height, 1e-10);
      if (hx || hy) {
        expect(next.x + next.width * (1 - hx) / 2).to.be.closeTo(rect.x + rect.width * (1 - hx) / 2, 1e-10);
        expect(next.y + next.height * (1 - hy) / 2).to.be.closeTo(rect.y + rect.height * (1 - hy) / 2, 1e-10);
      }
    }), propertyRuns());
});
