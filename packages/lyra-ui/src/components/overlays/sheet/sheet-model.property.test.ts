import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import {
  MAX_SHEET_DETENT,
  MAX_SHEET_DETENTS,
  MIN_SHEET_DETENT,
  SHEET_PLACEMENTS,
  clampDetentIndex,
  computeDragRatio,
  dragGrowthSign,
  effectiveReleaseVelocity,
  normalizeDetents,
  parseDetentsAttribute,
  resolveDragSnap,
  type LyraSheetPlacement,
} from './sheet-model.js';

const placementArb = fc.constantFrom<LyraSheetPlacement>(...SHEET_PLACEMENTS);
const directionArb = fc.constantFrom<'ltr' | 'rtl'>('ltr', 'rtl');

describe('sheet-model properties', () => {
  it('always produces sorted, deduplicated, bounded detents in [0.05, 1] from arbitrary arrays or strings', async () => {
    const entryArb = fc.oneof(
      fc.double({ min: -5, max: 5, noNaN: false, noDefaultInfinity: false }),
      fc.string({ maxLength: 16 }),
      fc.constant(null),
      fc.constant(undefined),
    );
    await fc.assert(
      fc.property(fc.array(entryArb, { maxLength: 30 }), (input) => {
        const result = normalizeDetents(input);
        expect(result.length).to.be.at.least(1);
        expect(result.length).to.be.at.most(MAX_SHEET_DETENTS);
        expect(Object.isFrozen(result)).to.equal(true);
        for (let index = 0; index < result.length; index += 1) {
          const val = result[index]!;
          expect(Number.isFinite(val)).to.equal(true);
          expect(val).to.be.at.least(MIN_SHEET_DETENT);
          expect(val).to.be.at.most(MAX_SHEET_DETENT);
          if (index > 0) expect(val).to.be.greaterThan(result[index - 1]!);
        }
      }),
      propertyRuns(),
    );

    await fc.assert(
      fc.property(fc.string({ maxLength: 64 }), (raw) => {
        const result = parseDetentsAttribute(raw);
        expect(result.length).to.be.at.least(1);
        expect(result.length).to.be.at.most(MAX_SHEET_DETENTS);
        for (let index = 0; index < result.length; index += 1) {
          expect(result[index]!).to.be.at.least(MIN_SHEET_DETENT);
          expect(result[index]!).to.be.at.most(MAX_SHEET_DETENT);
          if (index > 0) expect(result[index]!).to.be.greaterThan(result[index - 1]!);
        }
      }),
      propertyRuns(),
    );
  });

  it('always keeps drag ratios in [0, 1] and mirrors inline growth sign under RTL', async () => {
    await fc.assert(
      fc.property(
        fc.double({ min: -2, max: 2, noNaN: false }),
        fc.double({ min: -4000, max: 4000, noNaN: false }),
        fc.double({ min: -100, max: 4000, noNaN: false }),
        placementArb,
        directionArb,
        (start, delta, extent, placement, direction) => {
          const ratio = computeDragRatio(start, delta, extent, placement, direction);
          expect(Number.isFinite(ratio)).to.equal(true);
          expect(ratio).to.be.at.least(0);
          expect(ratio).to.be.at.most(1);
        },
      ),
      propertyRuns(),
    );

    expect(dragGrowthSign('start', 'ltr')).to.equal(-dragGrowthSign('start', 'rtl'));
    expect(dragGrowthSign('end', 'ltr')).to.equal(-dragGrowthSign('end', 'rtl'));
    expect(dragGrowthSign('bottom', 'ltr')).to.equal(dragGrowthSign('bottom', 'rtl'));
    expect(dragGrowthSign('top', 'ltr')).to.equal(dragGrowthSign('top', 'rtl'));
  });

  it('always resolves valid snap outcomes and never dismisses when dismissible is false', async () => {
    await fc.assert(
      fc.property(
        fc.array(fc.double({ min: 0.05, max: 1, noNaN: true }), { minLength: 1, maxLength: 8 }),
        fc.double({ min: -1, max: 2, noNaN: false }),
        fc.integer({ min: -5, max: 10 }),
        fc.double({ min: -5, max: 5, noNaN: false }),
        fc.boolean(),
        (rawDetents, currentRatio, startIndex, velocity, dismissible) => {
          const detents = normalizeDetents(rawDetents);
          const clampedIdx = clampDetentIndex(startIndex, detents);
          expect(clampedIdx).to.be.at.least(0);
          expect(clampedIdx).to.be.at.most(detents.length - 1);

          const outcome = resolveDragSnap({
            currentRatio,
            startIndex,
            detents,
            growthVelocityPxPerMs: velocity,
            dismissible,
          });
          if (!dismissible) {
            expect(outcome.action).to.equal('snap');
          }
          if (outcome.action === 'snap') {
            expect(outcome.index).to.be.at.least(0);
            expect(outcome.index).to.be.at.most(detents.length - 1);
            expect(outcome.detent).to.equal(detents[outcome.index]);
          }
        },
      ),
      propertyRuns(),
    );
  });

  it('decays release velocity to zero after idle pause and keeps finite values before it', async () => {
    await fc.assert(
      fc.property(
        fc.double({ min: -10, max: 10, noNaN: false }),
        fc.integer({ min: 0, max: 500 }),
        (velocity, idleMs) => {
          const resolved = effectiveReleaseVelocity(velocity, idleMs);
          expect(Number.isFinite(resolved)).to.equal(true);
          if (idleMs > 100) expect(resolved).to.equal(0);
        },
      ),
      propertyRuns(),
    );
  });
});
