import { expect } from '@open-wc/testing';
import { DAY_MS } from '../../../internal/calendar-event-time.js';
import { displayPlacement, normalizeDependencies, normalizeTasks, placedModel, resourceRows } from './gantt-model.js';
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

  it('keeps unscheduled tasks out of resource lanes during preview and pending edits', () => {
    const placement = { ...base, start: base.start + DAY_MS };
    for (const edited of [
      placedModel(model, new Map(), { node, placement }),
      placedModel(model, new Map([[node.id, placement]])),
    ]) {
      expect(edited.nodes.get('a')!.start).to.equal(placement.start);
      expect(edited.nodes.get('u')!.start).to.equal(undefined);
      expect(edited.nodes.get('u')!.end).to.equal(undefined);
    }
  });

  it('shows the same start and end date for a summary of one all-day milestone', () => {
    const summary = normalizeTasks([
      { id: 'parent', title: 'Release' },
      { id: 'day', title: 'Launch', parent: 'parent', start: '2026-03-10' },
    ], utc).nodes.get('parent')!;
    const placement = displayPlacement(summary, new Map());
    const cell = (field: 'start' | 'end') => formatGanttCellText('en', localize, summary, field, placement, new Map());
    expect(cell('end')).to.equal(cell('start'));
  });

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

  it('unschedules walls past the last day, roots a cycle entered from outside and skips unreadable dependencies', () => {
    const late = normalizeTasks([
      { id: 'timed', title: 'Timed', start: 8.64e15, end: 8.64e15 },
      { id: 'day', title: 'Day', start: '+275760-09-14', end: '+275760-09-15' },
    ], () => DAY_MS);
    expect([...late.nodes.values()].map((entry) => entry.start)).to.deep.equal([undefined, undefined]);
    const { roots } = normalizeTasks([
      { id: 'x', title: 'X', parent: 'c' }, { id: 'a', title: 'A', parent: 'c' },
      { id: 'b', title: 'B', parent: 'a' }, { id: 'c', title: 'C', parent: 'b' },
    ], utc);
    expect(roots).to.deep.equal(['a']);
    expect(normalizeDependencies('ab' as unknown as [], model)).to.deep.equal([]);
    const sparse: unknown[] = [];
    sparse[2] = { from: 'a', to: 'u' };
    expect(normalizeDependencies(sparse, model)).to.have.length(1);
  });

  it('falls back from a current time past the last day and keeps a unit when a bound excludes every task', () => {
    const shifted = (): number => DAY_MS;
    const empty = normalizeTasks([], utc);
    expect(ganttTimeline(empty, 'day', 0, '', '', 8.64e15, shifted)).to.deep.equal(ganttTimeline(empty, 'day', 0, '', '', undefined, utc));
    const last = normalizeTasks([{ id: 'z', title: 'Z', start: 8.64e15 }], utc);
    const ending = ganttTimeline(last, 'day', 0, '', '2026-01-01', undefined, utc);
    expect([ending.origin, ending.end]).to.deep.equal([8.64e15 - DAY_MS, 8.64e15]);
    // A start after every task still shows one unit.
    const after = ganttTimeline(model, 'day', 0, '2030-01-01', '', undefined, utc);
    expect([after.origin, after.end]).to.deep.equal([Date.UTC(2030, 0, 1), Date.UTC(2030, 0, 2)]);
  });

  it('formats the same text after more dates than the format cache keeps', () => {
    const first = [wallText('en', 0, true), rangeText('en', 0, DAY_MS, true)];
    for (let day = 0; day <= 4100; day += 1) {
      wallText('en', day * DAY_MS, true);
      rangeText('en', 0, day * DAY_MS, true);
    }
    expect([wallText('en', 0, true), rangeText('en', 0, DAY_MS, true)]).to.deep.equal(first);
  });

  it('steps a grabbed bar back, resizes at the end by default and separates clauses by locale', () => {
    const back = stepGanttGrabbedPlacement({ key: 'ArrowLeft', shiftKey: false, isRtl: false, scale: 'day', firstDay: 0,
      view: 'tasks', node, placement: base, resourceRows: [] });
    expect(back.handled && back.placement.start).to.equal(base.start - DAY_MS);
    const resized = buildGanttChangeProposal({ kind: 'resize', node, next: base, locale: 'en', localize,
      instant: (wall) => new Date(wall), resourceNames: new Map() });
    expect(resized.eventName === 'lr-task-resize-request' && resized.detail.edge).to.equal('end');

    const linked = normalizeTasks([{ id: 'x', title: 'X' }, { id: 'y', title: 'Y' }, { id: 'z', title: 'Z' }], utc);
    const byTask = new Map([['y', normalizeDependencies([{ from: 'x', to: 'y' }, { from: 'z', to: 'y' }], linked)]]);
    const text = (locale: string, id = 'y'): string =>
      formatGanttDependencyText(locale, (key) => key, linked, byTask, id, false, () => base);
    expect(text('en', 'x')).to.equal('');
    const native = Intl.ListFormat;
    const literals: Record<string, string | undefined> = { 'en-x-none': undefined, 'en-x-cjk': '\u3001', 'en-x-word': ' and ' };
    class ScriptedListFormat extends native {
      constructor(private readonly tag: string, options?: Intl.ListFormatOptions) { super('en', options); }
      override formatToParts(): ReturnType<Intl.ListFormat['formatToParts']> {
        const value = literals[this.tag];
        return value === undefined ? [] : [{ type: 'literal', value }];
      }
    }
    Reflect.set(Intl, 'ListFormat', ScriptedListFormat);
    try {
      expect(text('en-x-none')).to.equal('ganttDependsOn; ganttDependsOn');
      expect(text('en-x-cjk')).to.equal('ganttDependsOn\uff1bganttDependsOn');
      expect(text('en-x-word')).to.equal('ganttDependsOn, ganttDependsOn');
    } finally {
      Reflect.set(Intl, 'ListFormat', native);
    }
    expect(text('en')).to.contain('; ');
  });
});
