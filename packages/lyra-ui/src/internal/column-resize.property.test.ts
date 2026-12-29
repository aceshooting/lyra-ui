import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../test/property-options.js';
import { ColumnResizePointerSession, columnResizeKeyboardWidth, columnResizePointerWidth, columnResizeWidth } from './column-resize.js';

describe('column separator interaction math', () => {
  it('clamps monotonically and idempotently while preserving every width inside the bounds', async () => {
    await fc.assert(fc.property(
      fc.integer({ min: 0, max: 500 }), fc.nat({ max: 1000 }),
      fc.integer({ min: -2000, max: 2000 }), fc.nat({ max: 2000 }),
      (minimum, span, width, increment) => {
        const maximum = minimum + span;
        const result = columnResizeWidth(width, minimum, maximum);
        expect(result).to.be.within(minimum, maximum);
        expect(columnResizeWidth(result, minimum, maximum)).to.equal(result);
        expect(columnResizeWidth(width + increment, minimum, maximum)).to.be.at.least(result);
        if (width >= minimum && width <= maximum) expect(result).to.equal(width);
      },
    ), propertyRuns());
  });

  it('keeps keyboard steps equal to pointer travel in either direction and locale', async () => {
    await fc.assert(fc.property(
      fc.integer({ min: 0, max: 500 }), fc.nat({ max: 1000 }),
      fc.integer({ min: -1000, max: 2000 }), fc.integer({ min: -1000, max: 1000 }),
      fc.boolean(), fc.boolean(), fc.boolean(),
      (minimum, span, width, x, right, rtl, shiftKey) => {
        const maximum = minimum + span;
        const travel = (right ? 1 : -1) * (shiftKey ? 50 : 10);
        const event = new KeyboardEvent('keydown', { key: right ? 'ArrowRight' : 'ArrowLeft', shiftKey });
        const pointer = columnResizePointerWidth(width, x, x + travel, rtl, minimum, maximum);
        expect(columnResizeKeyboardWidth(event, width, minimum, maximum, rtl)).to.equal(pointer);
        expect(columnResizePointerWidth(width, x, x - travel, !rtl, minimum, maximum)).to.equal(pointer);
        for (const scale of [0.5, 1.5, 2]) {
          expect(columnResizePointerWidth(width, x, x + travel * scale, rtl, minimum, maximum, scale)).to.equal(pointer);
        }
      },
    ), propertyRuns());
  });

  it('answers a non-finite width or pointer position with a width inside the bounds', () => {
    expect(columnResizeWidth(Number.NaN, 40, 300)).to.equal(40);
    expect(columnResizeWidth(Infinity, 40, 300)).to.equal(300);
    for (const lost of [Number.NaN, Infinity, -Infinity]) expect(columnResizeWidth(lost, 40, Infinity)).to.equal(40);
    for (const lost of [Number.NaN, Infinity, -Infinity]) {
      expect(columnResizePointerWidth(120, 10, lost, false, 40, 300)).to.equal(120);
      expect(columnResizePointerWidth(120, lost, 10, true, 40, 300)).to.equal(120);
      expect(columnResizePointerWidth(120, 10, 30, true, 40, 300, lost)).to.equal(120);
    }
  });

  it('leaves Home and End to navigation when bounds handling is disabled, and refuses an infinite End target', () => {
    for (const key of ['Home', 'End', 'ArrowUp', 'ArrowDown', 'Enter', 'Tab']) {
      expect(columnResizeKeyboardWidth(new KeyboardEvent('keydown', { key }), 120, 40, 300, false, false)).to.equal(undefined);
    }
    expect(columnResizeKeyboardWidth(new KeyboardEvent('keydown', { key: 'End' }), 120, 40, Infinity, false)).to.equal(undefined);
    expect(columnResizeKeyboardWidth(new KeyboardEvent('keydown', { key: 'Home' }), 120, 40, 300, true)).to.equal(40);
    expect(columnResizeKeyboardWidth(new KeyboardEvent('keydown', { key: 'End' }), 120, 40, 300, true)).to.equal(300);
  });
});

describe('columnResizeKeyboardWidth shortcuts', () => {
  it('yields to modified and composing keys', () => {
    for (const init of [{ ctrlKey: true }, { altKey: true }, { metaKey: true }, { isComposing: true }]) {
      for (const key of ['ArrowLeft', 'ArrowRight', 'Home', 'End']) {
        expect(columnResizeKeyboardWidth(new KeyboardEvent('keydown', { key, ...init }), 120, 40, 300, false)).to.equal(undefined);
      }
    }
  });
});

it('does not start a pointer session in a document without a window', () => {
  const inert = document.implementation.createHTMLDocument('');
  const handle = inert.body.appendChild(inert.createElement('div'));
  const fail = () => { throw new Error('unexpected'); };
  const session = new ColumnResizePointerSession(fail, fail, fail);
  expect(session.start(new PointerEvent('pointerdown', { pointerId: 1 }), handle)).to.equal(false);
  expect(() => session.stop()).not.to.throw();
});
