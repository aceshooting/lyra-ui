import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../test/property-options.js';
import { compileSafePattern } from './safe-pattern.js';

const { pattern } = fc.letrec<{ pattern: string; atom: string }>((tie) => ({
  atom: fc.oneof(
    { withCrossShrink: true, maxDepth: 3 },
    fc.constantFrom('a', 'b', '-', '.', '\\d', '\\w', '[ab]', '[^a]', '[\\]\\-1]', '\\b', '\\B', '^', '$', '\\u{61}', '\u{1F600}', '\\p{L}', '\\x62'),
    fc.tuple(fc.constantFrom('(', '(?:', '(?<n>'), tie('pattern')).map(([open, inner]) => `${open}${inner})`),
  ),
  pattern: fc.array(
    fc.tuple(tie('atom'), fc.constantFrom('', '', '', '*', '+', '?', '{2}', '{1,2}', '{0,1}?', '*?', '|')),
    { minLength: 1, maxLength: 3 },
  ).map((parts) => parts.map(([atom, suffix]) => atom + suffix).join('')),
}));
const text = fc.array(fc.constantFrom('a', 'b', '-', '1', ']', ' ', '\n', '\u{1F600}'), { maxLength: 7 }).map((parts) => parts.join(''));

describe('safe patterns', () => {
  it('match exactly what the native expression matches', () => {
    let compared = 0;
    fc.assert(fc.property(pattern, fc.array(text, { minLength: 4, maxLength: 4 }), (source, texts) => {
      let native: RegExp;
      try { native = new RegExp(source, 'u'); } catch {
        expect(compileSafePattern(source)).to.equal(null);
        return;
      }
      const compiled = compileSafePattern(source);
      expect(compiled === null, source).to.equal(false);
      for (const value of texts) expect(compiled!.test(value), `${source} on ${JSON.stringify(value)}`).to.equal(native.test(value));
      compared += 1;
    }), propertyRuns(2_000));
    expect(compared).to.be.greaterThan(500);
  });

  it('answer at once where native backtracking takes exponential time', () => {
    const value = `${'a'.repeat(2_000)}!`;
    for (const source of ['^((a)+)+$', '^(a{1,2})+$', '^(a|aa)+$', '^(a|a?)+$', '^(a+)+$', '^a*a*a*a*a*b$']) {
      const start = performance.now();
      expect(compileSafePattern(source)!.test(value), source).to.equal(false);
      expect(compileSafePattern(source)!.test(source.endsWith('b$') ? 'aab' : 'aaaa'), source).to.equal(true);
      expect(performance.now() - start, source).to.be.lessThan(1_000);
    }
  });

  it('admit lookarounds and large counts only where native matching stays cheap', () => {
    const password = compileSafePattern('^(?=.*[A-Z])(?=.*\\d)[^\\s]{8,}$')!;
    expect([password.test('Secret123'), password.test('secret123')]).to.deep.equal([true, false]);
    const long = compileSafePattern('^.{1,5000}$')!;
    expect([long.test('x'.repeat(5_000)), long.test('x'.repeat(5_001))]).to.deep.equal([true, false]);
    for (const source of ['(?=a)((a)+)+$', '(?=(a|aa)+$)a', '(?!x)a*a*a*b', '(?=a)(a{0,20}){9}b', '^(.{1,5000})+$', '(?=.*.*.*b)a']) {
      expect(compileSafePattern(source), source).to.equal(null);
    }
  });

  it('refuse backreferences, malformed and overlong text, and read escaped digits correctly', () => {
    for (const source of ['(a)\\1', '(?<n>a)\\k<n>', '[unclosed', 'a'.repeat(513), 7]) {
      expect(compileSafePattern(source), String(source)).to.equal(null);
    }
    expect(compileSafePattern('^\\\\1$')!.test('\\1')).to.equal(true);
    expect(compileSafePattern('^[a\\]\\\\]+\\ud83d\\ude00$')!.test(']\\a\u{1F600}')).to.equal(true);
  });

  it('stay linear for optional chains, ambiguous alternatives and long texts', () => {
    const value = 'a'.repeat(2_000);
    for (const source of ['(?:a|aa)?'.repeat(20) + '!', '(a|aa)'.repeat(22) + '!', 'a?'.repeat(28) + 'a{28}!', 'a+a+a+a+a+a+!', '^[ab]{1,900}!']) {
      const start = performance.now();
      const compiled = compileSafePattern(source)!;
      expect(compiled.test(value), source).to.equal(false);
      expect(performance.now() - start, source).to.be.lessThan(1_500);
    }
  });

  it('match the complete text on request', () => {
    const whole = compileSafePattern('a|bc', true)!;
    expect(['a', 'bc', 'ab', 'xbc'].map((value) => whole.test(value))).to.deep.equal([true, true, false, false]);
    expect(whole.native.flags).to.equal('u');
    expect(compileSafePattern('a'.repeat(512), true)!.test('a'.repeat(512))).to.equal(true);
  });
});
