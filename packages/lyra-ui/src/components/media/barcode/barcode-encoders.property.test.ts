import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import {
  BARCODE_FORMATS,
  computeCode39CheckChar,
  computeGs1CheckDigit,
  encodeBarcode,
  type LyraBarcodeEncodeSuccess,
} from './barcode-encoders.js';

const DIGIT_CHARS = '0123456789'.split('');
const CODE39_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-. $/+%'.split('');
const CODABAR_DATA = '0123456789-$:/.+'.split('');
const CODABAR_DELIM = ['A', 'B', 'C', 'D'];
const PRINTABLE_ASCII = Array.from({ length: 95 }, (_, i) => String.fromCharCode(0x20 + i));

function digitString(length: number): fc.Arbitrary<string> {
  return fc.string({ unit: fc.constantFrom(...DIGIT_CHARS), minLength: length, maxLength: length });
}

function assertValidSymbol(result: LyraBarcodeEncodeSuccess): void {
  expect(result.widths.length % 2).to.equal(1);
  let sum = 0;
  for (const w of result.widths) {
    expect(Number.isInteger(w) && w > 0).to.equal(true);
    sum += w;
  }
  expect(result.totalModules).to.equal(sum);
  let prevEnd = -1;
  for (const bar of result.bars) {
    expect(bar.x).to.be.greaterThan(prevEnd);
    expect(bar.width).to.be.greaterThan(0);
    prevEnd = bar.x + bar.width;
  }
  expect(prevEnd).to.equal(result.totalModules);
}

describe('barcode-encoders properties', () => {
  it('encodes every printable ASCII string in code128 with valid bar geometry and modulo-11 symbol length', async () => {
    const arb = fc.string({ unit: fc.constantFrom(...PRINTABLE_ASCII), minLength: 1, maxLength: 64 });
    await fc.assert(
      fc.property(arb, (value) => {
        const result = encodeBarcode(value, 'code128');
        expect(result.ok).to.equal(true);
        if (!result.ok) return;
        assertValidSymbol(result);
        expect(result.normalizedText).to.equal(value);
        // Every Code 128 symbol is 11*k + 13 modules (k >= 3: start + >=1 data + check)
        expect((result.totalModules - 13) % 11).to.equal(0);
        expect((result.totalModules - 13) / 11).to.be.at.least(3);
      }),
      propertyRuns(),
    );
  });

  it('auto-computes and validates check digits consistently across EAN-13, EAN-8, UPC-A, and ITF-14', async () => {
    const specs = [
      { format: 'ean13' as const, baseLen: 12, modules: 95 },
      { format: 'ean8' as const, baseLen: 7, modules: 67 },
      { format: 'upca' as const, baseLen: 11, modules: 95 },
      { format: 'itf14' as const, baseLen: 13, modules: 135 },
    ];
    for (const { format, baseLen, modules } of specs) {
      await fc.assert(
        fc.property(digitString(baseLen), (base) => {
          const check = computeGs1CheckDigit(base);
          const shortRes = encodeBarcode(base, format);
          const fullRes = encodeBarcode(`${base}${check}`, format);
          expect(shortRes.ok).to.equal(true);
          expect(fullRes.ok).to.equal(true);
          if (!shortRes.ok || !fullRes.ok) return;
          assertValidSymbol(shortRes);
          expect(shortRes.totalModules).to.equal(modules);
          expect(shortRes.normalizedText).to.equal(`${base}${check}`);
          expect(shortRes.widths).to.deep.equal(fullRes.widths);

          // Perturbing the check digit by +1..+9 mod 10 must always fail checksum validation
          const badCheck = (check + 1) % 10;
          expect(encodeBarcode(`${base}${badCheck}`, format)).to.deep.equal({
            ok: false,
            format,
            reason: 'invalid-checksum',
          });
        }),
        propertyRuns(),
      );
    }
  });

  it('encodes every valid Code 39 payload with exact 16*(n+2)-1 module geometry', async () => {
    const arb = fc.string({ unit: fc.constantFrom(...CODE39_CHARS), minLength: 1, maxLength: 32 });
    await fc.assert(
      fc.property(arb, fc.boolean(), (value, checkDigit) => {
        const result = encodeBarcode(value, 'code39', { checkDigit });
        expect(result.ok).to.equal(true);
        if (!result.ok) return;
        assertValidSymbol(result);
        const expectedText = checkDigit ? `${value}${computeCode39CheckChar(value)}` : value;
        expect(result.normalizedText).to.equal(expectedText);
        expect(result.totalModules).to.equal((expectedText.length + 2) * 16 - 1);
      }),
      propertyRuns(),
    );
  });

  it('encodes bare and delimited Codabar payloads with valid non-overlapping bars', async () => {
    const dataArb = fc.string({ unit: fc.constantFrom(...CODABAR_DATA), minLength: 1, maxLength: 24 });
    await fc.assert(
      fc.property(
        dataArb,
        fc.boolean(),
        fc.constantFrom(...CODABAR_DELIM),
        fc.constantFrom(...CODABAR_DELIM),
        (data, wrap, start, stop) => {
          const input = wrap ? `${start}${data}${stop}` : data;
          const result = encodeBarcode(input, 'codabar');
          expect(result.ok).to.equal(true);
          if (!result.ok) return;
          assertValidSymbol(result);
          expect(result.normalizedText).to.equal(input);
        },
      ),
      propertyRuns(),
    );
  });

  it('never throws on arbitrary Unicode strings for any format', async () => {
    await fc.assert(
      fc.property(fc.string({ maxLength: 300 }), fc.constantFrom(...BARCODE_FORMATS), (value, format) => {
        const result = encodeBarcode(value, format);
        expect(result.format).to.equal(format);
        if (result.ok) assertValidSymbol(result);
        else expect(['empty', 'invalid-characters', 'invalid-length', 'invalid-checksum']).to.include(result.reason);
      }),
      propertyRuns(),
    );
  });
});
