import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../test/property-options.js';
import { resolveLyraString, snapshotLyraLocaleStrings } from './localization-runtime.js';
import { resolveLocalizedParts, resolveLocalizedSlots } from './localization-runtime-parts.js';

it('rejects unknown plural categories without discarding neighboring string overrides', async () => {
  const host = document.createElement('div');
  host.setAttribute('locale', 'en');
  await fc.assert(fc.property(fc.string({ maxLength: 40 }), fc.string({ maxLength: 80 }), (suffix, label) => {
    const plural = { one: 'One item', other: 'Several items', [`unsupported-${suffix}`]: 'Invalid category' };
    const snapshot = snapshotLyraLocaleStrings({ items: plural, label });
    expect(Object.keys(snapshot)).to.deep.equal(['label']);
    expect(resolveLyraString(host, 'label', snapshot)).to.equal(label);
    expect(resolveLyraString(host, 'items', snapshot, 'Fallback items', { count: 2 })).to.equal('Fallback items');
    expect(Object.isFrozen(snapshot)).to.equal(true);
  }), propertyRuns());
});

it('preserves arbitrary UTF-16 text around repeated rich localized values', async () => {
  const text = fc.array(fc.integer({ min: 0, max: 0xffff }), { maxLength: 200 })
    .map(units => units.map(unit => String.fromCharCode(unit)).join(''));
  await fc.assert(fc.property(text, text, text, (prefix, middle, suffix) => {
    const template = `${prefix}{value}${middle}{value}${suffix}`;
    const result = resolveLocalizedParts(template, marker => `${prefix}${marker}${middle}${marker}${suffix}`);
    expect(result).to.deep.equal([prefix, middle, suffix]);
  }), propertyRuns());
});

it('splits arbitrary UTF-16 text around two distinct rich slots in translated order', async () => {
  const text = fc.array(fc.integer({ min: 0, max: 0xffff }), { maxLength: 200 })
    .map(units => units.map(unit => String.fromCharCode(unit)).join(''));
  await fc.assert(fc.property(text, text, text, fc.boolean(), (prefix, middle, suffix, swap) => {
    const [first, second] = swap ? ['b', 'a'] : ['a', 'b'];
    const template = `${prefix}{${first}}${middle}{${second}}${suffix}`;
    const result = resolveLocalizedSlots(template, ['a', 'b'], m => `${prefix}${m[first]}${middle}${m[second]}${suffix}`);
    const expected = [prefix, { slot: first }, middle, { slot: second }, suffix].filter(part => part !== '');
    expect(result).to.deep.equal(expected);
  }), propertyRuns());
});
