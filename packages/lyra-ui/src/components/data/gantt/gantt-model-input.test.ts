import { expect } from '@open-wc/testing';
import { DAY_MS } from '../../../internal/calendar-event-time.js';
import { normalizeDependencies, normalizeTasks, resourceRows } from './gantt-model.js';

const utc = (): number => 0;

describe('gantt model input edges', () => {
  it('names an untitled task with empty text and keeps a timed end for an all-day start', () => {
    const { nodes } = normalizeTasks([
      { id: 'untitled', start: '2026-03-02', end: new Date('2026-03-04T12:00:00Z') },
      { id: 'number-title', title: 7, start: '2026-03-02', end: 'not a date' },
    ], utc);
    expect([nodes.get('untitled')!.title, nodes.get('untitled')!.milestone]).to.deep.equal(['', false]);
    expect(nodes.get('untitled')!.end! - nodes.get('untitled')!.start!).to.be.at.least(2 * DAY_MS);
    expect([nodes.get('number-title')!.title, nodes.get('number-title')!.milestone]).to.deep.equal(['', true]);
  });

  it('roots a cycle at its earliest member even when the walk enters it later', () => {
    const { roots } = normalizeTasks([
      { id: 'a', title: 'A', parent: 'c' }, { id: 'b', title: 'B', parent: 'a' }, { id: 'c', title: 'C', parent: 'b' },
    ], utc);
    expect(roots).to.deep.equal(['a']);
  });

  it('keeps a readable first resource per id, named by its id when it has no name', () => {
    const model = normalizeTasks([{ id: 't', title: 'T', start: 0, end: DAY_MS, resourceId: 'r' }], utc);
    const rows = resourceRows(model, [null, 'r', [], {}, { id: 'r', color: 'red' }, { id: 'r', name: 'Duplicate' }], 'Unassigned');
    expect(rows.map((row) => [row.name, row.color, row.tasks.length])).to.deep.equal([['r', 'red', 1]]);
  });

  it('stops at the dependency ceiling', () => {
    const model = normalizeTasks([{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }], utc);
    const edges = normalizeDependencies(Array.from({ length: 20_005 }, () => ({ from: 'a', to: 'b' })), model);
    expect(edges).to.have.length(20_000);
  });
});
