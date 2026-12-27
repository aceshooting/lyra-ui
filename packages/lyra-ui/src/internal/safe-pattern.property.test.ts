import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../test/property-options.js';
import { compileSafePattern } from './safe-pattern.js';

const { pattern } = fc.letrec<{ pattern: string; atom: string }>((tie) => ({
  atom: fc.oneof(
    { withCrossShrink: true, maxDepth: 3 },
    fc.constantFrom('a', 'b', '-', '.', '\\d', '\\w', '[ab]', '[^a]', '[\\]\\-1]', '\\b', '\\B', '^', '$', '\\u{61}', '\u{1F600}', '\\p{L}', '\\x62'),
    fc.tuple(fc.constantFrom('(', '(?:', '(?<n>', '(?=', '(?!', '(?<=', '(?<!'), tie('pattern')).map(([open, inner]) => `${open}${inner})`),
  ),
  pattern: fc.array(
    fc.tuple(tie('atom'), fc.constantFrom('', '', '', '*', '+', '?', '{2}', '{1,2}', '{0,1}?', '*?', '|')),
    { minLength: 1, maxLength: 3 },
  ).map((parts) => parts.map(([atom, suffix]) => atom + suffix).join('')),
}));
const text = fc.array(fc.constantFrom('a', 'b', '-', '1', ']', ' ', '\n', '\u{1F600}'), { maxLength: 7 }).map((parts) => parts.join(''));

describe('safe patterns', () => {
  it('match exactly what the native expression matches', async () => {
    let compared = 0;
    await fc.assert(fc.property(pattern, fc.array(text, { minLength: 4, maxLength: 4 }), (source, texts) => {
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

  it('decide lookarounds, modifier groups and large counts as the native expression does', () => {
    const password = compileSafePattern('^(?=.*[A-Z])(?=.*\\d)[^\\s]{8,}$')!;
    expect([password.test('Secret123'), password.test('secret123')]).to.deep.equal([true, false]);
    const long = compileSafePattern('^.{1,5000}$')!;
    expect([long.test('x'.repeat(5_000)), long.test('x'.repeat(5_001))]).to.deep.equal([true, false]);
    const cases = {
      'a{40}b': ['a'.repeat(39) + 'b', 'a'.repeat(41) + 'b', 'a'.repeat(20) + '-' + 'a'.repeat(40) + 'b'],
      '^(?:b|a{35,60})+$': ['a'.repeat(34), 'a'.repeat(75), 'b' + 'a'.repeat(35) + 'b' + 'a'.repeat(10), 'a'.repeat(61)],
      '(?<=^a{2,50})b': ['ab', 'a'.repeat(50) + 'b', 'a'.repeat(51) + 'b'],
      '-a{0,40}-': ['--', '-' + 'a'.repeat(40) + '-', '-' + 'a'.repeat(41) + '-'],
      '(?=a)((a)+)+$': ['aaa', 'aab'], '(?!x)a*a*a*b': ['aaab', 'xaaa'], '(?=(a|aa)+$)a': ['aaa', 'aab', 'baa'],
      '(?<!a)b(?!c)': ['ab', 'bc', 'cb', 'abcbd'], '^(?!.*(?<=a)b)': ['aab', 'ba', ''],
    };
    for (const [source, texts] of Object.entries(cases)) {
      for (const value of texts) expect(compileSafePattern(source)!.test(value), `${source} on ${value}`).to.equal(new RegExp(source, 'u').test(value));
    }
    for (const source of ['^(.{1,5000})+(?:ab){3000}$', '(?:a{40}){100}', '(?=(?:ab){2000})']) expect(compileSafePattern(source), source).to.equal(null);
  });

  it('read modifier groups as the engine does', () => {
    for (const source of ['(?i:a[b]\\w)c', '(?i:\\b\u017f)', '(?s:.)b', '(?m:^a$)', '(?i:a(?-i:b))', '(?im-s:^B.)']) {
      let native: RegExp;
      try { native = new RegExp(source, 'u'); } catch {
        expect(compileSafePattern(source)).to.equal(null);
        continue;
      }
      for (const value of ['ABxc', 'abxC', '\nb', 'x\na\nx', 'Ab', 'AB', 'a\u017f', ' \u017f', 'x\nb1', 'b\n']) {
        expect(compileSafePattern(source)!.test(value), `${source} on ${JSON.stringify(value)}`).to.equal(native.test(value));
      }
    }
  });

  it('spend time in proportion to the text on any generated pattern', async () => {
    // Parts that split the same run of characters in many ways, next to what the native engine was once needed for.
    const part = fc.constantFrom('a?', 'a*', 'a+', 'a{0,8}', 'a{1,60}', '(?:a|aa)', '(?:a|aa)?', '(a{0,3}){2}', '(a*)*', '(?=a+)', '(?=a+(?=a+(?=a+(?=a+!))))', '(?!a*a*!)', '(?<=a*a*)', '(?<!a+a+a+-)');
    const force = fc.constantFrom('', '(?=)', '(?<!-)', 'a{49}', 'a{2049}');
    const hard = fc.tuple(force, fc.array(fc.tuple(part, fc.integer({ min: 1, max: 9 })), { minLength: 1, maxLength: 5 }), fc.constantFrom('!', '$!', '(?=!)', '(?<=a+!)'))
      .map(([start, parts, end]) => start + parts.map(([source, count]) => source.repeat(count)).join('') + end);
    let compiled = 0;
    const cost = (pattern: { test(text: string): boolean }, value: string): number => {
      let best = Number.POSITIVE_INFINITY;
      for (let attempt = 0; attempt < 3 && best > 50; attempt += 1) {
        const start = performance.now();
        expect(pattern.test(value)).to.equal(false);
        best = Math.min(best, performance.now() - start);
      }
      return best;
    };
    await fc.assert(fc.property(hard, (source) => {
      const safe = compileSafePattern(source);
      if (!safe) return;
      compiled += 1;
      // Each length is only tried when the one before was cheap, so a failure is reported and does not hang.
      for (const length of [12, 24, 36, 200]) expect(cost(safe, 'a'.repeat(length)), `${source} on ${length} characters`).to.be.lessThan(400);
    }), propertyRuns(300));
    expect(compiled).to.be.greaterThan(100);
  }).timeout(60_000);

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
