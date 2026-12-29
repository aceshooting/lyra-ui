import { expect, html, waitUntil } from '@open-wc/testing';
import { sinkTexts } from '../../../../test/announcements.js';
import { captureDevWarnings, expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { RESOURCES, TASKS, bar, mountGantt, root, rowIds } from '../../../../test/gantt-fixtures.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import type { GanttDependency, GanttTask } from './gantt.class.js';
import { formatGanttTaskLabel } from './gantt-render.js';
import '../../../translations/ar/data.js';

describe('<lr-gantt>', () => {
  it('renders the task tree as one accessible treegrid with summary, milestone, progress and unscheduled rows', async () => {
    const el = await mountGantt();
    const grid = root(el).querySelector('[role="treegrid"]')!;
    expect(grid.getAttribute('aria-label')).to.equal('Gantt chart');
    expect(grid.getAttribute('aria-rowcount')).to.equal('6');
    expect(rowIds(el)).to.deep.equal(['Plan', 'Write spec', 'Review', 'Ship', 'Unscheduled work']);
    const rows = [...root(el).querySelectorAll<HTMLElement>('[data-row]')];
    expect(rows[0]!.getAttribute('aria-expanded')).to.equal('true');
    expect(rows[1]!.getAttribute('aria-level')).to.equal('2');
    expect(rows[1]!.getAttribute('aria-posinset')).to.equal('1');
    expect(rows[1]!.getAttribute('aria-setsize')).to.equal('2');
    expect(rows[1]!.hasAttribute('aria-expanded')).to.equal(false);
    expect(rows[0]!.getAttribute('aria-selected')).to.equal('false');
    expect(bar(el, 'plan')!.getAttribute('part')).to.contain('bar-summary');
    expect(bar(el, 'ship')!.getAttribute('part')).to.equal('milestone');
    expect(bar(el, 'later') === null).to.equal(true);
    expect(rows[4]!.dataset['unscheduled']).to.equal('true');
    expect(bar(el, 'spec')!.getAttribute('aria-label')).to.equal('Write spec, Mar 2 – 4, 2026, 100% complete');
    expect(bar(el, 'ship')!.getAttribute('aria-label')).to.contain('milestone');
    // Summary roll-up: span of the children, duration-weighted progress (3 days at 100%, 2 at 50%).
    expect(bar(el, 'plan')!.getAttribute('aria-label')).to.equal('Plan, summary task, Mar 2 – 6, 2026, 80% complete');
    const description = root(el).getElementById(bar(el, 'review')!.getAttribute('aria-describedby')!)!;
    expect(description.textContent).to.equal('Depends on Write spec, finish to start; Blocks Ship, finish to start');
    expect(root(el).querySelectorAll('[part~="dependency"]')).to.have.length(2);
    await expect(el).to.be.accessible();
  });

  it('places bars by CSS unit geometry and flags violated dependencies', async () => {
    const el = await mountGantt(html`<lr-gantt time-zone="UTC" range-start="2026-03-01" range-end="2026-03-15"
      .tasks=${TASKS} .dependencies=${[{ from: 'review', to: 'spec', type: 'finish-to-start' }]}></lr-gantt>`);
    const spec = bar(el, 'spec')!;
    expect(spec.style.getPropertyValue('--_lr-gantt-at')).to.equal('1');
    expect(spec.style.getPropertyValue('--_lr-gantt-length')).to.equal('3');
    const unit = parseFloat(getComputedStyle(el).fontSize) * 2.5;
    expect(Math.abs(spec.getBoundingClientRect().width - 3 * unit)).to.be.lessThan(1.5);
    const conflict = root(el).querySelector('[part~="dependency-conflict"]');
    expect(conflict !== null).to.equal(true);
    const described = root(el).getElementById(spec.getAttribute('aria-describedby')!)!.textContent;
    expect(described).to.equal('Depends on Review, finish to start, not satisfied');
  });

  it('renders the resource view as a grid of resources with packed lanes and an unassigned row', async () => {
    const el = await mountGantt(html`<lr-gantt view="resources" time-zone="UTC" range-start="2026-03-01" range-end="2026-03-15"
      .tasks=${[...TASKS, { id: 'extra', title: 'Extra', start: '2026-03-03', end: '2026-03-04', resourceId: 'ana' }]} .resources=${RESOURCES}></lr-gantt>`);
    expect(root(el).querySelector('[role="grid"]') !== null).to.equal(true);
    expect(rowIds(el)).to.deep.equal(['Ana', 'Ben', 'Unassigned']);
    const ana = root(el).querySelector<HTMLElement>('[data-row="0"]')!;
    expect(ana.querySelectorAll('[part="lane"]')).to.have.length(2);
    expect(bar(el, 'plan') === null).to.equal(true);
    expect(root(el).querySelector('[data-row="2"] [data-bar="ship"]') !== null).to.equal(true);
    await expect(el).to.be.accessible();
  });

  it('renders a two-tier timescale for every scale', async () => {
    const el = await mountGantt();
    for (const scale of ['hour', 'day', 'week', 'month', 'quarter', 'year'] as const) {
      el.scale = scale;
      await el.updateComplete;
      expect(root(el).querySelectorAll('[part="timescale-major"] [part="tick"]').length, scale).to.be.greaterThan(0);
      expect(root(el).querySelectorAll('[part="timescale-minor"] [part="tick"]').length, scale).to.be.greaterThan(0);
      expect(bar(el, 'spec') !== null, scale).to.equal(true);
    }
    el.scale = 'day';
    await el.updateComplete;
    const minor = [...root(el).querySelectorAll('[part="timescale-minor"] [part="tick"]')].map(tick => tick.textContent);
    expect(minor.slice(0, 3)).to.deep.equal(['1', '2', '3']);
  });

  it('keeps every civil day one unit wide across a daylight-saving change', async () => {
    const el = await mountGantt(html`<lr-gantt time-zone="America/New_York" range-start="2026-03-07" range-end="2026-03-11"
      .tasks=${[{ id: 'a', title: 'Across', start: '2026-03-07T12:00', end: '2026-03-09T12:00' }]}></lr-gantt>`);
    const a = bar(el, 'a')!;
    expect(a.style.getPropertyValue('--_lr-gantt-at')).to.equal('0.5');
    expect(a.style.getPropertyValue('--_lr-gantt-length')).to.equal('2');
  });

  it('derives the range from the tasks, and an inverted explicit range falls back to it', async () => {
    const el = await mountGantt(html`<lr-gantt time-zone="UTC" range-start="2026-04-01" range-end="2026-03-01" .tasks=${TASKS}></lr-gantt>`);
    // One day before the earliest start (Mar 2).
    expect(bar(el, 'spec')!.style.getPropertyValue('--_lr-gantt-at')).to.equal('1');
    const auto = await mountGantt(html`<lr-gantt time-zone="UTC" .tasks=${TASKS}></lr-gantt>`);
    expect(bar(auto, 'spec')!.style.getPropertyValue('--_lr-gantt-at')).to.equal('1');
  });

  it('renders configured columns with localized headers and the title column first', async () => {
    const el = await mountGantt(html`<lr-gantt time-zone="UTC" range-start="2026-03-01" range-end="2026-03-15" .tasks=${TASKS} .resources=${RESOURCES}
      .columns=${[{ field: 'progress' }, { field: 'duration', label: 'Days' }, { field: 'resource' }, { field: 'progress' }, { field: 'bogus' }]}></lr-gantt>`);
    const headers = [...root(el).querySelectorAll('[part="column-header"]')].map(header => header.textContent!.trim());
    expect(headers).to.deep.equal(['Task', 'Progress', 'Days', 'Resource']);
    const cells = [...root(el).querySelectorAll('[data-row="1"] [part="cell"]')].map(cell => cell.textContent!.trim());
    expect(cells).to.deep.equal(['100%', '3 days', 'Ana']);
  });

  it('uses the English defaults unregistered and a .strings override reaches the DOM', async () => {
    const el = await mountGantt(html`<lr-gantt time-zone="UTC" .tasks=${TASKS}
      .strings=${{ ganttLabel: 'Planning', ganttZoomIn: 'Agrandir', ganttColumnTask: 'Tâche' }}></lr-gantt>`);
    expect(root(el).querySelector('[role="treegrid"]')!.getAttribute('aria-label')).to.equal('Planning');
    expect(root(el).querySelector('[part="zoom-in-button"]')!.getAttribute('aria-label')).to.equal('Agrandir');
    expect(root(el).querySelector('[part="column-header"]')!.textContent!.trim()).to.equal('Tâche');
    expect(root(el).querySelector('[part="zoom-out-button"]')!.getAttribute('aria-label')).to.equal('Zoom out');
  });

  it('lets a host aria-label win', async () => {
    const el = await mountGantt(html`<lr-gantt aria-label="Roadmap" .tasks=${TASKS}></lr-gantt>`);
    expect(root(el).querySelector('[role="treegrid"]')!.getAttribute('aria-label')).to.equal('Roadmap');
  });

  it('shows the empty state, and the empty slot replaces it', async () => {
    const el = await mountGantt(html`<lr-gantt></lr-gantt>`);
    expect(root(el).querySelector('[part="empty"]')!.textContent!.trim()).to.equal('No data');
    expect(root(el).querySelector('[data-grid]') === null).to.equal(true);
    const slotted = await mountGantt(html`<lr-gantt><p slot="empty">Nothing planned</p></lr-gantt>`);
    const slot = root(slotted).querySelector<HTMLSlotElement>('slot[name="empty"]')!;
    expect(slot.assignedElements()).to.have.length(1);
  });

  it('omits duplicate ids, hostile records and dangling parents without throwing', async () => {
    const hostile = Object.create({ id: 'proto', title: 'Proto' }) as GanttTask;
    const el = await mountGantt(html`<lr-gantt time-zone="UTC" .tasks=${[
      { id: 'b', title: 'Second', start: '2026-03-05', end: '2026-03-06', parent: 'missing' },
      { id: 'a', title: 'First', start: '2026-03-02', end: '2026-03-03' },
      { id: 'a', title: 'Duplicate' },
      hostile,
    ]}></lr-gantt>`);
    expect(rowIds(el)).to.deep.equal(['Second', 'First']);
  });

  it('reports truncated input with a notice', async () => {
    expectDevWarning('lyra-collection-truncated:lr-gantt:tasks');
    const tasks = Array.from({ length: 10_001 }, (_, index) => ({ id: `t${index}`, title: `Task ${index}`, start: '2026-03-02', end: '2026-03-03' }));
    const el = await mountGantt(html`<lr-gantt time-zone="UTC" .tasks=${tasks}></lr-gantt>`);
    expect(root(el).querySelector('[part="limit"]')!.textContent).to.contain('10,000');
    expect(root(el).querySelectorAll('[data-row]').length).to.be.lessThan(40);
  });

  it('reports and announces truncated resources and columns while its view shows them', async () => {
    const el = await mountGantt();
    const omitted = 'Some chart data was omitted because an input limit was reached. Provide a smaller or pre-aggregated dataset to represent the omitted values.';
    const notices = async () => {
      await el.updateComplete;
      return [...root(el).querySelectorAll('[part="limit"]')].map(note => note.textContent);
    };
    expectDevWarning('lyra-collection-truncated:lr-gantt:resources');
    expectDevWarning('lyra-collection-truncated:lr-gantt:columns');
    el.resources = Array.from({ length: 1_001 }, () => RESOURCES[0]!);
    expect(await notices(), 'the task tree shows no resources').to.deep.equal([]);
    el.columns = [{ field: 'title' }, { field: 'resource' }];
    expect(await notices(), 'a column names them').to.deep.equal([omitted]);
    expect(sinkTexts()).to.include(omitted);
    el.columns = [{ field: 'title' }];
    expect(await notices()).to.deep.equal([]);
    el.view = 'resources';
    expect(await notices()).to.deep.equal([omitted]);
    el.resources = RESOURCES;
    el.columns = Array.from({ length: 10_001 }, () => ({ field: 'title' as const }));
    expect(await notices(), 'one row per resource has no such columns').to.deep.equal([]);
    el.view = 'tasks';
    expect(await notices()).to.deep.equal([omitted]);
  });

  it('marks the selected task and leaves optional chrome on by default', async () => {
    const el = await mountGantt(html`<lr-gantt time-zone="UTC" selected-key="review" .tasks=${TASKS}
      .dependencies=${[{ from: 'spec', to: 'review' }]}></lr-gantt>`);
    expect(el.selectedKey).to.equal('review');
    expect(el.selectedId).to.equal('review');
    expect(root(el).querySelector('[data-row="2"]')!.getAttribute('part')).to.equal('row row-selected');
    expect(bar(el, 'review')!.getAttribute('part')).to.contain('bar-selected');
    expect(root(el).querySelector('[part="header"]') !== null).to.equal(true);
    expect(root(el).querySelector('[part="splitter"]') !== null).to.equal(true);
    expect(root(el).querySelectorAll('[part~="dependency"]')).to.have.length(1);
    expect(root(el).querySelectorAll('[part="non-working"]').length).to.be.greaterThan(0);
    el.withoutHeader = true;
    el.withoutDependencies = true;
    el.withoutNonWorkingDays = true;
    el.withoutTable = true;
    await el.updateComplete;
    expect(root(el).querySelector('[part="header"]') === null).to.equal(true);
    expect(root(el).querySelector('[part="splitter"]') === null).to.equal(true);
    expect(root(el).querySelectorAll('[part~="dependency"]')).to.have.length(0);
    expect(root(el).querySelectorAll('[part="non-working"]')).to.have.length(0);
    expect(root(el).querySelector('[role="rowheader"]')!.textContent!.trim()).to.equal('Plan');
    await expect(el).to.be.accessible();
  });

  it('renders right to left in Arabic with mirrored connectors', async () => {
    const el = await mountGantt(html`<div dir="rtl" lang="ar"><lr-gantt time-zone="UTC" range-start="2026-03-01" range-end="2026-03-15"
      .tasks=${TASKS} .dependencies=${[{ from: 'spec', to: 'review' }]}></lr-gantt></div>`);
    const spec = bar(el, 'spec')!.getBoundingClientRect();
    const review = bar(el, 'review')!.getBoundingClientRect();
    expect(review.right).to.be.at.most(spec.left + 1);
    // The connector leaves the end of Write spec, which is its left edge under RTL.
    const line = root(el).querySelector<SVGLineElement>('[part~="dependency"] line')!.getBoundingClientRect();
    expect(Math.abs(line.right - spec.left)).to.be.lessThan(3);
    // Milestone label pivots from its inline-start (right) edge under RTL.
    const milestoneLabel = bar(el, 'ship')!.querySelector<HTMLElement>('[part="bar-label"]')!;
    const originX = parseFloat(getComputedStyle(milestoneLabel).transformOrigin.split(' ')[0]!);
    expect(originX).to.be.greaterThan(milestoneLabel.offsetWidth * 0.8);
    await expect(el).to.be.accessible();
  });

  it('preserves keyed row and resource-bar DOM identity across data changes', async () => {
    const el = await mountGantt();
    const specRowBefore = root(el).querySelector<HTMLElement>('[data-row="1"]')!;
    el.tasks = [{ id: 'prep', title: 'Prep', start: '2026-03-01', end: '2026-03-02' }, ...TASKS];
    await el.updateComplete;
    const specRowAfter = root(el).querySelector<HTMLElement>('[data-row="2"]')!;
    expect(specRowAfter === specRowBefore).to.equal(true);

    const res = await mountGantt(html`<lr-gantt view="resources" time-zone="UTC" range-start="2026-03-01" range-end="2026-03-15"
      .tasks=${TASKS} .resources=${RESOURCES}></lr-gantt>`);
    const specBarBefore = bar(res, 'spec')!;
    res.tasks = [{ id: 'early', title: 'Early', start: '2026-03-01', end: '2026-03-02', resourceId: 'ana' }, ...TASKS];
    await res.updateComplete;
    expect(bar(res, 'spec') === specBarBefore).to.equal(true);
  });

  it('assigns unique aria-describedby IDs to bars on the same lane in resource view', async () => {
    const tasks: GanttTask[] = [
      { id: 'a', title: 'A', start: '2026-03-02', end: '2026-03-04', resourceId: 'ana' },
      { id: 'b', title: 'B', start: '2026-03-06', end: '2026-03-08', resourceId: 'ana' },
      { id: 'c', title: 'C', start: '2026-03-09', end: '2026-03-11', resourceId: 'ben' },
    ];
    const el = await mountGantt(html`<lr-gantt view="resources" time-zone="UTC" range-start="2026-03-01" range-end="2026-03-15"
      .tasks=${tasks} .resources=${RESOURCES} .dependencies=${[{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }]}></lr-gantt>`);
    const describedIds = ['a', 'b', 'c'].map(id => bar(el, id)!.getAttribute('aria-describedby')!);
    expect(new Set(describedIds).size).to.equal(3);
    const allIds = [...root(el).querySelectorAll('[id]')].map(node => node.id);
    expect(new Set(allIds).size).to.equal(allIds.length);
    await expect(el).to.be.accessible();
  });

  it('isolates row stacking below the sticky header, keeps table opaque above bars, and layers dependencies between rows and bars', async () => {
    const el = await mountGantt();
    const rowsLayer = root(el).querySelector<HTMLElement>('[part="rows"]')!;
    const table = root(el).querySelector<HTMLElement>('[data-row="1"] [part="table"]')!;
    const deps = root(el).querySelector<SVGSVGElement>('[part="dependencies"]')!;
    const spec = bar(el, 'spec')!;
    expect(getComputedStyle(rowsLayer).isolation).to.equal('isolate');
    expect(getComputedStyle(rowsLayer).zIndex).to.equal('0');
    expect(getComputedStyle(table).backgroundColor).to.not.equal('rgba(0, 0, 0, 0)');
    expect(Number(getComputedStyle(table).zIndex)).to.be.greaterThan(Number(getComputedStyle(spec).zIndex));
    expect(Number(getComputedStyle(spec).zIndex)).to.be.greaterThan(Number(getComputedStyle(deps).zIndex));
    expect(Number(getComputedStyle(deps).zIndex)).to.be.greaterThan(0);
    expect(deps.style.getPropertyValue('--_lr-gantt-total')).to.equal('');

    // Scroll horizontally so the bar slides beneath the sticky table and verify the table stays on top.
    const body = root(el).querySelector<HTMLElement>('[part="body"]')!;
    body.scrollLeft = 80;
    const tableRect = table.getBoundingClientRect();
    const hit = root(el).elementFromPoint(tableRect.left + 20, tableRect.top + tableRect.height / 2);
    expect(Boolean(hit && table.contains(hit))).to.equal(true);
  });

  it('sanitizes tableInlineSize and column widths, owns columns snapshots, and ignores hostile column entries', async () => {
    expectDevWarning('lyra-collection-truncated:lr-gantt:columns');
    const hostileCol = Object.create({ field: 'start', width: '8rem' });
    const getterCol = { get field() { throw new Error('boom'); }, width: '8rem' };
    const cols = [
      { field: 'title', width: '10rem' },
      { field: 'start', width: '8rem; color: red' },
      { field: 'end', width: 'url(https://example.invalid/x)' },
      { field: 'progress', width: '6rem !important' },
      { field: 'duration', width: 'minmax(5rem, 1fr)' },
      hostileCol,
      getterCol,
      ['array-entry'],
    ];
    const el = await mountGantt(html`<lr-gantt time-zone="UTC" table-inline-size="14rem; color: red"
      .tasks=${TASKS} .columns=${cols as unknown as []}></lr-gantt>`);
    const frame = root(el).querySelector<HTMLElement>('.frame')!;
    expect(frame.style.getPropertyValue('--_lr-gantt-table')).to.equal('');
    expect(frame.style.getPropertyValue('--_lr-gantt-columns')).to.equal('10rem minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr) minmax(5rem, 1fr)');
    // Valid tableInlineSize is accepted; !important / url() are rejected.
    el.tableInlineSize = '15rem';
    await el.updateComplete;
    expect(frame.style.getPropertyValue('--_lr-gantt-table')).to.equal('15rem');
    el.tableInlineSize = '15rem !important';
    await el.updateComplete;
    expect(frame.style.getPropertyValue('--_lr-gantt-table')).to.equal('');
    // Mutating caller columns array does not affect owned snapshot.
    cols.splice(0, cols.length);
    await el.updateComplete;
    expect(root(el).querySelectorAll('[part="column-header"]')).to.have.length(5);
  });

  it('renders boundary timestamps without throwing RangeError across scales', async () => {
    const max = 8_640_000_000_000_000;
    const el = await mountGantt(html`<lr-gantt time-zone="UTC" .tasks=${[
      { id: 'hi', title: 'High', start: max - 86_400_000, end: max },
      { id: 'bad', title: 'Out of range', start: 1e20, end: 1e20 + 86_400_000 },
    ]}></lr-gantt>`);
    for (const scale of ['day', 'quarter', 'year'] as const) {
      el.scale = scale;
      await el.updateComplete;
      expect(bar(el, 'hi') !== null, scale).to.equal(true);
    }
    el.tasks = [{ id: 'lo', title: 'Low', start: -max, end: -max + 86_400_000 }];
    el.scale = 'year';
    await el.updateComplete;
    expect(bar(el, 'lo') !== null).to.equal(true);
  });

  it('clamps ticks and non-working shading to range.end and clips timescale overflow', async () => {
    const el = await mountGantt(html`<lr-gantt time-zone="UTC" range-start="2026-03-05" range-end="2026-03-07T12:00"
      .tasks=${[{ id: 'a', title: 'A', start: '2026-03-05', end: '2026-03-06' }]}></lr-gantt>`);
    const timescale = root(el).querySelector<HTMLElement>('[part="timescale"]')!;
    expect(getComputedStyle(timescale).overflow).to.equal('hidden');
    for (const tick of root(el).querySelectorAll<HTMLElement>('[part="tick"]')) {
      const at = Number(tick.style.getPropertyValue('--_lr-gantt-at'));
      const length = Number(tick.style.getPropertyValue('--_lr-gantt-length'));
      expect(at + length).to.be.at.most(2.5001);
    }
    const weekends = [...root(el).querySelectorAll<HTMLElement>('[part="non-working"]')];
    expect(weekends.length).to.be.greaterThan(0);
    for (const shade of weekends) {
      const at = Number(shade.style.getPropertyValue('--_lr-gantt-at'));
      const length = Number(shade.style.getPropertyValue('--_lr-gantt-length'));
      expect(at + length).to.be.at.most(2.5001);
    }
  });

  it('treats whitespace aria-label as unset, restores first-day-of-week default on removal, and shows empty state when resource view has no rows', async () => {
    const el = await mountGantt(html`<lr-gantt aria-label="   " first-day-of-week="mon" .tasks=${TASKS}></lr-gantt>`);
    expect(root(el).querySelector('[role="treegrid"]')!.getAttribute('aria-label')).to.equal('Gantt chart');
    el.removeAttribute('first-day-of-week');
    await el.updateComplete;
    expect(el.firstDayOfWeek).to.equal('auto');

    const emptyRes = await mountGantt(html`<lr-gantt view="resources" .tasks=${[
      { id: 'u', title: 'Unscheduled', start: 'soon' },
    ]} .resources=${[]}></lr-gantt>`);
    expect(root(emptyRes).querySelector('[part="empty"]') !== null).to.equal(true);
    expect(root(emptyRes).querySelector('[data-grid]') === null).to.equal(true);
  });

  it('clamps cell min-block-size to compact custom row height and expands toggle hit area via ::before', async () => {
    const el = await mountGantt(html`<lr-gantt style="--lr-gantt-row-block-size: 28px" time-zone="UTC" range-start="2026-03-01" range-end="2026-03-15" .tasks=${TASKS}></lr-gantt>`);
    const cell = root(el).querySelector<HTMLElement>('[data-row="0"] [part="row-header"]')!;
    expect(cell.getBoundingClientRect().height).to.be.at.most(28.5);
    const toggle = root(el).querySelector<HTMLElement>('[data-row="0"] [part="toggle"]')!;
    const rect = toggle.getBoundingClientRect();
    // Clicking 1px outside the 20px toggle glyph still hits the 24px ::before hit target.
    const hit = root(el).elementFromPoint(rect.left - 1, rect.top + rect.height / 2);
    expect(hit === toggle).to.equal(true);
  });

  it('cancels stale scrollToTask calls when superseded or disconnected', async () => {
    const tasks = Array.from({ length: 80 }, (_, index) => ({
      id: `t${index}`, title: `Task ${index}`,
      start: Date.UTC(2026, 2, 1 + index), end: Date.UTC(2026, 2, 3 + index),
    }));
    const el = await mountGantt(html`<lr-gantt time-zone="UTC" .tasks=${tasks}></lr-gantt>`);
    el.scrollToTask('t70');
    el.scrollToTask('t0');
    await el.updateComplete;
    await new Promise(resolve => setTimeout(resolve, 0));
    const body = root(el).querySelector<HTMLElement>('[part="body"]')!;
    expect(body.scrollTop).to.be.lessThan(100);
    // Disconnecting before updateComplete does not throw.
    el.scrollToTask('t50');
    el.remove();
    await new Promise(resolve => setTimeout(resolve, 0));
  });

  it('draws labelled ticks with a real position and length at both ends of the date range', async () => {
    const max = 8_640_000_000_000_000;
    const day = 86_400_000;
    const el = await mountGantt(html`<lr-gantt time-zone="UTC"></lr-gantt>`);
    for (const [edge, start] of [['earliest', -max], ['latest', max - day]] as const) {
      el.tasks = [{ id: 'edge', title: 'Edge', start, end: start + day }];
      for (const scale of ['hour', 'day', 'week', 'month', 'quarter', 'year'] as const) {
        el.scale = scale;
        await el.updateComplete;
        const tiers = [...root(el).querySelectorAll<HTMLElement>('[part="timescale-major"], [part="timescale-minor"]')];
        expect(tiers).to.have.length(2);
        for (const tier of tiers) {
          const label = `${edge} ${scale} ${tier.getAttribute('part')}`;
          const ticks = [...tier.querySelectorAll<HTMLElement>('[part="tick"]')];
          expect(ticks.length, label).to.be.greaterThan(0);
          // The tiers cover the range from its start, without gaps.
          let at = 0;
          for (const tick of ticks) {
            expect(Number(tick.style.getPropertyValue('--_lr-gantt-at')), label).to.be.closeTo(at, 1e-6);
            const length = Number(tick.style.getPropertyValue('--_lr-gantt-length'));
            expect(length, label).to.be.greaterThan(0);
            expect(tick.textContent!.trim(), label).to.not.equal('');
            at += length;
          }
        }
      }
    }
  });

  it('snapshots dependencies safely against revoked proxies, sparse arrays, and caller mutations', async () => {
    const dep: GanttDependency = { from: 'spec', to: 'review' };
    const deps: GanttDependency[] = [dep];
    const el = await mountGantt(html`<lr-gantt time-zone="UTC" range-start="2026-03-01" range-end="2026-03-15"
      .tasks=${TASKS} .dependencies=${deps}></lr-gantt>`);
    expect(el.dependencies).to.have.length(1);
    expect(el.dependencies[0] === dep).to.equal(true);
    expect(Object.isFrozen(el.dependencies)).to.equal(true);
    // Caller in-place mutations do not affect the owned snapshot or rendered connectors.
    deps.pop();
    el.requestUpdate();
    await el.updateComplete;
    expect(el.dependencies).to.have.length(1);
    expect(root(el).querySelectorAll('[part~="dependency"]')).to.have.length(1);

    // Revoked Proxy fails closed without breaking render.
    const revoked = Proxy.revocable<GanttDependency[]>([], {});
    revoked.revoke();
    el.dependencies = revoked.proxy;
    await el.updateComplete;
    expect(el.dependencies).to.have.length(0);
    expect(root(el).querySelectorAll('[part~="dependency"]')).to.have.length(0);

    // Sparse huge array inspects only bounded positions and does not hang.
    const sparse = new Array<GanttDependency>(5_000_000);
    sparse[0] = dep;
    const start = performance.now();
    el.dependencies = sparse;
    await el.updateComplete;
    expect(performance.now() - start).to.be.lessThan(2000);
    expect(el.dependencies).to.have.length(1);
    expect(root(el).querySelectorAll('[part~="dependency"]')).to.have.length(1);
  });

  it('respects ancestor data-lr-motion="reduce" for scrollToDate and Today scrolls', async () => {
    const el = await mountGantt(html`<div data-lr-motion="reduce"><lr-gantt time-zone="UTC" range-start="2026-03-01" range-end="2026-03-31"
      .tasks=${TASKS}></lr-gantt></div>`);
    const body = root(el).querySelector<HTMLElement>('[part="body"]')!;
    const calls: ScrollToOptions[] = [];
    const original = body.scrollTo.bind(body);
    body.scrollTo = ((arg: ScrollToOptions | number, top?: number) => {
      if (typeof arg === 'object' && arg !== null) {
        calls.push(arg);
        return original(arg);
      }
      return original(arg, top ?? 0);
    }) as typeof body.scrollTo;
    el.scrollToDate('2026-03-10', { align: 'center' });
    expect(calls.length).to.be.greaterThan(0);
    expect(calls.at(-1)?.behavior).to.equal('instant');
  });

  it('paints forced-colors hover and active cues for toolbar buttons, toggles, bars, and splitter', async () => {
    await setForcedColors('active');
    try {
      if (!matchMedia('(forced-colors: active)').matches) return;
      const el = await mountGantt();
      el.dataset['lrMotion'] = 'reduce';
      const zoomIn = root(el).querySelector<HTMLElement>('[part="zoom-in-button"]')!;
      await hoverUntilMatched(zoomIn, 'pointer hovers zoom-in button');
      expect(getComputedStyle(zoomIn).outlineStyle).to.equal('solid');
      const specBar = bar(el, 'spec')!;
      await hoverUntilMatched(specBar, 'pointer hovers task bar');
      expect(getComputedStyle(specBar).backgroundImage).to.equal('none');
      expect(getComputedStyle(specBar).outlineStyle).to.equal('solid');
      await sendMouse({ type: 'down' });
      await waitUntil(() => specBar.matches(':active'), 'task bar enters active state');
      expect(getComputedStyle(specBar).backgroundImage).to.equal('none');
      expect(getComputedStyle(specBar).outlineStyle).to.equal('double');
      await sendMouse({ type: 'up' });
      const splitter = root(el).querySelector<HTMLElement>('[part="splitter"]')!;
      const restingSplitterBg = getComputedStyle(splitter).backgroundColor;
      await hoverUntilMatched(splitter, 'pointer hovers splitter');
      await waitUntil(() => getComputedStyle(splitter).backgroundColor !== restingSplitterBg, 'the hovered splitter repaints');
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });

  it('uses locale-appropriate punctuation for Arabic dependency descriptions and unscheduled task labels', async () => {
    const el = await mountGantt(html`<div dir="rtl" lang="ar"><lr-gantt time-zone="UTC" range-start="2026-03-01" range-end="2026-03-15"
      .tasks=${TASKS} .dependencies=${[{ from: 'spec', to: 'review' }, { from: 'review', to: 'ship' }]}></lr-gantt></div>`);
    const reviewBar = bar(el, 'review')!;
    const description = root(el).getElementById(reviewBar.getAttribute('aria-describedby')!)!.textContent ?? '';
    expect(description).to.include('Write spec');
    expect(description).to.include('Ship');
    expect(description).to.not.include('; ');
    expect(description).to.not.include(', ');

    const unscheduledNode = {
      source: TASKS[4]!,
      id: 'later',
      rebindKey: 'later',
      title: 'مهمة مؤجلة',
      allDay: true,
      milestone: false,
      progress: 0,
      critical: false,
      collapsed: false,
      children: [],
      depth: 0,
      order: 4,
    };
    const label = formatGanttTaskLabel('ar', key => (key === 'ganttUnscheduled' ? 'غير مجدول' : key), unscheduledNode, {
      start: 0,
      end: 0,
      progress: 0,
    });
    expect(label).to.not.include(', ');
    expect(label).to.include('غير مجدول');
  });

  it('keeps deprecated selected-id synced with selected-key without reflecting and warns once in dev', async () => {
    const warnings = await captureDevWarnings(async () => {
      const el = await mountGantt(html`<lr-gantt time-zone="UTC" selected-id="spec" .tasks=${TASKS}></lr-gantt>`);
      expect(el.selectedKey).to.equal('spec');
      expect(el.selectedId).to.equal('spec');
      expect(el.hasAttribute('selected-key')).to.equal(false);
      expect(bar(el, 'spec')!.getAttribute('part')).to.contain('bar-selected');

      el.selectedKey = 'review';
      await el.updateComplete;
      expect(el.selectedId).to.equal('review');
      expect(el.hasAttribute('selected-key')).to.equal(false);
      expect(el.getAttribute('selected-id')).to.equal('spec');
      expect(bar(el, 'review')!.getAttribute('part')).to.contain('bar-selected');

      el.selectedId = 'ship';
      await el.updateComplete;
      expect(el.selectedKey).to.equal('ship');
      expect(bar(el, 'ship')!.getAttribute('part')).to.contain('bar-selected');
    }, ['lyra-deprecated:lr-gantt:']);
    expect(warnings).to.have.length(1);
    expect(warnings[0]).to.include('selectedId').and.include('selected-key');
  });
});
