import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../test/property-options.js';
import {
  callerFormatted,
  callerFormattedOptionalText,
  callerFormattedText,
  callerFormatterCell,
  callerFormatterResult,
  callerFormatterString,
  callerFormatterText,
} from './caller-format.js';

const results = fc.oneof(fc.string(), fc.double({ noNaN: true }), fc.integer(), fc.boolean(), fc.constant(null), fc.constant(undefined));

it('passes a returning formatter result through and falls back only when it throws or is absent', async () => {
  await fc.assert(fc.property(results, fc.integer(), fc.boolean(), (result, arg, throws) => {
    const formatter = (value: number): unknown => {
      if (throws) throw new Error(`boom ${value}`);
      return result;
    };
    expect(callerFormatted(formatter, [arg] as const, () => 'fallback')).to.equal(throws ? 'fallback' : result);
    expect(callerFormatted(undefined, [arg] as const, () => 'fallback')).to.equal('fallback');
  }), propertyRuns());
});

it('always yields a string from the text guard, the fallback replacing nullish and failed results', async () => {
  await fc.assert(fc.property(results, fc.boolean(), (result, throws) => {
    const formatter = (): unknown => {
      if (throws) throw new Error('boom');
      return result;
    };
    const text = callerFormattedText(formatter, [] as const, () => 'fallback');
    expect(typeof text).to.equal('string');
    expect(text).to.equal(throws || result == null ? 'fallback' : String(result));
  }), propertyRuns());
});

it('keeps a nullish result nullish in the optional-text guard and falls back only on failure', async () => {
  await fc.assert(fc.property(results, fc.boolean(), (result, throws) => {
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
  expect(callerFormatterText(notAFunction)).to.equal(undefined);
  expect(callerFormatterCell(notAFunction)).to.equal(undefined);
  expect(callerFormatterResult(notAFunction)).to.equal(undefined);
  expect(callerFormatterString(notAFunction)).to.equal(undefined);
});

it('falls back safely when String() conversion of a formatter result throws', () => {
  const nullProto = Object.create(null) as object;
  const throwingToString = {
    toString(): string {
      throw new Error('toString failed');
    },
  };
  for (const hostile of [nullProto, throwingToString]) {
    const formatter = (): unknown => hostile;
    expect(callerFormattedText(formatter, [] as const, () => 'fallback')).to.equal('fallback');
    expect(callerFormattedOptionalText(formatter, [] as const, () => 'fallback')).to.equal('fallback');
    expect(callerFormatterText(formatter)).to.equal(undefined);
    expect(callerFormatterCell(formatter)).to.equal(undefined);
    expect(callerFormatterString(formatter)).to.equal(undefined);
  }
  expect(callerFormatterCell(() => -42)).to.equal(-42);
  expect(callerFormatterCell(() => null)).to.equal(undefined);
  expect(callerFormatterText(() => '')).to.equal('');
  expect(callerFormatterText(() => null)).to.equal(undefined);
});
