import { expect } from '@open-wc/testing';
import { formatFilterDisplayValue } from './filter-bar-value.js';
import type { LyraFilterBarFilterDefinition, LyraFilterBarFieldValue } from './filter-bar-types.js';

describe('filter bar display values', () => {
  it('formats what a definition can describe and shows the stored text otherwise', () => {
    const cases: [Record<string, unknown>, LyraFilterBarFieldValue, string][] = [
      [{ type: 'chip' }, undefined, ''],
      [{ type: 'chip' }, true, 'true'],
      [{ type: 'chip', formatValue: () => 'On' }, true, 'On'],
      [{ type: 'select' }, 'a', 'a'],
      [{ type: 'select', options: [{ value: 'a', label: 'Alpha' }] }, 'a', 'Alpha'],
      [{ type: 'select', options: [{ value: 'a', label: 'Alpha' }] }, ['a', 'b'], 'Alpha and b'],
      [{ type: 'date' }, '2026-02-30', '2026-02-30'],
      [{ type: 'date' }, '2026-02-03', 'Feb 3, 2026'],
      [{ type: 'date-range' }, '2026-02-03', '2026-02-03'],
    ];
    for (const [definition, value, expected] of cases) {
      const def = { filterId: 'f', label: 'F', ...definition } as unknown as LyraFilterBarFilterDefinition;
      expect(formatFilterDisplayValue(def, value, 'en'), JSON.stringify([definition, value])).to.equal(expected);
    }
  });
});
