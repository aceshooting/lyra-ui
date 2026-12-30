import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import '../../lr-condition-builder.js';
import type { ConditionBuilderValue, LyraConditionBuilder } from '../../lr-condition-builder.js';

const ids = fc.array(fc.constantFrom('', 'a', 'b', 'c', 'd'), { maxLength: 7 });

function rows(ids: string[], field: string) {
  return ids.map((id, value) => ({ id, field, operator: 'eq' as const, value }));
}

it('retains the same rows regardless of the order of the value, depth and row limit bindings', async () => {
  // Reading the model before connection isolates one set of bindings, before its first update.
  await fc.assert(fc.property(
    ids, ids, ids, ids, fc.integer({ min: 0, max: 2 }), fc.integer({ min: 0, max: 6 }), fc.boolean(),
    (root, first, inner, last, depth, limit, depthFirst) => {
      const value: ConditionBuilderValue = {
        combinator: 'and',
        conditions: rows(root, 'root'),
        groups: [
          {
            id: 'group', combinator: 'or', conditions: rows(first, 'first'),
            groups: [{ id: 'nested', combinator: 'and', conditions: rows(inner, 'inner') }],
          },
          { id: 'sibling', combinator: 'or', conditions: rows(last, 'last') },
        ],
      };
      const bound = document.createElement('lr-condition-builder') as LyraConditionBuilder;
      bound.maxDepth = 2;
      bound.value = value;
      if (depthFirst) bound.maxDepth = depth;
      bound.maxConditions = limit;
      if (!depthFirst) bound.maxDepth = depth;

      const direct = document.createElement('lr-condition-builder') as LyraConditionBuilder;
      direct.maxDepth = depth;
      direct.maxConditions = limit;
      direct.value = value;
      expect(bound.value).to.deep.equal(direct.value);
    },
  ), propertyRuns());
});
