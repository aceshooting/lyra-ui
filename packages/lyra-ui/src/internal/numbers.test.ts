import { expect } from '@open-wc/testing';
import {
  MAX_TIMEOUT_MS,
  finiteCount,
  finiteAdd,
  finiteDuration,
  finiteInteger,
  finiteInterpolate,
  finiteMidpoint,
  finiteRatio,
  finiteRange,
  extent,
  minMax,
  isArrowKey,
  isSliderKey,
  decimalPlaces,
  positiveInteger,
} from './numbers.js';

it('scans numeric and point extents in one pass, returning null only for empty input', () => {
  expect(minMax([])).to.equal(null);
  expect(minMax([3, -2, 8, 1])).to.deep.equal([-2, 8]);
  expect(extent([], (point: { x: number }) => point.x, () => 0)).to.equal(null);
  expect(
    extent(
      [{ x: 3, y: 8 }, { x: -2, y: 4 }, { x: 1, y: -5 }],
      (point) => point.x,
      (point) => point.y,
    ),
  ).to.deep.equal({ minX: -2, maxX: 3, minY: -5, maxY: 8 });
});

it('normalizes finite ranges without leaking non-finite input', () => {
  expect(finiteRange(Number.NaN, 5, 0, 10)).to.equal(5);
  expect(finiteRange(Number.POSITIVE_INFINITY, 5, 0, 10)).to.equal(5);
  expect(finiteRange(Number.NEGATIVE_INFINITY, 5, 0, 10)).to.equal(5);
  expect(finiteRange(-4, 5, 0, 10)).to.equal(0);
  expect(finiteRange(99, 5, 0, 10)).to.equal(10);
  expect(finiteRange(3, Number.NaN, 0, 10)).to.equal(3);
});

it("orders inverted finite range endpoints before clamping values and fallbacks", () => {
  expect(finiteRange(5, 0, 10, 2)).to.equal(5);
  expect(finiteRange(-4, 0, 10, 2)).to.equal(2);
  expect(finiteRange(99, 0, 10, 2)).to.equal(10);
  expect(finiteRange(Number.NaN, 50, 10, 2)).to.equal(10);
});

it('normalizes integer counts and caps huge values', () => {
  expect(finiteInteger(3.9, 0)).to.equal(3);
  expect(finiteInteger(Number.NaN, 7)).to.equal(7);
  expect(finiteCount(-4)).to.equal(0);
  expect(finiteCount(Number.POSITIVE_INFINITY, 2)).to.equal(2);
  expect(finiteCount(Number.MAX_VALUE)).to.equal(Number.MAX_SAFE_INTEGER);
});

it('normalizes durations to finite timer-safe values', () => {
  expect(finiteDuration(Number.NaN, 900)).to.equal(900);
  expect(finiteDuration(Number.POSITIVE_INFINITY, 900)).to.equal(900);
  expect(finiteDuration(-10, 900, 16)).to.equal(16);
  expect(finiteDuration(Number.MAX_VALUE, 900)).to.equal(MAX_TIMEOUT_MS);
});

it('normalizes and interpolates across the full finite number range', () => {
  expect(finiteRatio(0, -Number.MAX_VALUE, Number.MAX_VALUE)).to.equal(0.5);
  expect(finiteRatio(Number.MAX_VALUE, -Number.MAX_VALUE, Number.MAX_VALUE)).to.equal(1);
  expect(finiteRatio(-Number.MAX_VALUE, -Number.MAX_VALUE, Number.MAX_VALUE)).to.equal(0);
  expect(finiteInterpolate(-Number.MAX_VALUE, Number.MAX_VALUE, 0.5)).to.equal(0);
  expect(finiteMidpoint(-Number.MAX_VALUE, Number.MAX_VALUE)).to.equal(0);
});

it('saturates overflowing finite additions', () => {
  expect(finiteAdd(Number.MAX_VALUE, Number.MAX_VALUE)).to.equal(Number.MAX_VALUE);
  expect(finiteAdd(-Number.MAX_VALUE, -Number.MAX_VALUE)).to.equal(-Number.MAX_VALUE);
  expect(finiteAdd(20, 22)).to.equal(42);
});

it('identifies arrow keys and the broader slider key set', () => {
  expect(isArrowKey('ArrowLeft')).to.be.true;
  expect(isArrowKey('ArrowRight')).to.be.true;
  expect(isArrowKey('ArrowUp')).to.be.true;
  expect(isArrowKey('ArrowDown')).to.be.true;
  expect(isArrowKey('Enter')).to.be.false;

  expect(isSliderKey('ArrowLeft')).to.be.true;
  expect(isSliderKey('Home')).to.be.true;
  expect(isSliderKey('End')).to.be.true;
  expect(isSliderKey('PageUp')).to.be.true;
  expect(isSliderKey('PageDown')).to.be.true;
  expect(isSliderKey('Enter')).to.be.false;
});

it('counts decimal places, including exponential-notation input', () => {
  expect(decimalPlaces(5)).to.equal(0);
  expect(decimalPlaces(0.1)).to.equal(1);
  expect(decimalPlaces(0.123)).to.equal(3);
  expect(decimalPlaces(0)).to.equal(0);
  expect(decimalPlaces(Number.NaN)).to.equal(0);
  // Regression: a naive `n.toString().indexOf('.')` approach returns -1 (and
  // thus 0) for exponential-notation numbers like 1e-7, which previously
  // rounded a stepped value to the wrong precision.
  expect(decimalPlaces(1e-7)).to.equal(7);
  expect(decimalPlaces(1.5e-3)).to.equal(4);
});

it('accepts only positive finite integers and otherwise returns the configured fallback', () => {
  expect(positiveInteger(3, 9)).to.equal(3);
  for (const rejected of [0, -2, 1.5, Number.NaN, Number.POSITIVE_INFINITY, '4', null, undefined, 4n]) {
    expect(positiveInteger(rejected, 9), String(rejected)).to.equal(9);
  }
});

it('returns a clamped fallback ratio for degenerate or non-finite inputs and mirrors reversed ranges', () => {
  expect(finiteRatio(Number.NaN, 0, 10, 0.25)).to.equal(0.25);
  expect(finiteRatio(5, Number.NEGATIVE_INFINITY, 10, 0.25)).to.equal(0.25);
  expect(finiteRatio(5, 0, Number.POSITIVE_INFINITY, 0.25)).to.equal(0.25);
  expect(finiteRatio(5, 7, 7, 0.4)).to.equal(0.4);
  expect(finiteRatio(5, 7, 7, 4)).to.equal(1);
  expect(finiteRatio(5, 7, 7, -3)).to.equal(0);
  expect(finiteRatio(5, 7, 7, Number.NaN)).to.equal(0);
  expect(finiteRatio(2.5, 0, 10)).to.equal(0.25);
  expect(finiteRatio(2.5, 10, 0)).to.equal(0.75);
  expect(finiteRatio(-1, 10, 0)).to.equal(1);
  expect(finiteRatio(11, 10, 0)).to.equal(0);
  expect(finiteRatio(Number.MAX_VALUE / 2, Number.MAX_VALUE, -Number.MAX_VALUE)).to.equal(0.25);
});

it('interpolates with clamped ratios and returns an endpoint for degenerate inputs', () => {
  expect(finiteInterpolate(2, 10, 0)).to.equal(2);
  expect(finiteInterpolate(2, 10, 1)).to.equal(10);
  expect(finiteInterpolate(2, 10, 0.25)).to.equal(4);
  expect(finiteInterpolate(2, 10, -5)).to.equal(2);
  expect(finiteInterpolate(2, 10, 5)).to.equal(10);
  expect(finiteInterpolate(2, 10, Number.NaN)).to.equal(2);
  expect(finiteInterpolate(3, 3, 0.7)).to.equal(3);
  expect(finiteInterpolate(Number.NaN, 8, 0.5)).to.equal(4);
  expect(finiteInterpolate(6, Number.NaN, 0.5)).to.equal(6);
  expect(finiteInterpolate(-Number.MAX_VALUE, Number.MAX_VALUE, 0.25)).to.be.closeTo(-Number.MAX_VALUE / 2, Number.MAX_VALUE * 1e-12);
  expect(finiteMidpoint(Number.MAX_VALUE, Number.MAX_VALUE)).to.equal(Number.MAX_VALUE);
});

it('skips NaN in extents wherever it sits and never lifts the count or timer ceilings', () => {
  expect(minMax([Number.NaN, 1, 5])).to.deep.equal([1, 5]);
  expect(minMax([1, Number.NaN, 5])).to.deep.equal([1, 5]);
  expect(minMax([Number.NaN])).to.equal(null);
  const box = extent([[Number.NaN, 0], [1, 2], [3, -1]], (point) => point[0]!, (point) => point[1]!);
  expect(box).to.deep.equal({ minX: 1, maxX: 3, minY: -1, maxY: 2 });
  expect(finiteDuration(Number.MAX_VALUE, 900, 0, Number.NaN)).to.equal(MAX_TIMEOUT_MS);
  expect(finiteDuration(Number.MAX_VALUE, 900, 0, Number.POSITIVE_INFINITY)).to.equal(MAX_TIMEOUT_MS);
  expect(finiteDuration(500, 900, 0, Number.NEGATIVE_INFINITY)).to.equal(500);
  expect(finiteDuration(5, 900, Number.MAX_VALUE)).to.equal(MAX_TIMEOUT_MS);
  expect(finiteCount(7, 0, -3)).to.equal(0);
  expect(finiteCount(Number.MAX_VALUE, 0, Number.NaN)).to.equal(Number.MAX_SAFE_INTEGER);
});

it('skips sparse holes and non-numeric entries in minMax and extent without corrupting bounds', () => {
  const trailingSparse: number[] = [1, 5];
  trailingSparse.length = 3;
  expect(minMax(trailingSparse)).to.deep.equal([1, 5]);
  const interiorSparse: number[] = [1, 0, 5];
  delete interiorSparse[1];
  expect(minMax(interiorSparse)).to.deep.equal([1, 5]);
  expect(minMax(new Array<number>(2))).to.equal(null);
  expect(minMax([undefined as unknown as number, 2, null as unknown as number, 4])).to.deep.equal([2, 4]);

  const points: Array<{ x: unknown; y: unknown }> = [
    { x: undefined, y: 1 },
    { x: 2, y: undefined },
    { x: 3, y: 4 },
    { x: 7, y: -2 },
  ];
  expect(
    extent(
      points,
      (point) => point.x as number,
      (point) => point.y as number,
    ),
  ).to.deep.equal({ minX: 3, maxX: 7, minY: -2, maxY: 4 });
  expect(
    extent(
      [{ x: undefined as unknown, y: 1 }],
      (point) => point.x as number,
      (point) => point.y as number,
    ),
  ).to.equal(null);
});
