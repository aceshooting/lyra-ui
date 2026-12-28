import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import '../../lr-gantt.js';
import type { GanttDependency, GanttMoveDetail, GanttResizeDetail, GanttResource, GanttTask, LyraGantt } from './gantt.class.js';

const meta: Meta = {
  title: 'Data Display/Gantt',
  component: 'lr-gantt',
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj;

const TASKS: GanttTask[] = [
  { id: 'discovery', title: 'Discovery' },
  { id: 'interviews', title: 'User interviews', parent: 'discovery', start: '2026-03-02', end: '2026-03-06', progress: 1, resourceId: 'ana' },
  { id: 'brief', title: 'Product brief', parent: 'discovery', start: '2026-03-06', end: '2026-03-10', progress: 0.6, resourceId: 'ben' },
  { id: 'build', title: 'Build' },
  { id: 'api', title: 'API', parent: 'build', start: '2026-03-10', end: '2026-03-18', progress: 0.3, resourceId: 'ana', critical: true },
  { id: 'ui', title: 'Interface', parent: 'build', start: '2026-03-12', end: '2026-03-20', progress: 0.1, resourceId: 'cleo', color: 'var(--lr-color-success)' },
  { id: 'qa', title: 'Testing', parent: 'build', start: '2026-03-18', end: '2026-03-24', resourceId: 'ben' },
  { id: 'launch', title: 'Launch', start: '2026-03-25', milestone: true },
];
const DEPENDENCIES: GanttDependency[] = [
  { from: 'interviews', to: 'brief' },
  { from: 'brief', to: 'api' },
  { from: 'api', to: 'qa' },
  { from: 'ui', to: 'qa', type: 'finish-to-finish' },
  { from: 'qa', to: 'launch' },
];
const RESOURCES: GanttResource[] = [
  { id: 'ana', name: 'Ana' },
  { id: 'ben', name: 'Ben' },
  { id: 'cleo', name: 'Cleo' },
];

/** A read-only plan: summary rows span their children, connectors show the dependencies. */
export const Tasks: Story = {
  render: () => html`<lr-gantt time-zone="UTC" .tasks=${TASKS} .dependencies=${DEPENDENCIES}
    .columns=${[{ field: 'title' }, { field: 'start' }, { field: 'duration' }, { field: 'progress' }]}></lr-gantt>`,
};

/** The same records by resource: each person's tasks pack into lanes. */
export const Resources: Story = {
  render: () => html`<lr-gantt view="resources" time-zone="UTC" .tasks=${TASKS} .resources=${RESOURCES}></lr-gantt>`,
};

/** The host applies every request by assigning a new array; the component never edits `tasks`. */
export const HostAppliedEditing: Story = {
  render: () => {
    const apply = (event: Event) => {
      const gantt = event.currentTarget as LyraGantt;
      if (event.type === 'lr-task-progress-request') {
        const { task, progress } = (event as CustomEvent<{ task: GanttTask; progress: number }>).detail;
        gantt.tasks = gantt.tasks.map(item => item === task ? { ...item, progress } : item);
        return;
      }
      const { task, start, end, startDay, endDay } = (event as CustomEvent<GanttMoveDetail | GanttResizeDetail>).detail;
      const resourceId = (event as CustomEvent<GanttMoveDetail>).detail.resourceId;
      // Store ISO days for day tasks so the record stays a day task.
      const placement = startDay ? { start: startDay, end: endDay } : { start, end };
      gantt.tasks = gantt.tasks.map(item => item === task ? { ...item, ...placement, ...(resourceId ? { resourceId } : {}) } : item);
    };
    return html`<lr-gantt editable time-zone="UTC" .tasks=${TASKS} .dependencies=${DEPENDENCIES} .resources=${RESOURCES}
      @lr-task-move-request=${apply} @lr-task-resize-request=${apply} @lr-task-progress-request=${apply}></lr-gantt>`;
  },
};

/** Zoomed out to weeks, with the toolbar slots and a fixed range. */
export const WeeksWithToolbar: Story = {
  render: () => html`<lr-gantt scale="week" time-zone="UTC" range-start="2026-02-23" range-end="2026-04-06" .tasks=${TASKS}>
    <strong slot="start">Release plan</strong>
  </lr-gantt>`,
};

export const RightToLeft: Story = {
  render: () => html`<div dir="rtl" lang="ar"><lr-gantt time-zone="UTC" .tasks=${TASKS} .dependencies=${DEPENDENCIES}></lr-gantt></div>`,
};

/** Below 20rem the table is visually hidden and the toolbar is icon-only. */
export const Narrow: Story = {
  render: () => html`<div style="inline-size: 19rem"><lr-gantt time-zone="UTC" .tasks=${TASKS} .dependencies=${DEPENDENCIES}></lr-gantt></div>`,
};

export const Empty: Story = {
  render: () => html`<lr-gantt><p slot="empty">No tasks planned yet.</p></lr-gantt>`,
};
