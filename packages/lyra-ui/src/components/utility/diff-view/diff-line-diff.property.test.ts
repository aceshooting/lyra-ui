import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import { computeInlineWordDiff, computeLineDiff, computeLineDiffBounded } from './diff-line-diff.js';

/** Reference O(N*M) DP oracle for exact LCS length on small sequences. */
function referenceLcsLength(a: readonly string[], b: readonly string[]): number {
  const dp = new Uint32Array(b.length + 1);
  for (let i = 0; i < a.length; i += 1) {
    let prev = 0;
    for (let j = 1; j <= b.length; j += 1) {
      const saved = dp[j]!;
      dp[j] = a[i] === b[j - 1] ? prev + 1 : Math.max(dp[j]!, dp[j - 1]!);
      prev = saved;
    }
  }
  return dp[b.length]!;
}

const lineArb = fc.constantFrom('a', 'b', 'c', 'd', 'e', 'f', '', 'line-1');

describe('computeLineDiff properties', () => {
  it('reconstructs both inputs and matches the exact LCS edit distance', () => {
    fc.assert(
      fc.property(
        fc.array(lineArb, { maxLength: 32 }),
        fc.array(lineArb, { maxLength: 32 }),
        (oldLines, newLines) => {
          const ops = computeLineDiff(oldLines, newLines);
          const rebuiltOld = ops.filter((op) => op.type !== 'add').map((op) => op.text);
          const rebuiltNew = ops.filter((op) => op.type !== 'remove').map((op) => op.text);
          expect(rebuiltOld).to.deep.equal(oldLines);
          expect(rebuiltNew).to.deep.equal(newLines);
          const equalCount = ops.filter((op) => op.type === 'equal').length;
          expect(equalCount).to.equal(referenceLcsLength(oldLines, newLines));
        },
      ),
      propertyRuns(),
    );
  });

  it('reconstructs exact line text from computeInlineWordDiff segments', () => {
    const wordArb = fc.constantFrom('alpha', 'beta', 'gamma', 'delta', ' ', '(', ')', ',', '123');
    fc.assert(
      fc.property(
        fc.array(wordArb, { minLength: 1, maxLength: 16 }).map((parts) => parts.join('')),
        fc.array(wordArb, { minLength: 1, maxLength: 16 }).map((parts) => parts.join('')),
        (oldLine, newLine) => {
          const result = computeInlineWordDiff(oldLine, newLine);
          if (result === null) return;
          expect(result.oldSegments.map((s) => s.text).join('')).to.equal(oldLine);
          expect(result.newSegments.map((s) => s.text).join('')).to.equal(newLine);
        },
      ),
      propertyRuns(),
    );
  });

  it('diffs 10,000-line scattered changes cleanly under the bounded comparison budget', () => {
    const oldLines = Array.from({ length: 10_000 }, (_, i) => `fn h_${i}(r) { return run(r, ${i % 32}); }`);
    const newLines = oldLines.slice();
    for (let i = 100; i < 9_900; i += 200) {
      newLines[i] = `fn h_${i}(r) { return processPayloadV2(r, ${i}); }`;
    }
    const ops = computeLineDiffBounded(oldLines, newLines, 4_000_000);
    expect(ops !== null).to.equal(true);
    expect(ops!.filter((op) => op.type !== 'add').map((op) => op.text)).to.deep.equal(oldLines);
    expect(ops!.filter((op) => op.type !== 'remove').map((op) => op.text)).to.deep.equal(newLines);
  });
});
