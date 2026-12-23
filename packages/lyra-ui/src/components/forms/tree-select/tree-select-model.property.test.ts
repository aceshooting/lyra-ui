import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import {
  computeTreeSelectCheckStates,
  findFirstChildRowIndex,
  findNextRowIndex,
  findParentRowIndex,
  normalizeTreeSelectNodes,
  normalizeTreeSelectValues,
  projectVisibleRows,
  toggleTreeSelectNode,
  type LyraTreeSelectCascade,
  type LyraTreeSelectNode,
} from './tree-select-model.js';

function arbTreeNodes(maxDepth = 3): fc.Arbitrary<LyraTreeSelectNode[]> {
  let counter = 0;
  const nodeArb = (depth: number): fc.Arbitrary<LyraTreeSelectNode> =>
    fc
      .record({
        label: fc.string({ minLength: 1, maxLength: 16 }),
        disabled: fc.boolean(),
        selectable: fc.boolean(),
        children:
          depth < maxDepth
            ? fc.array(nodeArb(depth + 1), { maxLength: 3 })
            : fc.constant([] as LyraTreeSelectNode[]),
      })
      .map((entry) => {
        counter += 1;
        const id = `n-${counter}`;
        return {
          id,
          label: entry.label,
          ...(entry.disabled ? { disabled: true } : {}),
          ...(!entry.selectable ? { selectable: false } : {}),
          ...(entry.children.length > 0 ? { children: entry.children } : {}),
        };
      });
  return fc.array(nodeArb(0), { minLength: 0, maxLength: 4 });
}

describe('tree-select-model properties', () => {
  it('normalizeTreeSelectNodes always produces unique frozen ids and bounded depth', () => {
    fc.assert(
      fc.property(arbTreeNodes(3), (rawNodes) => {
        const index = normalizeTreeSelectNodes(rawNodes);
        const ids = new Set<string>();
        for (const node of index.byId.values()) {
          expect(ids.has(node.id)).to.equal(false);
          ids.add(node.id);
          expect(Object.isFrozen(node)).to.equal(true);
          expect(Object.isFrozen(node.snapshot)).to.equal(true);
          expect(node.depth).to.equal(node.ancestorIds.length);
        }
      }),
      propertyRuns(),
    );
  });

  it('normalizeTreeSelectValues deduplicates, filters non-strings, and freezes output', () => {
    fc.assert(
      fc.property(
        fc.array(fc.oneof(fc.string(), fc.integer(), fc.constant(null), fc.constant(undefined)), {
          maxLength: 30,
        }),
        (raw) => {
          const normalized = normalizeTreeSelectValues(raw);
          expect(Object.isFrozen(normalized)).to.equal(true);
          expect(new Set(normalized).size).to.equal(normalized.length);
          for (const entry of normalized) {
            expect(typeof entry).to.equal('string');
            expect(entry.length).to.be.greaterThan(0);
          }
        },
      ),
      propertyRuns(),
    );
  });

  it('projectVisibleRows preserves every ancestor of every visible row and emits valid ARIA positions', () => {
    fc.assert(
      fc.property(
        arbTreeNodes(3),
        fc.string({ maxLength: 6 }),
        (rawNodes, query) => {
          const index = normalizeTreeSelectNodes(rawNodes);
          const allExpanded = new Set(index.byId.keys());
          const { rows } = projectVisibleRows(
            index,
            allExpanded,
            query,
            'en',
            new Set(),
            new Set(),
          );
          const visibleIds = new Set(rows.map((r) => r.node.id));
          for (const row of rows) {
            expect(row.level).to.equal(row.node.depth + 1);
            expect(row.posInSet).to.be.at.least(1);
            expect(row.posInSet).to.be.at.most(row.setSize);
            for (const ancestorId of row.node.ancestorIds) {
              expect(visibleIds.has(ancestorId)).to.equal(true);
            }
          }
        },
      ),
      propertyRuns(),
    );
  });

  it('toggleTreeSelectNode never selects disabled or leaf-only branch nodes and computes valid check states', () => {
    fc.assert(
      fc.property(
        arbTreeNodes(2),
        fc.boolean(),
        fc.constantFrom<LyraTreeSelectCascade>('none', 'down', 'both'),
        fc.boolean(),
        (rawNodes, multiple, cascade, leafOnly) => {
          const index = normalizeTreeSelectNodes(rawNodes);
          let current: readonly string[] = [];
          for (const node of index.byId.values()) {
            const res = toggleTreeSelectNode(index, node.id, current, {
              multiple,
              cascade,
              leafOnly,
            });
            if (node.disabled || !node.selectable || (leafOnly && node.isBranch)) {
              expect(res.changed).to.equal(false);
            }
            if (!multiple) {
              expect(res.values.length).to.be.at.most(1);
            }
            current = res.values;
            const states = computeTreeSelectCheckStates(index, current, cascade, multiple);
            expect(states.size).to.equal(index.byId.size);
          }
        },
      ),
      propertyRuns(),
    );
  });

  it('row navigation helpers handle empty lists, unset indices, and boundary clamping', () => {
    expect(findNextRowIndex([], -1, 1)).to.equal(-1);
    expect(findParentRowIndex([], 0)).to.equal(-1);
    expect(findFirstChildRowIndex([], 0)).to.equal(-1);

    const index = normalizeTreeSelectNodes([
      { id: 'a', label: 'A', children: [{ id: 'a1', label: 'A1' }] },
      { id: 'b', label: 'B' },
    ]);
    const { rows } = projectVisibleRows(index, new Set(['a']), '', 'en', new Set(), new Set());
    expect(findNextRowIndex(rows, -1, 1)).to.equal(0);
    expect(findNextRowIndex(rows, -1, -1)).to.equal(2);
    expect(findNextRowIndex(rows, 0, -1)).to.equal(0);
    expect(findNextRowIndex(rows, 2, 1)).to.equal(2);
    expect(findFirstChildRowIndex(rows, 0)).to.equal(1);
    expect(findFirstChildRowIndex(rows, 2)).to.equal(-1);
    expect(findParentRowIndex(rows, 1)).to.equal(0);
    expect(findParentRowIndex(rows, 0)).to.equal(-1);

    // Same-length replacement under cascade="both": parent alone -> partial child replaces parent
    const pairIndex = normalizeTreeSelectNodes([
      {
        id: 'p',
        label: 'Parent',
        children: [
          { id: 'c1', label: 'Child 1' },
          { id: 'c2', label: 'Child 2' },
        ],
      },
    ]);
    const replaced = toggleTreeSelectNode(pairIndex, 'c1', ['p'], {
      multiple: true,
      cascade: 'both',
      leafOnly: false,
    });
    expect(replaced.changed).to.equal(true);
    expect(replaced.values).to.deep.equal(['c1']);
  });
});

describe('tree-select selection edges', () => {
  const index = normalizeTreeSelectNodes([
    { id: 'root', label: 'Root', children: [
      { id: 'off', label: 'Off', disabled: true, children: [{ id: 'x', label: 'X' }, { id: 'y', label: 'Y' }] },
      { id: 'a', label: 'A' }, { id: 'b', label: 'B' }, { id: 'b2', label: 'B again', value: 'b' },
    ] },
  ]);
  const toggle = (id: string, values: readonly string[], cascade: LyraTreeSelectCascade) =>
    toggleTreeSelectNode(index, id, values, { multiple: true, cascade, leafOnly: false });

  it('toggles only the node itself without a cascade', () => {
    expect(toggle('a', ['b'], 'none').values).to.deep.equal(['b', 'a']);
    expect(toggle('a', ['b', 'a'], 'none').values).to.deep.equal(['b']);
  });

  it('completes a parent from its enabled children and shows a parent of disabled children as mixed', () => {
    expect([...toggle('b', ['a'], 'both').values].sort()).to.deep.equal(['a', 'b', 'root']);
    expect(toggle('x', ['a'], 'both').changed).to.equal(false);
    const states = computeTreeSelectCheckStates(index, ['x'], 'both', true);
    expect([states.get('off'), states.get('root')]).to.deep.equal(['mixed', 'mixed']);
    expect(computeTreeSelectCheckStates(index, ['off'], 'both', true).get('off')).to.equal('true');
    expect(computeTreeSelectCheckStates(index, [], 'both', true).get('off')).to.equal('false');
  });

  it('shares one value between two options', () => {
    expect(index.byValue.get('b')!.map((node) => node.id)).to.deep.equal(['b', 'b2']);
    expect(index.primaryByValue.get('b')!.id).to.equal('b');
  });

  it('treats values that are not an array as an empty selection', () => {
    expect([...normalizeTreeSelectValues(null as never)]).to.deep.equal([]);
  });
});
