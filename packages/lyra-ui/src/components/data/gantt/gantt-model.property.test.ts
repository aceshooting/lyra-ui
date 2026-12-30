import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { countCalls } from '../../../../test/scale-budgets.js';
import { propertyRuns } from '../../../../test/property-options.js';
import { DAY_MS } from '../../../internal/calendar-event-time.js';
import {
  GANTT_MAX_DEPTH,
  dependencyConflict,
  flattenRows,
  normalizeDependencies,
  normalizeTasks,
  resourceRows,
  type GanttDependencyType,
  type GanttModel,
} from './gantt-model.js';

const utc = () => 0;
const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const task = fc.record({
  id: fc.constantFrom(...ids),
  title: fc.string({ maxLength: 4 }),
  parent: fc.option(fc.constantFrom(...ids, 'missing'), { nil: undefined }),
  start: fc.option(fc.integer({ min: 0, max: 100 }).map(day => day * DAY_MS), { nil: undefined }),
  length: fc.integer({ min: -2, max: 20 }),
  progress: fc.option(fc.double({ min: -1, max: 2, noNaN: false }), { nil: undefined }),
}).map(({ length, start, ...rest }) => ({ ...rest, start, end: start === undefined ? undefined : start + length * DAY_MS }));
const tasks = fc.array(task, { maxLength: 16 });

function descendants(model: GanttModel, id: string): string[] {
  const node = model.nodes.get(id)!;
  return node.children.flatMap(child => [child, ...descendants(model, child)]);
}

describe('gantt model properties', () => {
  it('keeps the first record per id and builds an acyclic tree of every kept task', async () => {
    await fc.assert(fc.property(tasks, (values) => {
      const model = normalizeTasks(values, utc);
      expect(model.nodes.size).to.equal(new Set(values.map(value => value.id)).size);
      for (const node of model.nodes.values()) {
        expect(node.source).to.equal(values.find(value => value.id === node.id));
        // Following parents always reaches a root.
        const seen = new Set<string>();
        let current: string | undefined = node.id;
        while (current !== undefined) {
          expect(seen.has(current)).to.equal(false);
          seen.add(current);
          current = model.nodes.get(current)!.parent;
        }
        expect(node.depth).to.equal(seen.size - 1);
      }
      const reachable = model.roots.flatMap(root => [root, ...descendants(model, root)]);
      expect(reachable.length).to.equal(model.nodes.size);
    }), propertyRuns());
  });

  it('spans a summary without its own dates over its scheduled children', async () => {
    await fc.assert(fc.property(tasks, (values) => {
      const model = normalizeTasks(values.map(value => (value.parent === undefined ? value : value)), utc);
      for (const node of model.nodes.values()) {
        if (!node.children.length) continue;
        const record = values.find(value => value.id === node.id)!;
        if (record.start !== undefined && record.end! > record.start) continue;
        for (const id of node.children) {
          const child = model.nodes.get(id)!;
          if (child.start === undefined) continue;
          expect(node.start! <= child.start && node.end! >= child.end!).to.equal(true);
        }
      }
    }), propertyRuns());
  });

  it('keeps every progress in [0, 1]', async () => {
    await fc.assert(fc.property(tasks, (values) => {
      for (const node of normalizeTasks(values, utc).nodes.values()) {
        expect(node.progress >= 0 && node.progress <= 1, String(node.progress)).to.equal(true);
      }
    }), propertyRuns());
  });

  it('flattens to exactly the tasks whose ancestors are all expanded', async () => {
    await fc.assert(fc.property(tasks, fc.subarray(ids), (values, collapsedIds) => {
      const model = normalizeTasks(values, utc);
      const collapsed = new Set(collapsedIds);
      const rows = flattenRows(model, collapsed);
      const visible = [...model.nodes.values()].filter((node) => {
        for (let parent = node.parent; parent !== undefined; parent = model.nodes.get(parent)!.parent) if (collapsed.has(parent)) return false;
        return true;
      });
      expect(rows.map(row => row.node.id).sort()).to.deep.equal(visible.map(node => node.id).sort());
      rows.forEach((row) => {
        expect(row.level).to.equal(row.node.depth + 1);
        expect(row.posInSet >= 1 && row.posInSet <= row.setSize).to.equal(true);
        expect(row.expanded).to.equal(row.node.children.length ? !collapsed.has(row.node.id) : undefined);
      });
    }), propertyRuns());
  });

  it('flags conflicts exactly per dependency type', async () => {
    const span = fc.tuple(fc.integer({ min: 0, max: 50 }), fc.integer({ min: 0, max: 20 })).map(([start, length]) => ({ start, end: start + length }));
    const type = fc.constantFrom<GanttDependencyType>('finish-to-start', 'start-to-start', 'finish-to-finish', 'start-to-finish');
    await fc.assert(fc.property(type, span, span, (kind, from, to) => {
      const [fromEdge, toEdge] = kind.split('-to-') as ['finish' | 'start', 'finish' | 'start'];
      const required = fromEdge === 'finish' ? from.end : from.start;
      const actual = toEdge === 'start' ? to.start : to.end;
      expect(dependencyConflict(kind, from, to)).to.equal(actual < required);
    }), propertyRuns());
  });
});

describe('gantt model examples', () => {
  it('omits duplicates, hostile records and invalid dependencies without throwing', () => {
    const hostile = Object.create({ id: 'inherited', title: 'Proto' });
    const getter = { get id() { throw new Error('read'); }, title: 'Getter' };
    const model = normalizeTasks([
      { id: 'a', title: 'First', start: '2026-03-02', end: '2026-03-05' },
      { id: 'a', title: 'Duplicate' },
      hostile, getter, null, 7, [],
      { id: 'b', title: 'Unscheduled', start: 'not a date' },
      { id: 'c', title: 'Milestone', start: '2026-03-05' },
    ], utc);
    expect([...model.nodes.keys()]).to.deep.equal(['a', 'b', 'c']);
    expect(model.nodes.get('a')!.title).to.equal('First');
    expect(model.nodes.get('b')!.start).to.equal(undefined);
    expect(model.nodes.get('c')!.milestone).to.equal(true);
    expect(model.nodes.get('a')!.allDay).to.equal(true);
    const edges = normalizeDependencies([
      { from: 'a', to: 'c' }, { from: 'a', to: 'a' }, { from: 'a', to: 'zz' }, { from: 'c', to: 'a', type: 'start-to-start' }, { from: 'c', to: 'a', type: 'bogus' }, null,
    ], model);
    expect(edges.map(edge => `${edge.from}>${edge.to}:${edge.type}`)).to.deep.equal(['a>c:finish-to-start', 'c>a:start-to-start', 'c>a:finish-to-start']);
  });

  it('roots cycles at their earliest member and caps the depth', () => {
    const cyclic = normalizeTasks([{ id: 'a', title: 'A', parent: 'b' }, { id: 'b', title: 'B', parent: 'a' }], utc);
    expect(cyclic.roots).to.deep.equal(['a']);
    const chain = Array.from({ length: 40 }, (_, index) => ({ id: `t${index}`, title: `T${index}`, parent: index ? `t${index - 1}` : undefined }));
    const deep = normalizeTasks(chain, utc);
    expect(Math.max(...[...deep.nodes.values()].map(node => node.depth))).to.equal(GANTT_MAX_DEPTH - 1);
    expect(deep.reRooted).to.equal(40 - GANTT_MAX_DEPTH);
  });

  it('caps a leaf-first chain without repeatedly walking its ancestors', () => {
    const chain = Array.from({ length: 512 }, (_, index) => ({ id: String(index), parent: String(index - 1) })).reverse();
    const lookups = countCalls(Map.prototype, 'get');
    let model: GanttModel;
    try {
      model = normalizeTasks(chain, utc);
    } finally {
      lookups.restore();
    }
    expect(model.reRooted).to.equal(chain.length - GANTT_MAX_DEPTH);
    expect(model.nodes.get('511')!.parent).to.equal(String(GANTT_MAX_DEPTH - 2));
    expect(lookups.calls).to.be.lessThan(chain.length * 20);
  });

  it('weights summary progress by leaf duration and ignores milestones', () => {
    const model = normalizeTasks([
      { id: 'p', title: 'Parent' },
      { id: 'x', title: 'X', parent: 'p', start: 0, end: 3 * DAY_MS, progress: 1 },
      { id: 'y', title: 'Y', parent: 'p', start: 3 * DAY_MS, end: 4 * DAY_MS, progress: 0 },
      { id: 'm', title: 'M', parent: 'p', start: 4 * DAY_MS, milestone: true, progress: 0 },
    ], utc);
    const parent = model.nodes.get('p')!;
    expect(parent.progress).to.equal(0.75);
    expect([parent.start, parent.end]).to.deep.equal([0, 4 * DAY_MS]);
  });

  it('packs resource lanes and adds an unassigned row last', () => {
    const model = normalizeTasks([
      { id: 'a', title: 'A', start: 0, end: 2 * DAY_MS, resourceId: 'r' },
      { id: 'b', title: 'B', start: DAY_MS, end: 3 * DAY_MS, resourceId: 'r' },
      { id: 'c', title: 'C', start: 0, end: DAY_MS, resourceId: 'gone' },
    ], utc);
    const rows = resourceRows(model, [{ id: 'r', name: 'Robin' }], 'Unassigned');
    expect(rows.map(row => [row.name, row.lanes, row.tasks.length])).to.deep.equal([['Robin', 2, 2], ['Unassigned', 1, 1]]);
  });

  it('guards non-finite and out-of-Date-range timestamps and packs large resource lists without stack overflow', () => {
    const model = normalizeTasks([
      { id: 'huge', title: 'Huge', start: 1e20, end: 1e20 + DAY_MS },
      { id: 'neg', title: 'Neg', start: -1e20, end: -1e20 + DAY_MS },
      { id: 'badEnd', title: 'Bad end', start: 0, end: 1e20 },
      { id: 'reversed', title: 'Reversed', start: 5 * DAY_MS, end: 2 * DAY_MS },
    ], utc);
    expect(model.nodes.get('huge')!.start).to.equal(undefined);
    expect(model.nodes.get('neg')!.start).to.equal(undefined);
    expect(model.nodes.get('badEnd')!.milestone).to.equal(true);
    expect(model.nodes.get('badEnd')!.end).to.equal(0);
    expect(model.nodes.get('reversed')!.milestone).to.equal(true);
    expect(model.nodes.get('reversed')!.end).to.equal(5 * DAY_MS);

    const many = normalizeTasks(
      Array.from({ length: 1200 }, (_, index) => ({ id: `t${index}`, title: `T${index}`, start: index * DAY_MS, end: (index + 1) * DAY_MS, resourceId: 'r' })),
      utc,
    );
    const rows = resourceRows(many, [{ id: 'r', name: 'Robin' }], 'Unassigned');
    expect(rows[0]!.lanes).to.equal(1);
    expect(rows[0]!.tasks).to.have.length(1200);
  });
});
