import { expect } from '@open-wc/testing';
import { DAY_MS } from '../../../internal/calendar-event-time.js';
import { normalizeDependencies, normalizeTasks, resourceRows } from './gantt-model.js';
import { buildGanttChangeProposal, resolveGanttCellBarMove, resolveGanttGridKey, stepGanttGrabbedPlacement } from './gantt-interaction.js';
import { formatGanttCellText, formatGanttDependencyText } from './gantt-render.js';
import { durationText, ganttTimeline, rangeText, rebasePlacement, wallText } from './gantt-timeline.js';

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

describe('gantt geometry and keyboard edges', () => {
  const HOUR = 3_600_000;
  const localize = (key: string): string => key;
  const model = normalizeTasks([
    { id: 'p', title: 'P' },
    { id: 'a', title: 'A', parent: 'p', start: '2026-03-02', end: '2026-03-04' },
    { id: 'u', title: 'U' },
  ], utc);
  const node = model.nodes.get('a')!;
  const base = { start: node.start!, end: node.end!, progress: 0 };

  it('rebases a resize without crossing the minimum span', () => {
    const from = { start: 0, end: 4 * DAY_MS, progress: 0 };
    const shrunk = { start: 0, end: 2 * DAY_MS, progress: 0.5, resourceId: 'r' };
    expect(rebasePlacement({ ...from, start: 3 * DAY_MS }, from, shrunk, DAY_MS).start).to.equal(DAY_MS);
    expect(rebasePlacement({ ...from, end: DAY_MS }, from, { ...shrunk, start: DAY_MS }, DAY_MS).end).to.equal(2 * DAY_MS);
    const kept = rebasePlacement({ ...from, progress: 1, resourceId: 'x' }, from, shrunk, DAY_MS);
    expect([kept.progress, kept.resourceId]).to.deep.equal([1, 'x']);
  });

  it('formats unreadable walls and durations as empty text', () => {
    const invalid = Number.POSITIVE_INFINITY;
    expect(wallText('en', invalid, true)).to.equal('');
    expect(rangeText('en', invalid, 0, false)).to.equal('');
    expect(rangeText('en', 0, invalid, false)).to.equal(wallText('en', 0, false));
    expect(rangeText('en', DAY_MS, 0, false)).to.equal(rangeText('en', 0, DAY_MS, false));
    expect(durationText('en', model.nodes.get('u')!, base)).to.equal('');
    const lone = normalizeTasks([{ id: 'z', title: 'Z', start: 0, end: HOUR }], utc);
    expect(durationText('en', lone.nodes.get('z')!, { start: 0, end: HOUR, progress: 0 })).to.contain('1');
  });

  it('keeps the shown span valid for extreme bounds', () => {
    const empty = normalizeTasks([], utc);
    for (const [from, to, now] of [['', '', Number.NaN], ['+275760-09-12', '', undefined], ['', '-271821-04-21', 0]] as const) {
      const shown = ganttTimeline(empty, 'year', 0, from, to, now, utc);
      expect(shown.end).to.be.greaterThan(shown.origin);
    }
  });

  it('answers grid and grabbed keys at their boundaries', () => {
    const rows = resourceRows(normalizeTasks([{ id: 't', title: 'T', start: 0, end: DAY_MS, resourceId: 'r' }], utc), [{ id: 'r' }], 'None');
    const stepped = stepGanttGrabbedPlacement({ key: 'ArrowDown', shiftKey: false, isRtl: false, scale: 'day', firstDay: 0,
      view: 'resources', node, placement: { ...base, resourceId: 'gone' }, resourceRows: rows });
    expect(stepped.handled && stepped.announce).to.equal('none');
    expect(resolveGanttCellBarMove([], 0, 'ArrowLeft', false, () => base)).to.equal(undefined);
    const grid = { ctrlKey: false, repeated: false, isRtl: false, view: 'tasks' as const, editable: true, isTableHidden: false,
      row: 1, col: 0, firstCol: 0, lastCol: 3, rowCount: 3, pageRows: 2, taskRowIndexById: new Map([['p', 0]]) };
    const taskRow = { node, expanded: undefined, level: 1, setSize: 1, posInSet: 1 };
    expect(resolveGanttGridKey({ ...grid, key: 'ArrowLeft', taskRow })).to.deep.equal({ type: 'move', row: 0, col: 0 });
    expect(resolveGanttGridKey({ ...grid, key: 'ArrowLeft', taskRow, taskRowIndexById: new Map() })).to.deep.equal({ type: 'move', row: 1, col: 0 });
    for (const key of ['*', 'F2']) expect(resolveGanttGridKey({ ...grid, key, taskRow: undefined }).type).to.equal('noop-prevent');
    expect(resolveGanttGridKey({ ...grid, key: 'F2', taskRow }).type).to.equal('noop-prevent');
  });

  it('describes a reassignment to the unassigned row and hides dependencies on request', () => {
    const assigned = normalizeTasks([{ id: 't', title: 'T', start: 0, end: DAY_MS, resourceId: 'r' }], utc).nodes.get('t')!;
    const proposal = buildGanttChangeProposal({ kind: 'move', node: assigned, next: { start: 0, end: DAY_MS, progress: 0 },
      locale: 'en', localize, instant: (wall) => new Date(wall), resourceNames: new Map() });
    expect(proposal.message).to.contain('gantt');
    expect(formatGanttDependencyText('en', localize, model, new Map(), 'a', true, () => base)).to.equal('');
    expect(formatGanttCellText('en', localize, node, 'title', base, new Map())).to.equal('A');
    const linked = normalizeTasks([{ id: 'x', title: 'X' }, { id: 'y', title: 'Y' }, { id: 'z', title: 'Z' }], utc);
    const edges = normalizeDependencies([{ from: 'x', to: 'y' }, { from: 'z', to: 'y' }], linked);
    const byTask = new Map([['y', [...edges]]]);
    const text = (locale: string): string => formatGanttDependencyText(locale, localize, linked, byTask, 'y', false, () => base);
    expect(text('en')).to.contain('; ');
    expect(text('ar')).to.contain('ganttDependsOn');
    expect(text('fa')).to.contain('ganttDependsOn');
    for (let index = 0; index < 70; index += 1) text(`en-x-l${index}`);
    expect(text('en')).to.contain('; ');
  });
});
