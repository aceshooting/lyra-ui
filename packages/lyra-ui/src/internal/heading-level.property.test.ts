import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../test/property-options.js';
import { resolveHeadingLevel, resolveTitleHeadingLevel } from './heading-level.js';

const LEVELS = ['1', '2', '3', '4', '5', '6'];

it('only ever yields an ARIA heading level from 1 to 6, or none', async () => {
  await fc.assert(fc.property(fc.option(fc.string(), { nil: undefined }), fc.option(fc.string(), { nil: null }), (token, aria) => {
    const level = resolveTitleHeadingLevel(token, aria);
    if (level !== undefined) expect(LEVELS).to.include(level);
  }), propertyRuns());
});

it('lets a set heading-level token win and otherwise validates the host aria-level', async () => {
  await fc.assert(fc.property(fc.string({ minLength: 1 }), fc.option(fc.string(), { nil: null }), (token, aria) => {
    expect(resolveTitleHeadingLevel(token, aria)).to.equal(resolveHeadingLevel(token));
    const fallback = resolveTitleHeadingLevel(undefined, aria);
    expect(fallback).to.equal(aria !== null && LEVELS.includes(aria) ? aria : '3');
  }), propertyRuns());
});

it('resolves a removed, unset or unknown value to the declared fallback', async () => {
  await fc.assert(fc.property(fc.option(fc.string().filter(value => !LEVELS.includes(value) && value !== 'none'), { nil: null }),
    fc.constantFrom('1', '2', '3', '4', '5', '6', 'none' as const), (value, fallback) => {
      expect(resolveHeadingLevel(value, fallback)).to.equal(fallback === 'none' ? undefined : fallback);
    }), propertyRuns());
});
