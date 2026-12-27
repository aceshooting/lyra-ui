import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as fc from 'fast-check';
import { propertyRuns } from '../test/property-options.js';
import { nearestName } from './diagnostic-hints.js';

/** Levenshtein distance computed over the whole table. */
function fullDistance(left: string, right: string): number {
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let row = 1; row <= left.length; row++) {
    const current = [row];
    for (let column = 1; column <= right.length; column++) {
      current.push(Math.min(previous[column]! + 1, current[column - 1]! + 1, previous[column - 1]! + (left[row - 1] === right[column - 1] ? 0 : 1)));
    }
    previous = current;
  }
  return previous[right.length]!;
}

const letter = fc.constantFrom('a', 'b', 'c');
const word = fc.array(letter, { minLength: 1, maxLength: 12 }).map(letters => letters.join(''));
const edits = fc.array(fc.record({ at: fc.nat({ max: 12 }), remove: fc.boolean(), insert: fc.constantFrom('', 'a', 'b', 'c') }), { maxLength: 4 });

test('nearestName finds the first declared name with the fewest edits, up to two', async () => {
  await fc.assert(fc.property(word, fc.array(edits, { maxLength: 5 }), fc.array(word, { maxLength: 3 }), (input, changes, unrelated) => {
    const edited = changes.map(list => list.reduce((text, { at, remove, insert }) => text.slice(0, at) + insert + text.slice(at + (remove ? 1 : 0)), input));
    const declared = [...unrelated, ...edited];
    let expected: string | undefined;
    let best = 3;
    for (const name of declared) {
      const measured = name === input ? best : fullDistance(input, name);
      if (measured < best) { best = measured; expected = name; }
    }
    assert.equal(nearestName(input, declared), expected);
  }), propertyRuns());
});
