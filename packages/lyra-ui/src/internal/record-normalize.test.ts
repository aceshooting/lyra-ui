import { expect } from '@open-wc/testing';
import { boundedRecordString, normalizeLabeledOptions } from './record-normalize.js';

describe('boundedRecordString', () => {
  it('truncates a string to the bound and treats every other value as empty', () => {
    expect(boundedRecordString('abcdef', 3)).to.equal('abc');
    expect(boundedRecordString('abc', 10)).to.equal('abc');
    for (const value of [undefined, null, 5, {}, ['abc']]) expect(boundedRecordString(value, 10), String(value)).to.equal('');
  });
});

describe('normalizeLabeledOptions', () => {
  it('returns a frozen empty list for input that is not an array', () => {
    for (const value of [undefined, null, 'abc', { length: 1, 0: { value: 'a' } }]) {
      const options = normalizeLabeledOptions(value, 5, 10);
      expect(options.length, String(value)).to.equal(0);
      expect(Object.isFrozen(options)).to.equal(true);
    }
  });

  it('keeps the first of duplicate values, skips blank values and non-records, and bounds count and text', () => {
    const options = normalizeLabeledOptions([
      { value: 'a', label: 'Alpha' },
      { value: 'a', label: 'Duplicate' },
      { value: '   ', label: 'Blank' },
      null,
      'text',
      ['array'],
      { value: 'b' },
      { value: 'c', label: 'Gamma label that is far too long' },
      { value: 'd', label: 'Beyond the count bound' },
    ], 8, 8);
    expect(options).to.deep.equal([{ value: 'a', label: 'Alpha' }, { value: 'b' }, { value: 'c', label: 'Gamma la' }]);
    expect(Object.isFrozen(options)).to.equal(true);
    expect(options.every((option) => Object.isFrozen(option))).to.equal(true);
  });

  it('reads only own data properties and never runs an accessor', () => {
    let reads = 0;
    const accessor = Object.defineProperty({ label: 'Hidden' }, 'value', { enumerable: true, get() { reads += 1; return 'x'; } });
    const labelAccessor = Object.defineProperty({ value: 'kept' }, 'label', { enumerable: true, get() { reads += 1; return 'Label'; } });
    const options = normalizeLabeledOptions([accessor, labelAccessor, Object.create({ value: 'inherited' })], 5, 10);
    expect(options).to.deep.equal([{ value: 'kept' }]);
    expect(reads).to.equal(0);
  });

  it('avoids index getters, throwing proxies, overridden slice/species, and prototype holes', () => {
    let reads = 0;
    const withIndexGetter: unknown[] = [{ value: 'kept' }];
    Object.defineProperty(withIndexGetter, 1, {
      enumerable: true,
      get() {
        reads += 1;
        return { value: 'getter' };
      },
    });
    expect(normalizeLabeledOptions(withIndexGetter, 5, 10)).to.deep.equal([{ value: 'kept' }]);
    expect(reads).to.equal(0);

    const throwingProxy = new Proxy([{ value: 'a' }], {
      get() { throw new Error('proxy get trap'); },
      getOwnPropertyDescriptor() { throw new Error('proxy descriptor trap'); },
    });
    expect(normalizeLabeledOptions(throwingProxy, 5, 10)).to.deep.equal([]);

    let sliceCalls = 0;
    const customSlice = [{ value: 'one' }, { value: 'two' }, { value: 'three' }];
    Object.defineProperty(customSlice, 'slice', {
      value: () => {
        sliceCalls += 1;
        return [{ value: 'bypass-1' }, { value: 'bypass-2' }, { value: 'bypass-3' }];
      },
    });
    expect(normalizeLabeledOptions(customSlice, 2, 10)).to.deep.equal([{ value: 'one' }, { value: 'two' }]);
    expect(sliceCalls).to.equal(0);

    let speciesCalls = 0;
    class SpeciesArray extends Array<unknown> {
      static override get [Symbol.species]() {
        speciesCalls += 1;
        return Array;
      }
    }
    const speciesInput = new SpeciesArray({ value: 'first' }, { value: 'second' }, { value: 'third' });
    expect(normalizeLabeledOptions(speciesInput, 2, 10)).to.deep.equal([{ value: 'first' }, { value: 'second' }]);
    expect(speciesCalls).to.equal(0);

    const sparse = new Array<unknown>(2);
    sparse[1] = { value: 'own' };
    const previousHole = Object.getOwnPropertyDescriptor(Array.prototype, 0);
    Object.defineProperty(Array.prototype, 0, {
      configurable: true,
      writable: true,
      value: { value: 'inherited-hole' },
    });
    try {
      expect(normalizeLabeledOptions(sparse, 5, 10)).to.deep.equal([{ value: 'own' }]);
    } finally {
      if (previousHole) Object.defineProperty(Array.prototype, 0, previousHole);
      else Reflect.deleteProperty(Array.prototype, 0);
    }
  });
});
