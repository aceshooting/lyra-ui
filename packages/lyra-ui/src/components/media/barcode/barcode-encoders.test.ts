import { expect } from '@open-wc/testing';
import {
  BARCODE_FORMATS,
  MAX_BARCODE_VALUE_LENGTH,
  computeCode39CheckChar,
  computeGs1CheckDigit,
  encodeBarcode,
  type LyraBarcodeEncodeSuccess,
  type BarcodeFormat,
} from './barcode-encoders.js';

function assertStructuralInvariants(result: LyraBarcodeEncodeSuccess): void {
  expect(result.widths.length).to.be.greaterThan(0);
  expect(result.widths.length % 2).to.equal(1);
  let widthSum = 0;
  for (const w of result.widths) {
    expect(Number.isInteger(w) && w > 0).to.equal(true);
    widthSum += w;
  }
  expect(result.totalModules).to.equal(widthSum);
  expect(result.bars.length).to.be.greaterThan(0);

  let prevEnd = -1;
  for (const bar of result.bars) {
    expect(bar.x).to.be.greaterThan(prevEnd);
    expect(bar.width).to.be.greaterThan(0);
    prevEnd = bar.x + bar.width;
  }
  expect(prevEnd).to.equal(result.totalModules);
  expect(Object.isFrozen(result)).to.equal(true);
  expect(Object.isFrozen(result.widths)).to.equal(true);
  expect(Object.isFrozen(result.bars)).to.equal(true);
}

describe('barcode-encoders', () => {
  describe('GS1 check digit helper', () => {
    it('computes exact Modulo-10 check digits across EAN-13, EAN-8, UPC-A, and ITF-14', () => {
      expect(computeGs1CheckDigit('400638133393')).to.equal(1);
      expect(computeGs1CheckDigit('978020137962')).to.equal(4);
      expect(computeGs1CheckDigit('000000000000')).to.equal(0);
      expect(computeGs1CheckDigit('9638507')).to.equal(4);
      expect(computeGs1CheckDigit('5512345')).to.equal(7);
      expect(computeGs1CheckDigit('03600029145')).to.equal(2);
      expect(computeGs1CheckDigit('0001234560001')).to.equal(2);
      expect(computeGs1CheckDigit('1001234567890')).to.equal(2);
    });
  });

  describe('Code 39 check character helper', () => {
    it('computes the standard Modulo-43 check character', () => {
      expect(computeCode39CheckChar('CODE39')).to.equal('W');
      expect(computeCode39CheckChar('0')).to.equal('0');
      expect(computeCode39CheckChar('12345ABCDE')).to.equal('W');
      expect(computeCode39CheckChar('12345ABCDE1')).to.equal('X');
    });
  });

  describe('hostile and default inputs', () => {
    it('defaults to code128 when format is omitted and rejects non-string values', () => {
      const result = encodeBarcode('ABC');
      expect(result.ok).to.equal(true);
      expect(result.format).to.equal('code128');

      const nonString = encodeBarcode(null as unknown as string, 'code128');
      expect(nonString).to.deep.equal({
        ok: false,
        format: 'code128',
        reason: 'invalid-characters',
      });
    });

    it('returns empty for an empty string across every supported format', () => {
      for (const format of BARCODE_FORMATS) {
        expect(encodeBarcode('', format)).to.deep.equal({
          ok: false,
          format,
          reason: 'empty',
        });
      }
    });
  });

  describe('code128', () => {
    it('encodes pure Code B with exact ISO/IEC 15417 start, checksum, and stop widths', () => {
      const result = encodeBarcode('Wikipedia', 'code128');
      expect(result.ok).to.equal(true);
      if (!result.ok) return;
      assertStructuralInvariants(result);
      expect(result.normalizedText).to.equal('Wikipedia');
      // 1 start + 9 data + 1 check = 11 symbols * 11 modules + 13 stop = 134 modules.
      expect(result.totalModules).to.equal(134);
      // Start B = 211214
      expect(result.widths.slice(0, 6)).to.deep.equal([2, 1, 1, 2, 1, 4]);
      // Checksum 88 ('x') = 421211, Stop 106 = 2331112
      expect(result.widths.slice(-13)).to.deep.equal([4, 2, 1, 2, 1, 1, 2, 3, 3, 1, 1, 1, 2]);
    });

    it('uses compact Code C for 2-digit and >=4-digit numeric strings', () => {
      const two = encodeBarcode('42', 'code128');
      expect(two.ok).to.equal(true);
      if (!two.ok) return;
      assertStructuralInvariants(two);
      // Start C + 42 + checksum + stop = 3*11 + 13 = 46 modules
      expect(two.totalModules).to.equal(46);
      expect(two.widths.slice(0, 6)).to.deep.equal([2, 1, 1, 2, 3, 2]);

      const six = encodeBarcode('123456', 'code128');
      expect(six.ok).to.equal(true);
      if (!six.ok) return;
      assertStructuralInvariants(six);
      // Start C (105), 12, 34, 56, checksum 44 (132131), Stop (2331112) = 5*11 + 13 = 68 modules
      expect(six.totalModules).to.equal(68);
      expect(six.widths.slice(0, 6)).to.deep.equal([2, 1, 1, 2, 3, 2]);
      expect(six.widths.slice(-13, -7)).to.deep.equal([1, 3, 2, 1, 3, 1]);
    });

    it('switches cleanly between Code B and Code C for mixed alphanumeric inputs', () => {
      // Odd 5 leading digits: Start C, 12, 34, Code B, '5' = 6*11 + 13 = 79 modules
      const five = encodeBarcode('12345', 'code128');
      expect(five.ok).to.equal(true);
      if (five.ok) {
        assertStructuralInvariants(five);
        expect(five.totalModules).to.equal(79);
      }

      // Trailing 4 digits: Start B, A, B, Code C, 12, 34 = 7*11 + 13 = 90 modules
      const trailingEven = encodeBarcode('AB1234', 'code128');
      expect(trailingEven.ok).to.equal(true);
      if (trailingEven.ok) {
        assertStructuralInvariants(trailingEven);
        expect(trailingEven.totalModules).to.equal(90);
      }

      // Trailing 5 digits: Start B, A, B, '1', Code C, 23, 45 = 8*11 + 13 = 101 modules
      const trailingOdd = encodeBarcode('AB12345', 'code128');
      expect(trailingOdd.ok).to.equal(true);
      if (trailingOdd.ok) {
        assertStructuralInvariants(trailingOdd);
        expect(trailingOdd.totalModules).to.equal(101);
      }

      // Middle 6 digits: Start B, A, B, Code C, 12, 34, 56, Code B, C, D = 11*11 + 13 = 134 modules
      const middleSix = encodeBarcode('AB123456CD', 'code128');
      expect(middleSix.ok).to.equal(true);
      if (middleSix.ok) {
        assertStructuralInvariants(middleSix);
        expect(middleSix.totalModules).to.equal(134);
      }

      // Middle 4 digits stays in Code B: Start B + 8 chars + check = 10*11 + 13 = 123 modules
      const middleFour = encodeBarcode('AB1234CD', 'code128');
      expect(middleFour.ok).to.equal(true);
      if (middleFour.ok) {
        assertStructuralInvariants(middleFour);
        expect(middleFour.totalModules).to.equal(123);
      }
    });

    it('encodes the complete printable ASCII range (0x20..0x7E) and all 00..99 Code C pairs', () => {
      let ascii = '';
      for (let cp = 0x20; cp <= 0x7e; cp++) ascii += String.fromCharCode(cp);
      const asciiResult = encodeBarcode(ascii, 'code128');
      expect(asciiResult.ok).to.equal(true);
      if (asciiResult.ok) assertStructuralInvariants(asciiResult);

      let pairs = '';
      for (let n = 0; n < 100; n++) pairs += String(n).padStart(2, '0');
      const pairsResult = encodeBarcode(pairs, 'code128');
      expect(pairsResult.ok).to.equal(true);
      if (pairsResult.ok) {
        assertStructuralInvariants(pairsResult);
        // Start C + 100 pairs + checksum = 102*11 + 13 = 1135 modules
        expect(pairsResult.totalModules).to.equal(1135);
      }
    });

    it('enforces length bounds and rejects control or non-ASCII characters', () => {
      expect(encodeBarcode('A'.repeat(MAX_BARCODE_VALUE_LENGTH), 'code128').ok).to.equal(true);
      expect(encodeBarcode('A'.repeat(MAX_BARCODE_VALUE_LENGTH + 1), 'code128')).to.deep.equal({
        ok: false,
        format: 'code128',
        reason: 'invalid-length',
      });
      for (const invalid of ['\n', 'hello\tworld', '\u001f', '\u007f', 'café', 'SKU-🔥']) {
        expect(encodeBarcode(invalid, 'code128')).to.deep.equal({
          ok: false,
          format: 'code128',
          reason: 'invalid-characters',
        });
      }
    });
  });

  describe('ean13', () => {
    it('auto-computes check digit from 12 digits and validates 13-digit inputs', () => {
      const from12 = encodeBarcode('400638133393', 'ean13');
      const from13 = encodeBarcode('4006381333931', 'ean13');
      expect(from12.ok).to.equal(true);
      expect(from13.ok).to.equal(true);
      if (!from12.ok || !from13.ok) return;
      assertStructuralInvariants(from12);
      expect(from12.normalizedText).to.equal('4006381333931');
      expect(from12.totalModules).to.equal(95);
      expect(from12.widths).to.deep.equal(from13.widths);
      // Verify exact guard bar positions: start (0, 2), center (46, 48), end (92, 94)
      const guardXs = from12.bars.filter((bar) => bar.guard).map((bar) => bar.x);
      expect(guardXs).to.deep.equal([0, 2, 46, 48, 92, 94]);
    });

    it('encodes every first-digit parity group (0..9) to exactly 95 modules', () => {
      for (let first = 0; first <= 9; first++) {
        const result = encodeBarcode(`${first}12345678901`, 'ean13');
        expect(result.ok).to.equal(true);
        if (result.ok) {
          assertStructuralInvariants(result);
          expect(result.totalModules).to.equal(95);
          expect(result.normalizedText.length).to.equal(13);
        }
      }
    });

    it('rejects bad characters, lengths, and check digits', () => {
      expect(encodeBarcode('40063813339a', 'ean13')).to.deep.equal({
        ok: false,
        format: 'ean13',
        reason: 'invalid-characters',
      });
      expect(encodeBarcode('12345678901', 'ean13')).to.deep.equal({
        ok: false,
        format: 'ean13',
        reason: 'invalid-length',
      });
      expect(encodeBarcode('12345678901234', 'ean13')).to.deep.equal({
        ok: false,
        format: 'ean13',
        reason: 'invalid-length',
      });
      expect(encodeBarcode('4006381333939', 'ean13')).to.deep.equal({
        ok: false,
        format: 'ean13',
        reason: 'invalid-checksum',
      });
    });
  });

  describe('ean8', () => {
    it('encodes 7-digit and 8-digit EAN-8 codes to 67 modules with guard bars', () => {
      const from7 = encodeBarcode('9638507', 'ean8');
      const from8 = encodeBarcode('96385074', 'ean8');
      expect(from7.ok).to.equal(true);
      expect(from8.ok).to.equal(true);
      if (!from7.ok || !from8.ok) return;
      assertStructuralInvariants(from7);
      expect(from7.normalizedText).to.equal('96385074');
      expect(from7.totalModules).to.equal(67);
      expect(from7.widths).to.deep.equal(from8.widths);
      const guardXs = from7.bars.filter((bar) => bar.guard).map((bar) => bar.x);
      expect(guardXs).to.deep.equal([0, 2, 32, 34, 64, 66]);
    });

    it('rejects invalid EAN-8 characters, lengths, and check digits', () => {
      expect(encodeBarcode('963850X', 'ean8')).to.deep.equal({
        ok: false,
        format: 'ean8',
        reason: 'invalid-characters',
      });
      expect(encodeBarcode('123456', 'ean8')).to.deep.equal({
        ok: false,
        format: 'ean8',
        reason: 'invalid-length',
      });
      expect(encodeBarcode('123456789', 'ean8')).to.deep.equal({
        ok: false,
        format: 'ean8',
        reason: 'invalid-length',
      });
      expect(encodeBarcode('96385070', 'ean8')).to.deep.equal({
        ok: false,
        format: 'ean8',
        reason: 'invalid-checksum',
      });
    });
  });

  describe('upca', () => {
    it('encodes 11-digit and 12-digit UPC-A codes to 95 modules matching EAN-13 with leading 0', () => {
      const from11 = encodeBarcode('03600029145', 'upca');
      const from12 = encodeBarcode('036000291452', 'upca');
      const eanEquivalent = encodeBarcode('0036000291452', 'ean13');
      expect(from11.ok).to.equal(true);
      expect(from12.ok).to.equal(true);
      expect(eanEquivalent.ok).to.equal(true);
      if (!from11.ok || !from12.ok || !eanEquivalent.ok) return;
      assertStructuralInvariants(from11);
      expect(from11.normalizedText).to.equal('036000291452');
      expect(from11.totalModules).to.equal(95);
      expect(from11.widths).to.deep.equal(from12.widths);
      expect(from11.widths).to.deep.equal(eanEquivalent.widths);
      // UPC-A extends start/end guards, center guard, and outer first/last digit bars
      const guardBars = from11.bars.filter((bar) => bar.guard);
      expect(guardBars.length).to.equal(10);
    });

    it('rejects invalid UPC-A characters, lengths, and check digits', () => {
      expect(encodeBarcode('0360002914Z', 'upca')).to.deep.equal({
        ok: false,
        format: 'upca',
        reason: 'invalid-characters',
      });
      expect(encodeBarcode('0360002914', 'upca')).to.deep.equal({
        ok: false,
        format: 'upca',
        reason: 'invalid-length',
      });
      expect(encodeBarcode('0360002914520', 'upca')).to.deep.equal({
        ok: false,
        format: 'upca',
        reason: 'invalid-length',
      });
      expect(encodeBarcode('036000291459', 'upca')).to.deep.equal({
        ok: false,
        format: 'upca',
        reason: 'invalid-checksum',
      });
    });
  });

  describe('code39', () => {
    it('encodes all 43 valid Code 39 characters with start/stop asterisks and optional mod-43 check digit', () => {
      const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-. $/+%';
      const allChars = encodeBarcode(alphabet, 'code39');
      expect(allChars.ok).to.equal(true);
      if (!allChars.ok) return;
      assertStructuralInvariants(allChars);
      expect(allChars.normalizedText).to.equal(alphabet);
      // Each char = 15 modules + 1 narrow gap, for (43 + 2) chars -> 45*16 - 1 = 719 modules
      expect(allChars.totalModules).to.equal(719);
      // Starts and ends with '*' = 131131311
      expect(allChars.widths.slice(0, 9)).to.deep.equal([1, 3, 1, 1, 3, 1, 3, 1, 1]);
      expect(allChars.widths.slice(-9)).to.deep.equal([1, 3, 1, 1, 3, 1, 3, 1, 1]);

      const withCheck = encodeBarcode('CODE39', 'code39', { checkDigit: true });
      expect(withCheck.ok).to.equal(true);
      if (!withCheck.ok) return;
      assertStructuralInvariants(withCheck);
      expect(withCheck.normalizedText).to.equal('CODE39W');
      expect(withCheck.totalModules).to.equal(9 * 16 - 1);
    });

    it('rejects lowercase, asterisks, unsupported symbols, and over-limit length', () => {
      for (const invalid of ['abc', '*CODE39*', 'HELLO@WORLD', 'A_B']) {
        expect(encodeBarcode(invalid, 'code39')).to.deep.equal({
          ok: false,
          format: 'code39',
          reason: 'invalid-characters',
        });
      }
      expect(encodeBarcode('A'.repeat(MAX_BARCODE_VALUE_LENGTH + 1), 'code39')).to.deep.equal({
        ok: false,
        format: 'code39',
        reason: 'invalid-length',
      });
    });
  });

  describe('itf14', () => {
    it('encodes 13-digit and 14-digit ITF-14 inputs to exactly 135 modules', () => {
      const from13 = encodeBarcode('0001234560001', 'itf14');
      const from14 = encodeBarcode('00012345600012', 'itf14');
      expect(from13.ok).to.equal(true);
      expect(from14.ok).to.equal(true);
      if (!from13.ok || !from14.ok) return;
      assertStructuralInvariants(from13);
      expect(from13.normalizedText).to.equal('00012345600012');
      // 4 start + 7*18 interleaved pairs + 5 stop = 135 modules
      expect(from13.totalModules).to.equal(135);
      expect(from13.widths).to.deep.equal(from14.widths);
      expect(from13.widths.slice(0, 4)).to.deep.equal([1, 1, 1, 1]);
      expect(from13.widths.slice(-3)).to.deep.equal([3, 1, 1]);
    });

    it('rejects invalid ITF-14 characters, lengths, and check digits', () => {
      expect(encodeBarcode('000123456000X', 'itf14')).to.deep.equal({
        ok: false,
        format: 'itf14',
        reason: 'invalid-characters',
      });
      expect(encodeBarcode('000123456000', 'itf14')).to.deep.equal({
        ok: false,
        format: 'itf14',
        reason: 'invalid-length',
      });
      expect(encodeBarcode('000123456000123', 'itf14')).to.deep.equal({
        ok: false,
        format: 'itf14',
        reason: 'invalid-length',
      });
      expect(encodeBarcode('00012345600019', 'itf14')).to.deep.equal({
        ok: false,
        format: 'itf14',
        reason: 'invalid-checksum',
      });
    });
  });

  describe('codabar', () => {
    it('encodes bare data with implicit A start/stop and explicit A-D delimiters', () => {
      const bare = encodeBarcode('0123456789-$:/.+', 'codabar');
      expect(bare.ok).to.equal(true);
      if (!bare.ok) return;
      assertStructuralInvariants(bare);
      expect(bare.normalizedText).to.equal('0123456789-$:/.+');
      // Implicit A start and A stop = 1133131
      expect(bare.widths.slice(0, 7)).to.deep.equal([1, 1, 3, 3, 1, 3, 1]);
      expect(bare.widths.slice(-7)).to.deep.equal([1, 1, 3, 3, 1, 3, 1]);

      const explicit = encodeBarcode('B12345C', 'codabar');
      expect(explicit.ok).to.equal(true);
      if (!explicit.ok) return;
      assertStructuralInvariants(explicit);
      expect(explicit.normalizedText).to.equal('B12345C');
      expect(explicit.widths.slice(0, 7)).to.deep.equal([1, 3, 1, 3, 1, 1, 3]);
      expect(explicit.widths.slice(-7)).to.deep.equal([1, 1, 1, 3, 1, 3, 3]);

      const startD = encodeBarcode('D987D', 'codabar');
      expect(startD.ok).to.equal(true);
      if (startD.ok) {
        assertStructuralInvariants(startD);
        expect(startD.widths.slice(0, 7)).to.deep.equal([1, 1, 1, 3, 3, 3, 1]);
      }
    });

    it('rejects unmatched delimiters, embedded delimiters, invalid characters, and empty delimiter pairs', () => {
      expect(encodeBarcode('A', 'codabar')).to.deep.equal({
        ok: false,
        format: 'codabar',
        reason: 'invalid-length',
      });
      expect(encodeBarcode('AB', 'codabar')).to.deep.equal({
        ok: false,
        format: 'codabar',
        reason: 'invalid-length',
      });
      for (const invalid of ['A123', '123B', 'A12B34C', 'a123b', '123E', '123 456']) {
        expect(encodeBarcode(invalid, 'codabar')).to.deep.equal({
          ok: false,
          format: 'codabar',
          reason: 'invalid-characters',
        });
      }
      expect(encodeBarcode('1'.repeat(MAX_BARCODE_VALUE_LENGTH + 1), 'codabar')).to.deep.equal({
        ok: false,
        format: 'codabar',
        reason: 'invalid-length',
      });
    });
  });

  describe('format list completeness', () => {
    it('exports all 7 documented formats', () => {
      const expected: readonly BarcodeFormat[] = [
        'code128',
        'ean13',
        'ean8',
        'upca',
        'code39',
        'itf14',
        'codabar',
      ];
      expect([...BARCODE_FORMATS]).to.deep.equal(expected);
    });
  });

  describe('hostile runtime format, options, and helper inputs', () => {
    it('fails closed on unknown runtime formats and hostile options objects', () => {
      for (const badFormat of ['qr', '', null, 123, {}]) {
        const result = encodeBarcode('ABC', badFormat as unknown as BarcodeFormat);
        expect(result).to.deep.equal({
          ok: false,
          format: 'code128',
          reason: 'invalid-characters',
        });
        expect(Object.isFrozen(result)).to.equal(true);
      }
      expect(encodeBarcode(null as unknown as string, 'qr' as unknown as BarcodeFormat)).to.deep.equal({
        ok: false,
        format: 'code128',
        reason: 'invalid-characters',
      });

      const throwingOptions = {};
      Object.defineProperty(throwingOptions, 'checkDigit', {
        get() {
          throw new Error('hostile getter');
        },
      });
      const withThrowingOptions = encodeBarcode('CODE39', 'code39', throwingOptions);
      expect(withThrowingOptions.ok).to.equal(true);
      if (withThrowingOptions.ok) expect(withThrowingOptions.normalizedText).to.equal('CODE39');

      const revocable = Proxy.revocable({}, {});
      revocable.revoke();
      const withRevokedProxy = encodeBarcode('CODE39', 'code39', revocable.proxy);
      expect(withRevokedProxy.ok).to.equal(true);
      if (withRevokedProxy.ok) expect(withRevokedProxy.normalizedText).to.equal('CODE39');

      expect(computeGs1CheckDigit(null as unknown as string)).to.equal(0);
      expect(computeGs1CheckDigit('abc')).to.equal(0);
      expect(computeCode39CheckChar(null as unknown as string)).to.equal('0');
      expect(computeCode39CheckChar('lower')).to.equal('0');
    });
  });
});
