import assert from 'node:assert/strict';
import { test } from 'node:test';
import { floorProblems, nextFloors, parseArgs, parseLcov, parseSummary, resolveMinimums } from './write-coverage-floors.mjs';

const current = { statements: 98, branches: 95, functions: 98, lines: 98 };
const measured = { statements: 99.75, branches: 96.97, functions: 99.9, lines: 99.8 };

test('fractional minima raise only the requested metrics', () => {
  const { next } = nextFloors({ current, measured, minimums: { statements: 99.6, lines: 99.6 } });
  assert.deepEqual(next, { statements: 99.6, branches: 95, functions: 98, lines: 99.6 });
});

test('the default margin and no-lowering policy still apply', () => {
  assert.deepEqual(nextFloors({ current, measured }).next, current);
  const raised = { ...current, statements: 99.7, lines: 99.7 };
  const { next, changes } = nextFloors({
    current: raised, measured, minimums: { statements: 99.6, lines: 99.6 },
  });
  assert.deepEqual(next, raised);
  assert.deepEqual(changes.filter((change) => change.direction === 'blocked').map((change) => change.metric), [
    'statements', 'lines',
  ]);
});

test('a later ordinary refresh keeps reviewed minima without a blocked lowering', () => {
  const stored = { ...current, statements: 99.6, lines: 99.6,
    minimums: { statements: 99.6, lines: 99.6 } };
  const minimums = resolveMinimums(stored);
  const { next, changes } = nextFloors({ current: stored, measured, minimums });
  assert.deepEqual(next, { statements: 99.6, branches: 95, functions: 98, lines: 99.6 });
  assert.deepEqual(changes, []);
  assert.deepEqual(resolveMinimums(current), {});
});

test('an explicit minimum override retains other reviewed values and cannot silently lower one', () => {
  const stored = { ...current, minimums: { statements: 99.6, lines: 99.6 } };
  assert.deepEqual(resolveMinimums(stored, { lines: 99.7 }), { statements: 99.6, lines: 99.7 });
  assert.throws(() => resolveMinimums(stored, { lines: 99.5 }), /--allow-lower/);
  assert.deepEqual(resolveMinimums(stored, { lines: 99.5 }, true), { statements: 99.6, lines: 99.5 });
});

test('requested minima must be finite percentages supported by the measurement', () => {
  for (const minimum of [-1, 100.1, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.throws(() => nextFloors({ current, measured, minimums: { lines: minimum } }), /minimum lines/);
  }
  assert.throws(() => nextFloors({
    current, measured, minimums: { statements: 99.76 },
  }), /minimum statements.*measured/);
});

test('CLI accepts explicit line and statement minima only', () => {
  assert.deepEqual(parseArgs(['--write-floors', '--minimum-lines', '99.6', '--minimum-statements', '99.6']).minimums, {
    lines: 99.6,
    statements: 99.6,
  });
  assert.throws(() => parseArgs(['--minimum-lines', 'not-a-number']), /--minimum-lines/);
  assert.throws(() => parseArgs(['--minimum-branches', '99.6']), /Unknown argument/);
});

test('unusable coverage totals are an error, never a vacuous pass', () => {
  assert.equal(parseLcov('LF:10\nLH:9\nFNF:0\nFNH:0\n').lines, 90);
  assert.throws(() => parseLcov('LF:abc\nLH:9\n'), /no whole number/);
  assert.throws(() => parseLcov('LF:\nLH:\n'), /no whole number/);
  assert.throws(() => parseLcov('LF:9\nLH:10\n'), /not usable/);
  assert.throws(() => parseLcov(''), /measures no lines/);
  const summary = (lines) => ({ total: { statements: { covered: 1, total: 1 }, branches: { covered: 0, total: 0 }, functions: { covered: 1, total: 1 }, lines } });
  assert.equal(parseSummary(summary({ covered: 1, total: 2 })).lines, 50);
  for (const lines of [{ covered: 'Unknown', total: 2 }, { total: 2 }, { covered: 3, total: 2 }, { covered: -1, total: 2 }]) {
    assert.throws(() => parseSummary(summary(lines)), /lines totals are not usable/);
  }
  assert.throws(() => parseSummary(summary({ covered: 0, total: 0 })), /measures no lines/);
});

test('the check and the refresh both refuse a value that is not a number', () => {
  const floors = { statements: 98, branches: 98, functions: 98, lines: 98 };
  assert.deepEqual(floorProblems(floors, { ...floors }), []);
  assert.match(floorProblems(floors, { ...floors, lines: NaN })[0], /^lines: .*not a number/);
  assert.match(floorProblems({ ...floors, branches: undefined }, floors)[0], /^branches: .*not a number/);
  assert.throws(() => nextFloors({ current: floors, measured: { ...floors, lines: NaN } }), /measured lines is not a number/);
});

test('a blank numeric argument is rejected instead of reading as zero', () => {
  for (const flag of ['--margin', '--minimum-lines', '--minimum-statements']) {
    for (const value of ['', ' ', undefined]) assert.throws(() => parseArgs([flag, value]), new RegExp(flag));
  }
  assert.equal(parseArgs(['--margin', '0']).margin, 0);
});
