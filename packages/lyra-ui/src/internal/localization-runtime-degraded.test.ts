import { expect } from '@open-wc/testing';
import {
  emptyLyraLocaleStrings, getLyraLocaleDirection, registerLyraLocale, resolveLyraStringWithLocale,
} from './localization-runtime.js';

describe('localization with missing or unusual data', () => {
  it('shares one frozen empty override record', () => {
    expect(emptyLyraLocaleStrings()).to.equal(emptyLyraLocaleStrings());
    expect(Object.keys(emptyLyraLocaleStrings())).to.deep.equal([]);
    expect(Object.isFrozen(emptyLyraLocaleStrings())).to.equal(true);
  });

  it('reads as left-to-right when the platform cannot describe a locale', () => {
    expect(getLyraLocaleDirection('ks-Arab')).to.equal('rtl');
    const original = Intl.Locale;
    Object.defineProperty(Intl, 'Locale', { configurable: true, writable: true, value: class { constructor() { throw new RangeError('unsupported'); } } });
    try {
      expect(getLyraLocaleDirection('ks-Arab')).to.equal('ltr');
    } finally {
      Object.defineProperty(Intl, 'Locale', { configurable: true, writable: true, value: original });
    }
  });

  it('answers an empty message for a key that is not a string', () => {
    expect(resolveLyraStringWithLocale(() => 'en', 7 as never)).to.equal('');
    expect(resolveLyraStringWithLocale(() => 'en', 'unknownKey')).to.equal('unknownKey');
  });

  it('keeps the chain bounded for a tag with the most subtags it accepts', () => {
    registerLyraLocale('qaa-latn-xx', { close: 'Sibling' });
    const long = `qaa-${Array.from({ length: 30 }, (_, index) => `v${String(index).padStart(4, '0')}`).join('-')}`;
    expect(resolveLyraStringWithLocale(() => long, 'close', undefined, undefined, undefined, { close: 'Close' })).to.equal('Sibling');
  });
});
