import { expect } from '@open-wc/testing';
import {
  caretAfterFormat,
  fallbackParse,
  loadLibphonenumberAdapter,
  normalizeCountryCatalog,
  normalizeParseResult,
} from './phone-number-adapter.js';

describe('phone-number-adapter fallback classification', () => {
  it('reports text no further digits can complete as invalid rather than incomplete', () => {
    const statuses = ['+1234567890123456', '+0123', '++123', '+1+202', '+1', '0612', '+12025550123']
      .map((text) => fallbackParse(text).status);
    expect(statuses).to.deep.equal(['invalid', 'invalid', 'invalid', 'invalid', 'incomplete', 'incomplete', 'valid']);
  });
});

describe('phone-number-adapter result normalization', () => {
  it('treats a non-object adapter result as invalid input', () => {
    expect(normalizeParseResult(null, '555')).to.deep.equal({ status: 'invalid', formatted: '555' });
    expect(normalizeParseResult('valid', '555')).to.deep.equal({ status: 'invalid', formatted: '555' });
  });

  it('keeps the adapter formatting but rejects a non-string country', () => {
    expect(normalizeParseResult({ status: 'incomplete', formatted: '55 5', country: 7 }, '555'))
      .to.deep.equal({ status: 'invalid', formatted: '55 5' });
    expect(normalizeParseResult({ status: 'incomplete', country: 7 }, '555'))
      .to.deep.equal({ status: 'invalid', formatted: '555' });
  });

  it('downgrades a valid status without a well-formed E.164 number, keeping the country', () => {
    expect(normalizeParseResult({ status: 'valid', e164: '12345', country: 'us' }, '12345'))
      .to.deep.equal({ status: 'invalid', formatted: '12345', country: 'US' });
    expect(normalizeParseResult({ status: 'valid', formatted: '1 2', e164: 12 }, '12'))
      .to.deep.equal({ status: 'invalid', formatted: '1 2' });
  });
});

describe('phone-number-adapter country catalog', () => {
  it('skips primitive and null rows while keeping valid ones', () => {
    const rows = normalizeCountryCatalog([null, 'FR', 3, { code: 'fr', callingCode: '+33', label: 'France' }]);
    expect(rows).to.deep.equal([{ code: 'FR', callingCode: '33', label: 'France' }]);
  });
});

describe('loadLibphonenumberAdapter', () => {
  it('accepts a callable namespace that exposes the required capability', async () => {
    const api = Object.assign(() => undefined, {
      getCountries: () => ['us'],
      getCountryCallingCode: () => '1',
      parsePhoneNumberFromString: () => undefined,
    });
    const adapter = await loadLibphonenumberAdapter(async () => api);
    expect((adapter.countries ?? []).map((country) => country.code)).to.deep.equal(['US']);
    expect(adapter.parse('abc')).to.deep.equal({ status: 'invalid', formatted: 'abc' });
  });

  it('rejects a primitive module with a descriptive TypeError', async () => {
    let error: unknown;
    try {
      await loadLibphonenumberAdapter(async () => 42);
    } catch (caught) {
      error = caught;
    }
    expect(error).to.be.instanceOf(TypeError);
    expect((error as Error).message).to.contain('getCountries');
  });
});

it('puts the caret beside the same digit in a number written with the digits of another script', () => {
  expect(caretAfterFormat('١٢٩٨٣٤', 4, '١٢ ٩٨ ٣٤')).to.equal(5);
  expect(caretAfterFormat('1234', 2, '𞥑𞥒 𞥓𞥔'), 'digits of two code units').to.equal(4);
});

describe('phone-number-adapter caret', () => {
  for (const [typed, caret, formatted, expected] of [
    ['2025550', 3, '(202) 555-0', 4],
    ['123', 0, '1 23', 0],
    // The formatter dropped digits before the caret: it stands at the end of what is left.
    ['12345', 3, '99', 2],
  ] as const) it(`maps ${typed}|${caret} to ${formatted}|${expected}`, () => {
    expect(caretAfterFormat(typed, caret, formatted)).to.equal(expected);
  });
});
