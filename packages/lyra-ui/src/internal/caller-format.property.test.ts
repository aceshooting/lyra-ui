import { expect } from '@open-wc/testing';
import fc from 'fast-check';
import { propertyRuns } from '../../test/property-options.js';
import { callerFormatted, callerFormattedOptionalText, callerFormattedText } from './caller-format.js';

const results = fc.oneof(fc.string(), fc.double({ noNaN: true }), fc.integer(), fc.boolean(), fc.constant(null), fc.constant(undefined));

it('passes a returning formatter result through and falls back only when it throws or is absent', () => {
  fc.assert(fc.property(results, fc.integer(), fc.boolean(), (result, arg, throws) => {
    const formatter = (value: number): unknown => {
      if (throws) throw new Error(`boom ${value}`);
      return result;
    };
    expect(callerFormatted(formatter, [arg] as const, () => 'fallback')).to.equal(throws ? 'fallback' : result);
    expect(callerFormatted(undefined, [arg] as const, () => 'fallback')).to.equal('fallback');
  }), propertyRuns());
});

it('always yields a string from the text guard, the fallback replacing nullish and failed results', () => {
  fc.assert(fc.property(results, fc.boolean(), (result, throws) => {
    const formatter = (): unknown => {
      if (throws) throw new Error('boom');
      return result;
    };
    const text = callerFormattedText(formatter, [] as const, () => 'fallback');
    expect(typeof text).to.equal('string');
    expect(text).to.equal(throws || result == null ? 'fallback' : String(result));
  }), propertyRuns());
});

it('keeps a nullish result nullish in the optional-text guard and falls back only on failure', () => {
  fc.assert(fc.property(results, fc.boolean(), (result, throws) => {
    const formatter = (): unknown => {
      if (throws) throw new Error('boom');
      return result;
    };
    const text = callerFormattedOptionalText(formatter, [] as const, () => 'fallback');
    expect(text).to.equal(throws ? 'fallback' : result == null ? result : String(result));
  }), propertyRuns());
});

it('treats a non-function formatter as absent', () => {
  const notAFunction = 'x' as unknown as () => string;
  expect(callerFormattedText(notAFunction, [] as const, () => 'fallback')).to.equal('fallback');
  expect(callerFormattedOptionalText(notAFunction, [] as const, () => 'fallback')).to.equal('fallback');
});
