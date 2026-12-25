import assert from 'node:assert/strict';

const rangeKey = (range) => `${range.startOffset}:${range.endOffset}`;

/** Counts of one capture over the segments between `offsets`; V8 lists outer ranges before inner ones. */
function paint(ranges, index, length) {
  const counts = new Array(length).fill(0);
  for (const range of ranges) counts.fill(range.count, index.get(range.startOffset), index.get(range.endOffset));
  return counts;
}

function mergeFunction(captures, text) {
  const [first] = captures;
  const root = { ...first.ranges[0], count: captures.reduce((sum, { ranges }) => sum + ranges[0].count, 0) };
  const merged = { functionName: captures.find((capture) => capture.functionName)?.functionName ?? '', isBlockCoverage: captures.some((capture) => capture.isBlockCoverage), ranges: [root] };
  if (root.count === 0) return merged;
  const observed = new Map(captures.flatMap(({ ranges }) => ranges.slice(1)).map((range) => [rangeKey(range), range]));
  const offsets = [...new Set([root, ...observed.values()].flatMap((range) => [range.startOffset, range.endOffset]))].sort((a, b) => a - b);
  const index = new Map(offsets.map((offset, at) => [offset, at]));
  const total = new Array(offsets.length - 1).fill(0);
  for (const { ranges } of captures) {
    for (const [at, count] of paint(ranges, index, total.length).entries()) total[at] += count;
  }
  // Blocks some capture entered keep their observed extent.
  for (const range of observed.values()) {
    const count = Math.max(0, ...total.slice(index.get(range.startOffset), index.get(range.endOffset)));
    if (count > 0) merged.ranges.push({ startOffset: range.startOffset, endOffset: range.endOffset, count });
  }
  merged.ranges.sort((a, b) => a.startOffset - b.startOffset || b.endOffset - a.endOffset);
  // What no capture entered is the intersection of their unexecuted blocks. An intersection that no
  // capture reported and that holds only punctuation is where two blocks touch, not a block.
  for (let start = 0; start < total.length; start += 1) {
    if (total[start] !== 0) continue;
    let end = start;
    while (total[end] === 0) end += 1;
    const range = { startOffset: offsets[start], endOffset: offsets[end], count: 0 };
    if (observed.has(rangeKey(range)) || /[^\s{}();,]/u.test(text.slice(range.startOffset, range.endOffset))) merged.ranges.push(range);
    start = end;
  }
  return merged;
}

/**
 * Merges native V8 captures of one script text, taken in any number of Node processes and Chromium
 * pages, before they are converted to Istanbul ranges. V8 reports only the blocks whose count differs
 * from their surroundings, so converted reports cannot be added up: a block that one process skipped
 * and another entered would stay uncovered. Over the raw offsets the union is exact.
 * @param {Array<Array<{ functionName: string, isBlockCoverage: boolean, ranges: Array<{ startOffset: number, endOffset: number, count: number }> }>>} captures
 */
export function mergeV8Captures(captures, text) {
  const functions = new Map();
  for (const capture of captures) {
    const [module] = capture;
    assert.ok(module && module.ranges[0].startOffset === 0 && module.ranges[0].endOffset === text.length,
      'A captured script differs from the measured build');
    for (const block of capture) {
      // V8 infers the name of an anonymous function only sometimes; only class initializers share a range.
      const key = `${rangeKey(block.ranges[0])}:${/^<.+>$/u.exec(block.functionName)?.[0] ?? ''}`;
      const known = functions.get(key);
      if (known) known.push(block);
      else functions.set(key, [block]);
    }
  }
  return [...functions.values()]
    .map((blocks) => mergeFunction(blocks, text))
    .sort((a, b) => a.ranges[0].startOffset - b.ranges[0].startOffset || b.ranges[0].endOffset - a.ranges[0].endOffset);
}

/**
 * Maps offsets of a script as the test server served it back to the build it was read from. The
 * server rewrites import specifiers and nothing else; any other difference is an error.
 */
export function servedOffsets(built, served) {
  const shifts = [];
  let at = 0;
  let from = 0;
  while (at < built.length || from < served.length) {
    if (at < built.length && built[at] === served[from]) { at += 1; from += 1; continue; }
    const line = built.lastIndexOf('\n', at - 1) + 1;
    const quote = /(?:\bfrom\s*|\bimport\s*\(?\s*)(['"])[^'"]*$/u.exec(built.slice(line, at))?.[1];
    assert.ok(quote, `The served script differs from the build outside an import specifier, at offset ${at}`);
    at = built.indexOf(quote, at);
    from = served.indexOf(quote, from);
    assert.ok(at >= 0 && from >= 0, 'An import specifier of the served script is not closed');
    shifts.push({ from, by: at - from });
  }
  return (offset) => offset + (shifts.findLast((shift) => shift.from <= offset)?.by ?? 0);
}
