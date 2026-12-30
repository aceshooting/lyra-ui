import { expect } from '@open-wc/testing';
import { formatPlainList } from './intl-cache.js';

it('matches native list formatting from zero to three items, preserving a lone label verbatim', () => {
  const variants: (Intl.ListFormatOptions | undefined)[] = [
    undefined,
    { type: 'conjunction' },
    { type: 'disjunction', style: 'long' },
    { type: 'unit' },
    { type: 'unit', style: 'short' },
    { type: 'unit', style: 'narrow' },
  ];
  const labels = ['  طلبات  ', '売上', 'Fees'];
  for (const locale of ['en', 'ar', 'ja']) {
    for (const options of variants) {
      const native = new Intl.ListFormat(locale, options);
      for (let count = 0; count <= labels.length; count++) {
        const items = labels.slice(0, count);
        const context = `${locale} ${options?.type ?? 'default'} ${options?.style ?? 'long'} ${count}`;
        expect(formatPlainList(locale, items, options), context).to.equal(native.format(items));
      }
    }
  }
});
