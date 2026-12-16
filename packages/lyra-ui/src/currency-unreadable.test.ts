import { expect } from '@open-wc/testing';
import { getCurrencyCatalog, normalizeCurrencyRates, type LyraCurrencyCatalog } from './currency.js';

it('rejects currency rates that cannot be inspected with a plain type error', () => {
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  for (const [value, message] of [[revoked.proxy, 'Cannot inspect the currency data record.'], [[], 'Currency data records cannot be arrays.'], [null, 'Expected a currency data record.']] as const) {
    expect(() => normalizeCurrencyRates(value)).to.throw(TypeError, message);
  }
});

it('lists no currencies for a catalog it cannot read and the built-in ones for an omitted catalog', () => {
  expect(getCurrencyCatalog('en', 'EUR' as unknown as LyraCurrencyCatalog)).to.deep.equal([]);
  expect(getCurrencyCatalog('en').some(entry => entry.code === 'EUR')).to.equal(true);
});
